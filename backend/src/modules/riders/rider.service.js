// Food Riders (role VOLUNTEER in the code): applications to organisations, the
// organisation's decisions, the on-duty switch and the rider's record.
//
// Since 2026-12-13: an administrator checks a new rider first (CNIC, name, driving licence,
// vehicle papers). Then the rider applies to up to 3 NGOs (restaurants and marquees no
// longer take riders); the NGO checks the rider in person, accepts responsibility for them
// (terms) and approves; one approval is enough to start. The rider answers to that NGO and
// the NGO pays the rider per completed ride (recorded only). The text below describes the
// membership states, which are unchanged.
//
// A rider applies to up to RIDER_MAX_ORGANISATIONS organisations (NGOs, restaurants,
// marquees). The organisation checks the rider's CNIC in person and approves; the first
// approval makes the rider's account VERIFIED. Every change of a membership writes
// status_history (entity RIDER_MEMBERSHIP) and notifies the other side.
//
//   apply            (none | LEFT | EXPIRED | after cooldown) -> PENDING
//   APPROVE          PENDING -> APPROVED          (CNIC checked; organisation verified)
//   REJECT           PENDING -> REJECTED          (cooldown before applying again)
//   SUSPEND          APPROVED -> SUSPENDED        (still uses one of the 3 places)
//   REINSTATE        SUSPENDED -> APPROVED
//   REMOVE           APPROVED | SUSPENDED -> REMOVED (cooldown)
//   leave            PENDING | APPROVED | SUSPENDED -> LEFT (leaving while suspended keeps the cooldown)
//   sweep            PENDING older than RIDER_APPLICATION_EXPIRY_DAYS -> EXPIRED
import { prisma, TX_OPTIONS } from '../../lib/prisma.js';
import { recordTransition, ENTITY } from '../../lib/history.js';
import { notifyUsers, orgUserIds, adminUserIds } from '../../lib/notify.js';
import { getNumber } from '../../lib/config.js';
import { orgCanAct } from '../../lib/access.js';
import { pkDateLabel } from '../../lib/time.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { SLOT_STATUSES, cnicDisplay, capacityProblem, refreshRiderApproval, warningLevel, RIDER_ORG_TYPE, DEFAULT_CAPACITY, VEHICLES } from '../../lib/riders.js';
import { RIDER_REJECTION_REASONS, reasonText } from '../../lib/reasons.js';
import { fareTable } from '../../lib/fares.js';
import { documentsOf } from '../documents/document.service.js';
import { cancellationSummary } from '../../lib/cancellations.js';
import { volunteerReliability } from '../tracking/reliability.service.js';
import { riderRatingSummary } from './rating.service.js';

const DAY = 86_400_000;
const ORG_SELECT = { id: true, name: true, type: true, area: true, verificationStatus: true, licenceExpiresOn: true, blockedAt: true };

function membershipView(m) {
  return {
    id: m.id,
    status: m.status,
    organisation: m.organisation ? { id: m.organisation.id, name: m.organisation.name, type: m.organisation.type, area: m.organisation.area } : undefined,
    riderNote: m.riderNote,
    decisionReason: m.decisionReason,
    cnicCheckedAt: m.cnicCheckedAt,
    appliedAt: m.appliedAt,
    decidedAt: m.decidedAt,
    canApplyAgainFrom: m.cooldownUntil && m.cooldownUntil > new Date() ? m.cooldownUntil : null,
  };
}

const profileOf = (user) => {
  if (!user.volunteerProfile) throw forbidden('Only Food Riders can do this');
  return user.volunteerProfile;
};

// ---------------------------------------------------------------- rider side

export async function myApplications(user) {
  const rows = await prisma.riderMembership.findMany({
    where: { volunteerId: profileOf(user).id },
    include: { organisation: { select: ORG_SELECT } },
    orderBy: { appliedAt: 'desc' },
  });
  return rows.map(membershipView);
}

/**
 * Apply to ride for an NGO (max RIDER_MAX_ORGANISATIONS at once). Since 2026-12-13 a rider
 * applies only after the admin check passed, and only to NGOs; one approval is enough to start.
 */
export async function apply(user, { organisationId, note }) {
  const profile = profileOf(user);
  if (!profile.conductAcceptedAt) throw forbidden('Accept the Food Rider code of conduct in your profile before applying.');
  if (profile.approvalStatus === 'REJECTED' || profile.adminCheckStatus === 'REJECTED') throw forbidden('Your rider account has been blocked by an administrator.');
  if (profile.adminCheckStatus !== 'VERIFIED') {
    throw forbidden('An administrator first checks your CNIC, name, driving licence and vehicle papers (usually within 24 hours). You can apply to NGOs after that.', { code: 'ADMIN_CHECK_PENDING' });
  }

  const result = await prisma.$transaction(async (tx) => {
    const org = await tx.organisation.findUnique({ where: { id: organisationId }, select: ORG_SELECT });
    if (!org) throw notFound('Organisation');
    if (org.type !== RIDER_ORG_TYPE) throw badRequest('Food Riders now apply to NGOs only. Choose an NGO.');
    if (!orgCanAct(org)) throw conflict(`${org.name} is not verified, so it cannot take riders right now`);

    const max = await getNumber('RIDER_MAX_ORGANISATIONS', tx);
    const used = await tx.riderMembership.count({ where: { volunteerId: profile.id, status: { in: SLOT_STATUSES }, organisationId: { not: organisationId }, organisation: { type: RIDER_ORG_TYPE } } });
    const existing = await tx.riderMembership.findUnique({ where: { volunteerId_organisationId: { volunteerId: profile.id, organisationId } } });
    if (existing && SLOT_STATUSES.includes(existing.status)) {
      const words = { PENDING: `Already applied to ${org.name}. Wait for its answer.`, APPROVED: `You already ride for ${org.name}.`, SUSPENDED: `${org.name} has suspended you. It must lift the suspension first.` };
      throw conflict(words[existing.status], { code: 'ALREADY_APPLIED', status: existing.status });
    }
    if (used >= max) throw conflict(`You can apply to or ride for at most ${max} NGOs. Leave one first.`, { code: 'TOO_MANY_ORGANISATIONS', max });
    if (existing?.cooldownUntil && existing.cooldownUntil > new Date()) {
      throw conflict(`You can apply to ${org.name} again from ${pkDateLabel(existing.cooldownUntil)}`, { code: 'REAPPLY_COOLDOWN', canApplyAgainFrom: existing.cooldownUntil });
    }

    const data = { status: 'PENDING', riderNote: note ?? null, decisionReason: null, cnicCheckedAt: null, decidedById: null, decidedAt: null, cooldownUntil: null, appliedAt: new Date() };
    const m = existing
      ? await tx.riderMembership.update({ where: { id: existing.id }, data, include: { organisation: { select: ORG_SELECT } } })
      : await tx.riderMembership.create({ data: { ...data, volunteerId: profile.id, organisationId }, include: { organisation: { select: ORG_SELECT } } });
    await recordTransition(tx, { entity: ENTITY.RIDER_MEMBERSHIP, entityId: m.id, from: existing?.status ?? null, to: 'PENDING', reason: 'Rider applied', actorUserId: user.id });
    await notifyUsers(tx, await orgUserIds(tx, organisationId), {
      type: 'RIDER_APPLICATION',
      message: `${user.name} applied to be a Food Rider for ${org.name}. Check their CNIC, face photo and licence before approving: once approved, your NGO is responsible for them.`,
      link: '/organisation/riders',
    });
    return m;
  }, TX_OPTIONS);
  return membershipView(result);
}

/** The rider withdraws an application or leaves an organisation. */
export async function leave(user, membershipId) {
  const profile = profileOf(user);
  const result = await prisma.$transaction(async (tx) => {
    const m = await tx.riderMembership.findUnique({ where: { id: membershipId }, include: { organisation: { select: ORG_SELECT } } });
    if (!m || m.volunteerId !== profile.id) throw notFound('Application');
    if (!SLOT_STATUSES.includes(m.status)) throw conflict(`This membership is already ${m.status.toLowerCase()}`);
    // Leaving while suspended must not be a way round the suspension: the cooldown still applies
    const reapplyDays = await getNumber('RIDER_REAPPLY_DAYS', tx);
    const cooldownUntil = m.status === 'SUSPENDED' ? new Date(Date.now() + reapplyDays * DAY) : null;
    const updated = await tx.riderMembership.update({ where: { id: m.id }, data: { status: 'LEFT', decidedAt: new Date(), cooldownUntil }, include: { organisation: { select: ORG_SELECT } } });
    await recordTransition(tx, { entity: ENTITY.RIDER_MEMBERSHIP, entityId: m.id, from: m.status, to: 'LEFT', reason: m.status === 'PENDING' ? 'Rider withdrew the application' : 'Rider left the organisation', actorUserId: user.id });
    await refreshRiderApproval(tx, profile.id);
    await notifyUsers(tx, await orgUserIds(tx, m.organisationId), {
      type: 'RIDER_APPLICATION',
      message: m.status === 'PENDING' ? `${user.name} withdrew their rider application.` : `${user.name} is no longer a Food Rider for ${m.organisation.name}.`,
      link: '/organisation/riders',
    });
    return updated;
  }, TX_OPTIONS);
  return membershipView(result);
}

/** On duty = available right now: only on-duty riders can claim and get task alerts. */
export async function setDuty(user, onDuty) {
  const profile = profileOf(user);
  if (onDuty && !profile.conductAcceptedAt) throw forbidden('Accept the Food Rider code of conduct in your profile first.');
  // Going off duty also forgets the last live position (it is only needed while working)
  return prisma.volunteerProfile.update({ where: { id: profile.id }, data: { onDuty, ...(onDuty ? {} : { liveLatitude: null, liveLongitude: null, liveLocationAt: null }) }, select: { onDuty: true } });
}

// ---------------------------------------------------------------- organisation side

function orgOf(user) {
  if (!user.organisationId) throw forbidden('You do not belong to an organisation');
  return user.organisationId;
}

/** Riders are approved and managed by NGOs only (since 2026-12-13). */
function ngoOf(user) {
  const id = orgOf(user);
  if (user.organisation?.type !== RIDER_ORG_TYPE) throw forbidden('Riders are approved and managed by NGOs. Restaurants and marquees no longer approve riders.');
  return id;
}

// The terms an NGO accepts when it approves a rider (item 24)
export const NGO_RIDER_TERMS =
  'We have checked this rider\'s CNIC, face photo, driving licence and vehicle papers in person. We know who they are, we accept them as our rider and we take responsibility for them. The rider answers to us for any problem during a delivery.';

/** The NGO's riders and applications, newest first, with contact details, documents and each rider's record. */
export async function organisationRiders(user, { status } = {}) {
  const organisationId = ngoOf(user);
  const rows = await prisma.riderMembership.findMany({
    where: { organisationId, ...(status ? { status: { in: status.split(',') } } : {}) },
    // The NGO checks the rider in person, so it sees the full CNIC (decided 2026-12-20)
    include: { volunteer: { omit: { cnicEncrypted: false }, include: { user: { select: { id: true, name: true, email: true, phone: true } }, vehicles: true } } },
    orderBy: [{ status: 'asc' }, { appliedAt: 'desc' }],
  });
  const records = new Map((await riderRecords(rows.map((r) => r.volunteer))).map((r) => [r.volunteerId, r]));
  const docs = await prisma.document.findMany({
    where: { volunteerId: { in: rows.map((r) => r.volunteerId) } },
    select: { id: true, kind: true, volunteerId: true, vehicleId: true, fileName: true, mimeType: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((m) => {
    const v = m.volunteer;
    // Emergency contact only for riders the organisation has accepted (not for applicants)
    const accepted = m.status === 'APPROVED' || m.status === 'SUSPENDED';
    return {
      ...membershipView(m),
      termsAcceptedAt: m.termsAcceptedAt,
      rider: {
        volunteerId: v.id,
        name: v.user.name,
        email: v.user.email,
        phone: v.user.phone,
        cnicLast4: v.cnicLast4,
        cnic: cnicDisplay(v.cnicEncrypted, v.cnicLast4),
        drivingLicenceNumber: v.drivingLicenceNumber,
        adminCheck: v.adminCheckStatus,
        vehicleType: v.vehicleType,
        maxServings: v.maxServings,
        vehicles: v.vehicles.map((x) => ({ id: x.id, type: x.type, registrationNumber: x.registrationNumber, maxServings: x.maxServings, isActive: x.isActive })),
        serviceArea: v.serviceArea,
        availability: v.availability,
        workingHours: v.availableFromHour == null ? null : { from: v.availableFromHour, to: v.availableToHour },
        onDuty: v.onDuty,
        accountStatus: v.approvalStatus,
        emergencyContact: accepted ? { name: v.emergencyContactName, phone: v.emergencyContactPhone } : null,
        // CNIC picture, face photo, licence and vehicle papers (open with GET /api/documents/:id/file)
        documents: docs.filter((d) => d.volunteerId === v.id),
      },
      record: records.get(v.id),
    };
  });
}

const ACTIONS = {
  APPROVE: { from: ['PENDING'], to: 'APPROVED', verb: 'approved' },
  REJECT: { from: ['PENDING'], to: 'REJECTED', verb: 'rejected', cooldown: true },
  SUSPEND: { from: ['APPROVED'], to: 'SUSPENDED', verb: 'suspended' },
  REINSTATE: { from: ['SUSPENDED'], to: 'APPROVED', verb: 'reinstated' },
  REMOVE: { from: ['APPROVED', 'SUSPENDED'], to: 'REMOVED', verb: 'removed', cooldown: true },
};

/**
 * The NGO decides on one of its riders or applications. Approving needs the CNIC check and
 * the NGO's acceptance of responsibility (termsAccepted). Rejecting, suspending and
 * removing need a reason: a code from the list (reasonCode) and / or a written reason.
 */
export async function decide(user, membershipId, { action, reason: written, reasonCode, cnicChecked, termsAccepted }) {
  const organisationId = ngoOf(user);
  const rule = ACTIONS[action];
  let reason = written ?? null;
  if (reasonCode) {
    try {
      reason = reasonText(RIDER_REJECTION_REASONS, reasonCode, written);
    } catch (err) {
      throw badRequest(err.message);
    }
  }
  const result = await prisma.$transaction(async (tx) => {
    const m = await tx.riderMembership.findUnique({ where: { id: membershipId }, include: { organisation: { select: ORG_SELECT }, volunteer: { select: { id: true, userId: true, cnicLast4: true, approvalStatus: true, adminCheckStatus: true } } } });
    if (!m || m.organisationId !== organisationId) throw notFound('Rider application');
    if (!rule.from.includes(m.status)) throw conflict(`Cannot ${action.toLowerCase()} a rider whose membership is ${m.status.toLowerCase()}`);
    if (rule.to === 'APPROVED' && !orgCanAct(m.organisation)) throw forbidden('Your organisation must be verified before it can approve riders');
    if (action === 'APPROVE') {
      if (m.volunteer.adminCheckStatus !== 'VERIFIED') throw conflict('This rider has not passed the admin check yet');
      if (cnicChecked !== true) throw badRequest("Check the rider's original CNIC first, then confirm with cnicChecked: true");
      if (termsAccepted !== true) throw badRequest(`Accept responsibility for this rider first (termsAccepted: true): ${NGO_RIDER_TERMS}`);
      if (!m.volunteer.cnicLast4) throw conflict('This rider has not given a CNIC yet');
    }
    if ((action === 'REJECT' || action === 'SUSPEND' || action === 'REMOVE') && !reason) throw badRequest('Give the rider a reason');

    const now = new Date();
    const cooldownUntil = rule.cooldown ? new Date(now.getTime() + (await getNumber('RIDER_REAPPLY_DAYS', tx)) * DAY) : null;
    const updated = await tx.riderMembership.update({
      where: { id: m.id },
      data: {
        status: rule.to,
        decisionReason: reason ?? null,
        reasonCode: reasonCode ?? null,
        decidedById: user.id,
        decidedAt: now,
        cooldownUntil,
        ...(action === 'APPROVE' ? { cnicCheckedAt: now, termsAcceptedAt: now } : {}),
      },
      include: { organisation: { select: ORG_SELECT } },
    });
    await recordTransition(tx, { entity: ENTITY.RIDER_MEMBERSHIP, entityId: m.id, from: m.status, to: rule.to, reason: reason ? `${rule.verb}: ${reason}` : `${rule.verb} (CNIC ending ${m.volunteer.cnicLast4} checked)`, actorUserId: user.id });
    const status = await refreshRiderApproval(tx, m.volunteer.id);
    const extra = action === 'APPROVE' && status === 'VERIFIED' ? ' You can now switch on duty and claim tasks.' : '';
    await notifyUsers(tx, [m.volunteer.userId], {
      type: 'RIDER_APPLICATION',
      message: `${m.organisation.name} ${rule.verb} you as a Food Rider${reason ? `: ${reason}` : '.'}${extra}${cooldownUntil ? ` You can apply to it again from ${pkDateLabel(cooldownUntil)}.` : ''}`,
      link: '/rider/applications',
    });
    return updated;
  }, TX_OPTIONS);
  return membershipView(result);
}

// ---------------------------------------------------------------- records

/** Badges, earned from the rider's history (nothing stored). */
export function badgesFor({ delivered, servingsDelivered, failed, noShows, ratings }) {
  const badges = [];
  if (delivered >= 1) badges.push({ code: 'FIRST_RESCUE', label: 'First rescue' });
  if (delivered >= 10) badges.push({ code: 'TEN_RESCUES', label: '10 rescues' });
  if (delivered >= 50) badges.push({ code: 'FIFTY_RESCUES', label: '50 rescues' });
  if (servingsDelivered >= 500) badges.push({ code: 'FIVE_HUNDRED_SERVINGS', label: '500 servings delivered' });
  if (delivered >= 10 && failed === 0 && noShows === 0) badges.push({ code: 'ALWAYS_ON_TIME', label: 'Always on time' });
  if (ratings.average !== null && ratings.average >= 4.5) badges.push({ code: 'TOP_RATED', label: 'Top rated' });
  return badges;
}

/** Full records for several riders (profiles with id and userId). */
export async function riderRecords(profiles) {
  if (profiles.length === 0) return [];
  const ids = profiles.map((p) => p.id);
  const reliability = new Map((await volunteerReliability({ userIds: profiles.map((p) => p.userId) })).map((r) => [r.volunteerId, r]));
  const rows = await prisma.$queryRaw`
    SELECT t.volunteer_id AS "volunteerId",
      COUNT(*) FILTER (WHERE t.status = 'DELIVERED')::int AS delivered,
      COALESCE(SUM(a.quantity - a.lost_quantity) FILTER (WHERE t.status = 'DELIVERED'), 0)::int AS "servingsDelivered",
      COUNT(*) FILTER (WHERE a.status = 'FAILED' AND a.decision_reason LIKE 'Quality rejection%')::int AS "qualityRejections",
      COUNT(*) FILTER (WHERE a.status = 'FAILED' AND (a.decision_reason IS NULL OR a.decision_reason NOT LIKE 'Quality rejection%'))::int AS failed,
      -- Picked up but not delivered (late or lost on the way). Quality rejections are not counted
      -- here: the food may have been bad when the donor handed it over.
      COALESCE(SUM(GREATEST(0, p.quantity - COALESCE(d.quantity, 0))) FILTER (
        WHERE a.status = 'DELIVERED' OR (a.status = 'FAILED' AND (a.decision_reason IS NULL OR a.decision_reason NOT LIKE 'Quality rejection%'))
      ), 0)::int AS "lostInTransit"
    FROM rescue_tasks t
    JOIN allocations a ON a.id = t.allocation_id
    LEFT JOIN handover_records p ON p.task_id = t.id AND p.type = 'PICKUP'
    LEFT JOIN handover_records d ON d.task_id = t.id AND d.type = 'DELIVERY'
    WHERE t.volunteer_id = ANY(${ids}) AND p.id IS NOT NULL
    GROUP BY t.volunteer_id`;
  const stats = new Map(rows.map((r) => [r.volunteerId, r]));
  const ratings = await riderRatingSummary(ids);
  const limit = await getNumber('VOLUNTEER_NO_SHOW_LIMIT');
  return profiles.map((p) => {
    const s = stats.get(p.id) ?? { delivered: 0, servingsDelivered: 0, qualityRejections: 0, failed: 0, lostInTransit: 0 };
    const rel = reliability.get(p.id);
    const r = ratings.get(p.id);
    const finished = s.delivered + s.failed;
    return {
      volunteerId: p.id,
      deliveries: s.delivered,
      servingsDelivered: s.servingsDelivered,
      onTimeRate: finished ? Math.round((100 * s.delivered) / finished) : null,
      lateDeliveries: s.failed,
      qualityRejections: s.qualityRejections,
      lostInTransit: s.lostInTransit,
      noShows: p.noShowCount,
      warning: warningLevel(p.noShowCount, limit),
      reliability: rel ? { score: rel.score, level: rel.level } : null,
      ratings: r,
      badges: badgesFor({ delivered: s.delivered, servingsDelivered: s.servingsDelivered, failed: s.failed, noShows: p.noShowCount, ratings: r }),
    };
  });
}

/** One rider's record: the rider, an admin, or an organisation the rider applied to or works for. */
export async function riderRecord(user, volunteerId) {
  const profile = await prisma.volunteerProfile.findUnique({
    where: { id: volunteerId },
    include: { user: { select: { name: true } }, memberships: { include: { organisation: { select: ORG_SELECT } }, orderBy: { appliedAt: 'desc' } } },
  });
  if (!profile) throw notFound('Rider');
  const self = user.volunteerProfile?.id === profile.id;
  const theirOrg = user.organisationId && profile.memberships.some((m) => m.organisationId === user.organisationId);
  if (!self && user.role !== 'ADMIN' && !theirOrg) throw forbidden('You can only see the records of your own riders');
  const [record] = await riderRecords([profile]);
  return {
    ...record,
    name: profile.user.name,
    vehicleType: profile.vehicleType,
    maxServings: profile.maxServings,
    onDuty: profile.onDuty,
    accountStatus: profile.approvalStatus,
    adminCheck: profile.adminCheckStatus,
    organisations: profile.memberships
      .filter((m) => (m.status === 'APPROVED' || m.status === 'SUSPENDED') && m.organisation.type === RIDER_ORG_TYPE)
      .map((m) => ({ id: m.organisation.id, name: m.organisation.name, type: m.organisation.type, status: m.status })),
    cancellations: await cancellationSummary(prisma, profile.id),
    // Handovers where less food arrived than was picked up, with the reasons given (item 61)
    shortfalls: await prisma.handoverRecord.findMany({
      where: { type: 'DELIVERY', flaggedAt: { not: null }, task: { volunteerId: profile.id } },
      select: { taskId: true, quantity: true, giverQuantity: true, receiverQuantity: true, giverReason: true, receiverReason: true, flaggedAt: true },
      orderBy: { flaggedAt: 'desc' },
      take: 20,
    }),
  };
}

// ---------------------------------------------------------------- rider status (item 29, "My NGOs" item 36)

/** Where the rider stands: admin check, NGO applications, what is missing, warnings. */
export async function riderStatus(user) {
  const profile = profileOf(user);
  const fresh = await prisma.volunteerProfile.findUnique({
    where: { id: profile.id },
    include: { vehicles: { orderBy: { createdAt: 'asc' } }, memberships: { include: { organisation: { select: ORG_SELECT } }, orderBy: { appliedAt: 'desc' } } },
  });
  const ngoRows = fresh.memberships.filter((m) => m.organisation.type === RIDER_ORG_TYPE);
  const max = await getNumber('RIDER_MAX_ORGANISATIONS');
  const used = ngoRows.filter((m) => SLOT_STATUSES.includes(m.status)).length;
  const { latest } = await documentsOf({ volunteerId: profile.id });
  const missing = [];
  if (!fresh.drivingLicenceNumber) missing.push('DRIVING_LICENCE_NUMBER');
  for (const kind of ['RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE', 'VEHICLE_DOCUMENT']) if (!latest[kind]) missing.push(kind);
  const limit = await getNumber('VOLUNTEER_NO_SHOW_LIMIT');
  const approvedNgos = ngoRows.filter((m) => m.status === 'APPROVED');
  const next =
    fresh.approvalStatus === 'REJECTED' ? 'Your account is blocked. Contact an administrator.'
      : fresh.adminCheckStatus !== 'VERIFIED' ? (missing.length ? 'Upload the missing documents; an administrator then checks you (usually within 24 hours).' : 'Wait for the administrator to check your details (usually within 24 hours).')
        : approvedNgos.length === 0 ? (used ? 'Wait for an NGO to approve you, or apply to another NGO.' : 'Apply to up to 3 NGOs. One approval is enough to start.')
          : fresh.onDuty ? 'You are on duty: claim tasks of your NGOs.' : 'Switch on duty to see and claim tasks.';
  return {
    adminCheck: { status: fresh.adminCheckStatus, checkedAt: fresh.adminCheckedAt, reason: fresh.adminRejectionNote },
    accountStatus: fresh.approvalStatus,
    canWork: fresh.approvalStatus === 'VERIFIED',
    onDuty: fresh.onDuty,
    ngos: ngoRows.map((m) => ({ ...membershipView(m), termsAcceptedAt: m.termsAcceptedAt })),
    approvedNgos: approvedNgos.map((m) => ({ id: m.organisation.id, name: m.organisation.name, area: m.organisation.area })),
    places: { used, max, left: Math.max(0, max - used) },
    canApply: fresh.adminCheckStatus === 'VERIFIED' && fresh.approvalStatus !== 'REJECTED' && used < max,
    missingDocuments: missing,
    vehicles: fresh.vehicles,
    warnings: { noShows: fresh.noShowCount, level: warningLevel(fresh.noShowCount, limit), cancellations: await cancellationSummary(prisma, profile.id) },
    nextStep: next,
  };
}

// ---------------------------------------------------------------- vehicles (item 32)

async function ownVehicle(user, id) {
  const v = await prisma.riderVehicle.findUnique({ where: { id } });
  if (!v || v.volunteerId !== profileOf(user).id) throw notFound('Vehicle');
  return v;
}

export async function myVehicles(user) {
  return prisma.riderVehicle.findMany({ where: { volunteerId: profileOf(user).id }, include: { documents: { select: { id: true, fileName: true, createdAt: true } } }, orderBy: { createdAt: 'asc' } });
}

/** Add a vehicle (motorbike, car or pickup). The first one becomes the active vehicle. */
export async function addVehicle(user, { type, registrationNumber, maxServings }) {
  const profile = profileOf(user);
  if (!VEHICLES.includes(type)) throw badRequest('Choose motorbike, car or pickup');
  const count = await prisma.riderVehicle.count({ where: { volunteerId: profile.id } });
  if (count >= 5) throw conflict('You can register at most 5 vehicles');
  const tooMuch = capacityProblem(type, maxServings);
  if (tooMuch) throw badRequest(tooMuch);
  // One number plate, one vehicle: not twice for this rider, nor already another rider's
  if (registrationNumber) {
    const taken = await prisma.riderVehicle.findFirst({ where: { registrationNumber } });
    if (taken) throw conflict(taken.volunteerId === profile.id ? 'You have already added this vehicle' : 'This registration number belongs to another rider\'s vehicle');
  }
  return prisma.$transaction(async (tx) => {
    const active = count === 0 || !(await tx.riderVehicle.count({ where: { volunteerId: profile.id, isActive: true } }));
    const v = await tx.riderVehicle.create({ data: { volunteerId: profile.id, type, registrationNumber: registrationNumber ?? null, maxServings: maxServings ?? DEFAULT_CAPACITY[type], isActive: active } });
    if (active) await tx.volunteerProfile.update({ where: { id: profile.id }, data: { vehicleType: v.type, maxServings: v.maxServings } });
    return v;
  }, TX_OPTIONS);
}

/** Ride with another of your vehicles from now on (capacity follows it). */
export async function activateVehicle(user, id) {
  const profile = profileOf(user);
  const v = await ownVehicle(user, id);
  const busy = await prisma.rescueTask.count({ where: { volunteerId: profile.id, status: { in: ['CLAIMED', 'PICKED_UP', 'LOCKED'] } } });
  if (busy) throw conflict('Finish or give back your current tasks before changing vehicle');
  return prisma.$transaction(async (tx) => {
    await tx.riderVehicle.updateMany({ where: { volunteerId: profile.id, isActive: true }, data: { isActive: false } });
    const active = await tx.riderVehicle.update({ where: { id: v.id }, data: { isActive: true } });
    await tx.volunteerProfile.update({ where: { id: profile.id }, data: { vehicleType: active.type, maxServings: active.maxServings } });
    return active;
  }, TX_OPTIONS);
}

export async function removeVehicle(user, id) {
  const v = await ownVehicle(user, id);
  if (v.isActive) throw conflict('This is your active vehicle. Switch to another vehicle first.');
  await prisma.riderVehicle.delete({ where: { id: v.id } });
  return { removed: v.id };
}

// ---------------------------------------------------------------- live location (item 50)

/**
 * The rider's phone sends its position (browser geolocation) every minute or so while on
 * duty. It is shown to the restaurant and NGO only during the rider's active task.
 */
export async function updateLocation(user, { latitude, longitude }) {
  const profile = profileOf(user);
  await prisma.volunteerProfile.update({ where: { id: profile.id }, data: { liveLatitude: latitude, liveLongitude: longitude, liveLocationAt: new Date() } });
  return { latitude, longitude, at: new Date() };
}

// ---------------------------------------------------------------- pay per ride (items 25 and 9 of the notes)

const PAY_SELECT = {
  id: true, status: true, fareRs: true, rideDistanceKm: true, farePaidAt: true, updatedAt: true, tripKey: true, tripKm: true,
  farePayAnswer: true, farePayAnsweredAt: true, farePayDisputeReason: true,
  volunteer: { select: { id: true, user: { select: { name: true, phone: true } } } },
  allocation: { select: { quantity: true, lostQuantity: true, listing: { select: { description: true, area: true, organisation: { select: { name: true } } } }, request: { select: { ngoId: true, ngo: { select: { name: true } } } } } },
};

// The rider answers a payment within this many days; after that silence counts as "I got paid"
export const PAY_ANSWER_DAYS = 7;
const DAY_MS = 24 * 3_600_000;

/**
 * Where a ride's payment stands (2026-12-22, testing issue 5):
 *   TO_PAY           the NGO has not marked it paid
 *   WAITING          marked paid, the rider has not answered yet (still within 7 days)
 *   CONFIRMED        the rider said "I got paid"
 *   AUTO_CONFIRMED   marked paid more than 7 days ago and the rider never answered
 *   DISPUTED         the rider said "Not paid": open until the NGO pays again or the admin decides
 * Derived when read, so the 7-day rule needs no background job.
 */
export function payState(t, now = new Date()) {
  if (!t.farePaidAt) return 'TO_PAY';
  if (t.farePayAnswer === 'DISPUTED') return 'DISPUTED';
  if (t.farePayAnswer === 'CONFIRMED') return 'CONFIRMED';
  return now - new Date(t.farePaidAt) > PAY_ANSWER_DAYS * DAY_MS ? 'AUTO_CONFIRMED' : 'WAITING';
}
const OWED = ['TO_PAY', 'DISPUTED'];

const payRow = (t) => ({
  taskId: t.id,
  rider: t.volunteer ? { volunteerId: t.volunteer.id, name: t.volunteer.user.name, phone: t.volunteer.user.phone } : null,
  from: t.allocation.listing.organisation?.name, area: t.allocation.listing.area, food: t.allocation.listing.description,
  ngo: t.allocation.request.ngo.name,
  servings: t.allocation.quantity - t.allocation.lostQuantity,
  distanceKm: t.rideDistanceKm, fareRs: t.fareRs, paid: !!t.farePaidAt, paidAt: t.farePaidAt, deliveredAt: t.updatedAt,
  // Pooled trip: stops with the same tripKey were one ride (shown as one card)
  tripKey: t.tripKey ?? null, tripKm: t.tripKm ?? null,
  payState: payState(t),
  answeredAt: t.farePayAnsweredAt ?? null,
  disputeReason: t.farePayDisputeReason ?? null,
  answerBy: t.farePaidAt && !t.farePayAnswer ? new Date(new Date(t.farePaidAt).getTime() + PAY_ANSWER_DAYS * DAY_MS) : null,
});
const owedRs = (rows) => rows.filter((r) => OWED.includes(r.payState)).reduce((s, r) => s + r.fareRs, 0);

/** The rider's completed rides and what each NGO owes them. */
export async function myEarnings(user) {
  const profile = profileOf(user);
  const tasks = await prisma.rescueTask.findMany({ where: { volunteerId: profile.id, status: 'DELIVERED', fareRs: { not: null } }, select: PAY_SELECT, orderBy: { updatedAt: 'desc' }, take: 200 });
  const rows = tasks.map(payRow);
  return {
    fareTable: fareTable(),
    tripExtraPickupRs: await getNumber('TRIP_EXTRA_PICKUP_RS'),
    totalRs: rows.reduce((s, r) => s + r.fareRs, 0),
    unpaidRs: owedRs(rows),
    rides: rows,
  };
}

/**
 * What the NGO owes its riders. paid = 'false': still to pay, including disputed rides
 * (the rider said the money did not arrive); 'true': paid and not disputed; omitted: all.
 */
export async function ngoPayouts(user, { paid } = {}) {
  const ngoId = ngoOf(user);
  const where = { status: 'DELIVERED', collectorType: 'VOLUNTEER', fareRs: { not: null }, allocation: { request: { ngoId } } };
  if (paid === 'true') Object.assign(where, { farePaidAt: { not: null }, OR: [{ farePayAnswer: null }, { farePayAnswer: 'CONFIRMED' }] });
  if (paid === 'false') where.OR = [{ farePaidAt: null }, { farePayAnswer: 'DISPUTED' }];
  const tasks = await prisma.rescueTask.findMany({ where, select: PAY_SELECT, orderBy: { updatedAt: 'desc' }, take: 500 });
  const rows = tasks.map(payRow);
  return { fareTable: fareTable(), tripExtraPickupRs: await getNumber('TRIP_EXTRA_PICKUP_RS'), unpaidRs: owedRs(rows), rides: rows };
}

/**
 * The rider answers a payment the NGO marked: "I got paid" (CONFIRMED) or "Not paid"
 * (DISPUTED, with a reason). A dispute is shown to the NGO and the admins at once.
 * Within 7 days of the NGO marking it paid; a disputed ride can still be confirmed later
 * (the money arrived after all).
 */
export async function answerPayment(user, { taskIds, answer, reason }) {
  const profile = profileOf(user);
  const tasks = await prisma.rescueTask.findMany({ where: { id: { in: taskIds } }, select: { ...PAY_SELECT, volunteerId: true } });
  if (tasks.length !== taskIds.length || tasks.some((t) => t.volunteerId !== profile.id)) throw notFound('Ride');
  const now = new Date();
  for (const t of tasks) {
    const state = payState(t, now);
    if (state === 'TO_PAY') throw conflict('The NGO has not marked this ride as paid yet');
    if (answer === 'CONFIRMED' && state === 'CONFIRMED') continue;
    if (answer === 'DISPUTED' && state !== 'WAITING') {
      throw conflict(state === 'AUTO_CONFIRMED'
        ? `More than ${PAY_ANSWER_DAYS} days have passed, so this payment counts as received. Contact an administrator if the money never came.`
        : state === 'DISPUTED' ? 'You already said this ride was not paid' : 'You already confirmed this payment');
    }
    if (answer === 'CONFIRMED' && state === 'AUTO_CONFIRMED') continue;
  }
  const changing = tasks.filter((t) => payState(t, now) !== 'CONFIRMED' && payState(t, now) !== 'AUTO_CONFIRMED');
  if (!changing.length) return { answered: 0 };
  await prisma.$transaction(async (tx) => {
    for (const t of changing) {
      await tx.rescueTask.update({
        where: { id: t.id },
        data: answer === 'CONFIRMED'
          ? { farePayAnswer: 'CONFIRMED', farePayAnsweredAt: now, farePayDisputeReason: null }
          : { farePayAnswer: 'DISPUTED', farePayAnsweredAt: now, farePayDisputeReason: reason },
      });
      await recordTransition(tx, { entity: ENTITY.TASK, entityId: t.id, from: 'DELIVERED', to: 'DELIVERED', reason: answer === 'CONFIRMED' ? `Rider confirmed the payment of Rs ${t.fareRs}` : `Rider says Rs ${t.fareRs} was not paid: ${reason}`, actorUserId: user.id });
    }
    const ngoIds = [...new Set(changing.map((t) => t.allocation.request.ngoId))];
    const rs = changing.reduce((s, t) => s + t.fareRs, 0);
    for (const ngoId of ngoIds) {
      const mine = changing.filter((t) => t.allocation.request.ngoId === ngoId);
      const sum = mine.reduce((s, t) => s + t.fareRs, 0);
      await notifyUsers(tx, await orgUserIds(tx, ngoId), answer === 'CONFIRMED'
        ? { type: 'RIDER_PAY_CONFIRMED', message: `${user.name} confirmed receiving Rs ${sum} for ${mine.length} ride(s).`, link: '/ngo/payouts' }
        : { type: 'RIDER_PAY_DISPUTED', message: `${user.name} says Rs ${sum} for ${mine.length} ride(s) was not paid: "${reason}". Check and pay again, or contact the rider.`, link: '/ngo/payouts' });
    }
    if (answer === 'DISPUTED') {
      await notifyUsers(tx, await adminUserIds(tx), { type: 'RIDER_PAY_DISPUTED', message: `Payment dispute: ${user.name} says Rs ${rs} for ${changing.length} ride(s) was not paid.`, link: '/admin/reports' });
    }
  }, TX_OPTIONS);
  return { answered: changing.length };
}

/** Admins: every open payment dispute, oldest first. */
export async function payDisputes() {
  const tasks = await prisma.rescueTask.findMany({ where: { farePayAnswer: 'DISPUTED' }, select: PAY_SELECT, orderBy: { farePayAnsweredAt: 'asc' }, take: 200 });
  return tasks.map(payRow);
}

/**
 * An admin settles a dispute after talking to both sides: PAID closes it as received;
 * NOT_PAID puts the ride back to "to pay" for the NGO. Both sides are told.
 */
export async function resolvePayDispute(admin, taskId, { outcome, note }) {
  const t = await prisma.rescueTask.findUnique({ where: { id: taskId }, select: { ...PAY_SELECT, volunteer: { select: { id: true, userId: true, user: { select: { name: true, phone: true } } } } } });
  if (!t) throw notFound('Ride');
  if (t.farePayAnswer !== 'DISPUTED') throw conflict('This ride has no open payment dispute');
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.rescueTask.update({
      where: { id: taskId },
      data: outcome === 'PAID'
        ? { farePayAnswer: 'CONFIRMED', farePayAnsweredAt: now, farePayDisputeReason: null }
        : { farePaidAt: null, farePayAnswer: null, farePayAnsweredAt: null, farePayDisputeReason: null },
    });
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: taskId, from: 'DELIVERED', to: 'DELIVERED', reason: `Admin settled the payment dispute: ${outcome === 'PAID' ? 'paid' : 'not paid, back to the NGO to pay'}. ${note}`, actorUserId: admin.id });
    const message = outcome === 'PAID'
      ? `An administrator closed the payment dispute for task #${taskId} as paid (Rs ${t.fareRs}). ${note}`
      : `An administrator found that task #${taskId} (Rs ${t.fareRs}) was not paid. It is back on the NGO's "to pay" list. ${note}`;
    await notifyUsers(tx, [t.volunteer?.userId].filter(Boolean), { type: 'RIDER_PAY_SETTLED', message, link: '/rider/earnings' });
    await notifyUsers(tx, await orgUserIds(tx, t.allocation.request.ngoId), { type: 'RIDER_PAY_SETTLED', message, link: '/ngo/payouts' });
  }, TX_OPTIONS);
  return { taskId, outcome };
}

/** The NGO records that it paid these rides (outside the app). */
export async function markPaid(user, taskIds) {
  const ngoId = ngoOf(user);
  const tasks = await prisma.rescueTask.findMany({ where: { id: { in: taskIds } }, select: { id: true, status: true, fareRs: true, farePaidAt: true, farePayAnswer: true, volunteer: { select: { userId: true } }, allocation: { select: { request: { select: { ngoId: true } } } } } });
  if (tasks.length !== taskIds.length || tasks.some((t) => t.allocation.request.ngoId !== ngoId)) throw notFound('Ride');
  if (tasks.some((t) => t.status !== 'DELIVERED' || t.fareRs === null)) throw conflict('Only completed deliveries are paid');
  const now = new Date();
  // A disputed ride can be marked paid again once the NGO has paid: the rider answers again
  const toPay = tasks.filter((t) => !t.farePaidAt || t.farePayAnswer === 'DISPUTED');
  await prisma.rescueTask.updateMany({ where: { id: { in: toPay.map((t) => t.id) } }, data: { farePaidAt: now, farePayAnswer: null, farePayAnsweredAt: null, farePayDisputeReason: null } });
  const byRider = new Map();
  for (const t of toPay) byRider.set(t.volunteer?.userId, (byRider.get(t.volunteer?.userId) ?? 0) + t.fareRs);
  for (const [userId, rs] of byRider) {
    if (userId) await notifyUsers(prisma, [userId], { type: 'RIDER_PAID', message: `${user.organisation.name} marked Rs ${rs} as paid for ${toPay.filter((t) => t.volunteer?.userId === userId).length} ride(s).`, link: '/rider/earnings' });
  }
  return { paid: toPay.length, totalRs: toPay.reduce((s, t) => s + t.fareRs, 0) };
}
