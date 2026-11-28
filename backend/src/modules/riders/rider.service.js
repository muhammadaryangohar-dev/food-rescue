// Food Riders (role VOLUNTEER in the code): applications to organisations, the
// organisation's decisions, the on-duty switch and the rider's record.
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
import { notifyUsers, orgUserIds } from '../../lib/notify.js';
import { getNumber } from '../../lib/config.js';
import { orgCanAct } from '../../lib/access.js';
import { pkDateLabel } from '../../lib/time.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { SLOT_STATUSES, refreshRiderApproval, warningLevel } from '../../lib/riders.js';
import { volunteerReliability } from '../tracking/reliability.service.js';
import { riderRatingSummary } from './rating.service.js';

const DAY = 86_400_000;
const ORG_SELECT = { id: true, name: true, type: true, area: true, verificationStatus: true, licenceExpiresOn: true };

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

/** Apply to work for an organisation (max RIDER_MAX_ORGANISATIONS at once). */
export async function apply(user, { organisationId, note }) {
  const profile = profileOf(user);
  if (!profile.conductAcceptedAt) throw forbidden('Accept the Food Rider code of conduct in your profile before applying.');
  if (profile.approvalStatus === 'REJECTED') throw forbidden('Your rider account has been blocked by an administrator.');

  const result = await prisma.$transaction(async (tx) => {
    const org = await tx.organisation.findUnique({ where: { id: organisationId }, select: ORG_SELECT });
    if (!org) throw notFound('Organisation');
    if (!orgCanAct(org)) throw conflict(`${org.name} is not verified (or its food licence has expired), so it cannot take riders right now`);

    const max = await getNumber('RIDER_MAX_ORGANISATIONS', tx);
    const used = await tx.riderMembership.count({ where: { volunteerId: profile.id, status: { in: SLOT_STATUSES }, organisationId: { not: organisationId } } });
    const existing = await tx.riderMembership.findUnique({ where: { volunteerId_organisationId: { volunteerId: profile.id, organisationId } } });
    if (existing && SLOT_STATUSES.includes(existing.status)) {
      throw conflict(`You already have a ${existing.status.toLowerCase()} membership with ${org.name}`);
    }
    if (used >= max) throw conflict(`You can apply to or work for at most ${max} organisations. Leave one first.`, { code: 'TOO_MANY_ORGANISATIONS', max });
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
      message: `${user.name} applied to be a Food Rider for ${org.name}. Check their CNIC before approving.`,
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
  return prisma.volunteerProfile.update({ where: { id: profile.id }, data: { onDuty }, select: { onDuty: true } });
}

// ---------------------------------------------------------------- organisation side

function orgOf(user) {
  if (!user.organisationId) throw forbidden('You do not belong to an organisation');
  return user.organisationId;
}

/** The organisation's riders and applications, with contact details and each rider's record. */
export async function organisationRiders(user, { status } = {}) {
  const organisationId = orgOf(user);
  const rows = await prisma.riderMembership.findMany({
    where: { organisationId, ...(status ? { status: { in: status.split(',') } } : {}) },
    include: { volunteer: { include: { user: { select: { id: true, name: true, email: true, phone: true } } } } },
    orderBy: [{ status: 'asc' }, { appliedAt: 'desc' }],
  });
  const records = new Map((await riderRecords(rows.map((r) => r.volunteer))).map((r) => [r.volunteerId, r]));
  return rows.map((m) => {
    const v = m.volunteer;
    // Emergency contact only for riders the organisation has accepted (not for applicants)
    const accepted = m.status === 'APPROVED' || m.status === 'SUSPENDED';
    return {
      ...membershipView(m),
      rider: {
        volunteerId: v.id,
        name: v.user.name,
        email: v.user.email,
        phone: v.user.phone,
        cnicLast4: v.cnicLast4,
        vehicleType: v.vehicleType,
        maxServings: v.maxServings,
        serviceArea: v.serviceArea,
        availability: v.availability,
        workingHours: v.availableFromHour == null ? null : { from: v.availableFromHour, to: v.availableToHour },
        onDuty: v.onDuty,
        accountStatus: v.approvalStatus,
        emergencyContact: accepted ? { name: v.emergencyContactName, phone: v.emergencyContactPhone } : null,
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

/** The organisation decides on one of its riders or applications. */
export async function decide(user, membershipId, { action, reason, cnicChecked }) {
  const organisationId = orgOf(user);
  const rule = ACTIONS[action];
  const result = await prisma.$transaction(async (tx) => {
    const m = await tx.riderMembership.findUnique({ where: { id: membershipId }, include: { organisation: { select: ORG_SELECT }, volunteer: { select: { id: true, userId: true, cnicLast4: true, approvalStatus: true } } } });
    if (!m || m.organisationId !== organisationId) throw notFound('Rider application');
    if (!rule.from.includes(m.status)) throw conflict(`Cannot ${action.toLowerCase()} a rider whose membership is ${m.status.toLowerCase()}`);
    if (rule.to === 'APPROVED' && !orgCanAct(m.organisation)) throw forbidden('Your organisation must be verified (with a valid food licence) before it can approve riders');
    if (action === 'APPROVE') {
      if (cnicChecked !== true) throw badRequest("Check the rider's original CNIC first, then confirm with cnicChecked: true");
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
        decidedById: user.id,
        decidedAt: now,
        cooldownUntil,
        ...(action === 'APPROVE' ? { cnicCheckedAt: now } : {}),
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
    organisations: profile.memberships.filter((m) => m.status === 'APPROVED' || m.status === 'SUSPENDED').map((m) => ({ id: m.organisation.id, name: m.organisation.name, type: m.organisation.type, status: m.status })),
  };
}
