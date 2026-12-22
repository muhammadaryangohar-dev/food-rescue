// M12 admin controls + FR2 verification and administration.
import { prisma, TX_OPTIONS } from '../../lib/prisma.js';
import { withAllocationLock } from '../../lib/lock.js';
import { recordTransition, ENTITY } from '../../lib/history.js';
import { notifyUsers, orgUserIds } from '../../lib/notify.js';
import { getAllConfig, invalidateConfigCache } from '../../lib/config.js';
import { CONFIG_DEFAULTS } from '../../config/defaults.js';
import { badRequest, notFound } from '../../lib/errors.js';
import { publicUser, licenceExpired, cityOfArea, AUTHORITY_FOR_CITY } from '../../lib/access.js';
import { ORG_REJECTION_REASONS, RIDER_REJECTION_REASONS, reasonText, isFinalReason } from '../../lib/reasons.js';
import { cnicDisplay, refreshRiderApproval } from '../../lib/riders.js';
import { latestByKind } from '../documents/document.service.js';
import { releaseBlockedRiderTasks } from '../rescue/rescue.service.js';
import { createAllocation } from '../allocations/allocation.service.js';
import { runSweep } from '../allocations/sweep.service.js';
import { runMatchingNow } from '../matching/matching.trigger.js';

// ---------------------------------------------------------------- verification

/**
 * What the admin must look at for a donor business, as flags for the approval view
 * (item 12): licence state, certificate and its scan, owner details, city/authority match.
 */
export function licenceStatus(org, docs = {}) {
  if (org.type === 'NGO') return null;
  const cert = docs.FOOD_CERTIFICATE ?? null;
  const expected = AUTHORITY_FOR_CITY[org.city ?? cityOfArea(org.area)];
  const problems = [];
  if (!cert) problems.push('LICENCE_MISSING');
  if (!org.licenceNumber) problems.push('LICENCE_NUMBER_MISSING');
  if (!org.licenceExpiresOn) problems.push('EXPIRY_MISSING');
  if (licenceExpired(org)) problems.push('LICENCE_EXPIRED');
  if (org.licenceAuthority && expected && org.licenceAuthority !== expected) problems.push('WRONG_AUTHORITY');
  if (!org.ownerName || !org.ownerCnicLast4) problems.push('OWNER_DETAILS_MISSING');
  const scan = cert?.ocrFields ?? null;
  if (scan?.businessName && !org.name.toLowerCase().split(/\s+/).some((w) => w.length > 2 && scan.businessName.toLowerCase().includes(w))) problems.push('LICENCE_NAME_MISMATCH');
  return {
    state: licenceExpired(org) ? 'EXPIRED' : problems.length ? 'CHECK_NEEDED' : 'OK',
    licenceExpired: licenceExpired(org),
    expectedAuthority: expected,
    certificate: cert ? { id: cert.id, fileName: cert.fileName, uploadedAt: cert.createdAt, scanStatus: cert.ocrStatus, scanned: scan } : null,
    problems,
  };
}

const USER_PICK = { select: { id: true, name: true, email: true, phone: true } };

// Newest first (item 7). Donor businesses come with their licence status and documents.
export async function pendingVerifications(status = 'PENDING') {
  const [organisations, volunteers] = await Promise.all([
    prisma.organisation.findMany({ where: { verificationStatus: status }, include: { users: USER_PICK }, omit: { ownerCnicEncrypted: false }, orderBy: { createdAt: 'desc' } }),
    // Riders: the admin's own check comes first; NGO approvals follow (see riders module)
    prisma.volunteerProfile.findMany({
      where: { adminCheckStatus: status },
      omit: { cnicEncrypted: false },
      include: { user: { select: { id: true, name: true, email: true, phone: true, createdAt: true } }, vehicles: true, memberships: { include: { organisation: { select: { id: true, name: true, type: true } } } } },
      orderBy: { user: { createdAt: 'desc' } },
    }),
  ]);
  const orgDocs = await prisma.document.findMany({ where: { organisationId: { in: organisations.map((o) => o.id) } }, select: DOC_META, orderBy: { createdAt: 'desc' } });
  const riderDocs = await prisma.document.findMany({ where: { volunteerId: { in: volunteers.map((v) => v.id) } }, select: DOC_META, orderBy: { createdAt: 'desc' } });
  const group = (docs, key) => {
    const m = new Map();
    for (const d of docs) {
      if (!m.has(d[key])) m.set(d[key], []);
      m.get(d[key]).push(d);
    }
    return m;
  };
  const byOrg = group(orgDocs, 'organisationId');
  const byRider = group(riderDocs, 'volunteerId');
  return {
    organisations: organisations.map((o) => {
      const { ownerCnicHash, ownerCnicEncrypted, ...rest } = o;
      const safe = { ...rest, ownerCnic: cnicDisplay(ownerCnicEncrypted, o.ownerCnicLast4) };
      const docs = latestByKind(byOrg.get(o.id) ?? []);
      return o.type === 'NGO' ? safe : { ...safe, licenceExpired: licenceExpired(o), licence: licenceStatus(o, docs), documents: Object.values(docs) };
    }),
    volunteers: volunteers.map((v) => riderCheckView(v, byRider.get(v.id) ?? [])),
  };
}

const DOC_META = { id: true, kind: true, organisationId: true, volunteerId: true, vehicleId: true, fileName: true, mimeType: true, sizeBytes: true, ocrStatus: true, ocrFields: true, createdAt: true };

/** A rider as the admin sees them for the first check (item 10): what is there and what is missing. */
function riderCheckView(v, docs) {
  const { cnicHash, cnicEncrypted, ...rest } = v;
  // The full CNIC for the admin; older accounts show "ends in 1234" until the rider re-enters it
  const safe = { ...rest, cnic: cnicDisplay(cnicEncrypted, v.cnicLast4), cnicFull: !!cnicEncrypted };
  const latest = latestByKind(docs);
  const missing = [];
  if (!v.cnicLast4) missing.push('CNIC');
  if (!v.drivingLicenceNumber) missing.push('DRIVING_LICENCE_NUMBER');
  if (!v.emergencyContactName || !v.emergencyContactPhone) missing.push('EMERGENCY_CONTACT');
  for (const kind of ['RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE']) if (!latest[kind]) missing.push(kind);
  if (!docs.some((d) => d.kind === 'VEHICLE_DOCUMENT')) missing.push('VEHICLE_DOCUMENT');
  return { ...safe, documents: Object.values(latest).concat(docs.filter((d) => d.kind === 'VEHICLE_DOCUMENT' && latest.VEHICLE_DOCUMENT?.id !== d.id)), missing };
}

/** One organisation with everything the admin needs (popup, item 12). */
export async function organisationDetails(id) {
  const o = await prisma.organisation.findUnique({ where: { id }, include: { users: USER_PICK }, omit: { ownerCnicEncrypted: false } });
  if (!o) throw notFound('Organisation');
  const docs = await prisma.document.findMany({ where: { organisationId: id }, select: DOC_META, orderBy: { createdAt: 'desc' } });
  const { ownerCnicHash, ownerCnicEncrypted, ...safe } = o;
  return { ...safe, ownerCnic: cnicDisplay(ownerCnicEncrypted, o.ownerCnicLast4), licence: licenceStatus(o, latestByKind(docs)), documents: docs };
}

/** One rider with documents, vehicles and NGO applications (popup, item 8). */
export async function volunteerDetails(id) {
  const v = await prisma.volunteerProfile.findUnique({
    where: { id },
    omit: { cnicEncrypted: false },
    include: { user: { select: { id: true, name: true, email: true, phone: true, createdAt: true, active: true } }, vehicles: true, memberships: { include: { organisation: { select: { id: true, name: true, type: true } } }, orderBy: { appliedAt: 'desc' } } },
  });
  if (!v) throw notFound('Rider');
  const docs = await prisma.document.findMany({ where: { volunteerId: id }, select: DOC_META, orderBy: { createdAt: 'desc' } });
  return riderCheckView(v, docs);
}

const VERIFY_MESSAGE = { VERIFIED: 'has been verified. You can now use FoodRescue fully.', REJECTED: 'was not approved.', PENDING: 'is pending review again.' };

/**
 * Approve, reject or reset a business / NGO. Rejecting needs a reason code (item 11); a
 * final code (duplicate, fake, food-safety record) also blocks the organisation.
 * Approving a donor business needs its certificate, licence number and a valid expiry date.
 */
export async function setOrganisationVerification(id, { status, reasonCode, note } = {}) {
  const current = await prisma.organisation.findUnique({ where: { id } });
  if (!current) throw notFound('Organisation');
  if (status === 'VERIFIED' && current.blockedAt) throw badRequest(`${current.name} is blocked. Unblock it first, then approve it.`);
  if (status === 'VERIFIED' && current.type !== 'NGO') {
    // Only licensed businesses donate: an expired licence cannot be approved
    if (licenceExpired(current)) {
      throw badRequest(`The food licence of "${current.name}" expired on ${current.licenceExpiresOn.toISOString().slice(0, 10)}. Ask the business to upload a renewed licence first.`);
    }
    const cert = await prisma.document.count({ where: { organisationId: id, kind: 'FOOD_CERTIFICATE' } });
    const gaps = [!cert && 'the food authority certificate', !current.licenceNumber && 'the licence number', !current.licenceExpiresOn && 'the licence expiry date'].filter(Boolean);
    if (gaps.length) throw badRequest(`Before approving, ${current.name} needs ${gaps.join(', ')}. Enter what the certificate shows, or ask the business to upload it.`);
    const expected = AUTHORITY_FOR_CITY[current.city ?? cityOfArea(current.area)];
    if (current.licenceAuthority !== expected) throw badRequest(`${current.city ?? 'This'} business needs a ${expected} licence, not ${current.licenceAuthority ?? 'none'}`);
  }
  let reason = null;
  if (status === 'REJECTED') {
    if (!reasonCode) throw badRequest('Choose a reason for rejecting (reasonCode)');
    try {
      reason = reasonText(ORG_REJECTION_REASONS, reasonCode, note);
    } catch (err) {
      throw badRequest(err.message);
    }
  }
  const final = status === 'REJECTED' && isFinalReason(ORG_REJECTION_REASONS, reasonCode);
  const org = await prisma.organisation.update({
    where: { id },
    data: {
      verificationStatus: status,
      rejectionCode: status === 'REJECTED' ? reasonCode : null,
      rejectionNote: status === 'REJECTED' ? reason : null,
      ...(final ? { blockedAt: new Date(), blockReason: reason } : {}),
    },
  });
  const message = status === 'REJECTED'
    ? `Your organisation "${org.name}" was not approved: ${reason}${final ? ' This decision is final.' : ' Fix this and your account will be checked again.'}`
    : `Your organisation "${org.name}" ${VERIFY_MESSAGE[status]}`;
  await notifyUsers(prisma, await orgUserIds(prisma, id), { type: 'VERIFICATION', message });
  const { ownerCnicHash, ...safe } = org;
  return safe;
}

/** Admin licence corrections from the certificate (item 13: the admin checks the scan). */
export async function updateOrganisationLicence(id, data) {
  const current = await prisma.organisation.findUnique({ where: { id } });
  if (!current) throw notFound('Organisation');
  if (current.type === 'NGO') throw badRequest('NGOs have no food licence');
  if (data.licenceExpiresOn && data.licenceExpiresOn < new Date(new Date().toISOString().slice(0, 10))) {
    throw badRequest('This expiry date is in the past: the business needs a renewed licence');
  }
  if (data.licenceNumber) {
    const taken = await prisma.organisation.findFirst({ where: { licenceAuthority: data.licenceAuthority ?? current.licenceAuthority, licenceNumber: data.licenceNumber, id: { not: id } }, select: { name: true } });
    if (taken) throw badRequest(`This licence number is already registered to ${taken.name}`);
  }
  const org = await prisma.organisation.update({ where: { id }, data });
  const { ownerCnicHash, ...safe } = org;
  return safe;
}

/** Block / unblock an organisation (item 9). A blocked organisation cannot log in or act. */
export async function setOrganisationBlocked(user, id, { blocked, reason }) {
  const current = await prisma.organisation.findUnique({ where: { id } });
  if (!current) throw notFound('Organisation');
  if (blocked && !reason) throw badRequest('Give a reason for blocking');
  const org = await withAllocationLock(async (tx) => {
    const updated = await tx.organisation.update({ where: { id }, data: blocked ? { blockedAt: new Date(), blockReason: reason } : { blockedAt: null, blockReason: null } });
    await recordTransition(tx, { entity: 'ORGANISATION', entityId: id, from: current.blockedAt ? 'BLOCKED' : 'ACTIVE', to: blocked ? 'BLOCKED' : 'ACTIVE', reason: reason ?? 'Unblocked', actorUserId: user.id });
    return updated;
  });
  await notifyUsers(prisma, await orgUserIds(prisma, id), {
    type: 'VERIFICATION',
    message: blocked ? `${org.name} has been blocked by an administrator: ${reason}` : `${org.name} has been unblocked. You can use FoodRescue again.`,
  });
  const { ownerCnicHash, ...safe } = org;
  return safe;
}

/**
 * The admin's first check of a rider (item 10): CNIC, name, driving licence and vehicle
 * papers. VERIFIED lets the rider apply to NGOs (they start working after one NGO approves).
 * REJECTED needs a reason code; it is also the admin block that works everywhere.
 * PENDING sends the rider back to the check.
 */
export async function setVolunteerApproval(id, status, { resetNoShows = false, reasonCode, note } = {}) {
  const current = await prisma.volunteerProfile.findUnique({ where: { id } });
  if (!current) throw notFound('Rider');
  // Already approved and only clearing the no-show count: the documents were checked then
  if (status === 'VERIFIED' && !(current.adminCheckStatus === 'VERIFIED' && resetNoShows)) {
    // One approval by the admin, and only with everything checked: CNIC, licence number,
    // emergency contact and the CNIC picture, face photo, licence picture and vehicle papers
    const docs = await prisma.document.findMany({ where: { volunteerId: id }, select: DOC_META });
    const { missing } = riderCheckView(current, docs);
    if (missing.length) {
      const label = { CNIC: 'CNIC number', DRIVING_LICENCE_NUMBER: 'driving licence number', EMERGENCY_CONTACT: 'emergency contact', RIDER_CNIC: 'CNIC picture', RIDER_FACE: 'face photo', DRIVING_LICENCE: 'driving licence picture', VEHICLE_DOCUMENT: 'vehicle papers' };
      throw badRequest(`This rider cannot be approved yet. Missing: ${missing.map((m) => label[m] ?? m).join(', ')}.`, { code: 'DOCUMENTS_MISSING', missing });
    }
  }
  let reason = null;
  if (status === 'REJECTED') {
    if (!reasonCode) throw badRequest('Choose a reason for rejecting or blocking the rider (reasonCode)');
    try {
      reason = reasonText(RIDER_REJECTION_REASONS, reasonCode, note);
    } catch (err) {
      throw badRequest(err.message);
    }
  }
  const v = await prisma.$transaction(async (tx) => {
    await tx.volunteerProfile.update({
      where: { id },
      data: {
        adminCheckStatus: status,
        adminCheckedAt: new Date(),
        adminRejectionCode: status === 'REJECTED' ? reasonCode : null,
        adminRejectionNote: reason,
        // REJECTED is an admin block that works everywhere; lifting it re-checks the NGOs
        ...(status === 'REJECTED' ? { approvalStatus: 'REJECTED', onDuty: false } : current.approvalStatus === 'REJECTED' ? { approvalStatus: 'PENDING' } : {}),
        ...(resetNoShows ? { noShowCount: 0 } : {}),
      },
    });
    if (status !== 'REJECTED') await refreshRiderApproval(tx, id);
    return tx.volunteerProfile.findUnique({ where: { id } });
  }, TX_OPTIONS);
  // A block also frees the tasks the rider claimed but has not collected
  if (status === 'REJECTED') await withAllocationLock((tx) => releaseBlockedRiderTasks(tx, id, null));
  const message = {
    VERIFIED: v.approvalStatus === 'VERIFIED'
      ? 'passed the admin check. You can claim tasks for your NGOs.'
      : 'passed the admin check. Now apply to up to 3 NGOs; you can start once one of them approves you.',
    REJECTED: `has been blocked by an administrator: ${reason}`,
    PENDING: 'is waiting for the admin check again.',
  }[status];
  await notifyUsers(prisma, [v.userId], { type: 'VERIFICATION', message: `Your Food Rider account ${message}`, link: '/rider/organisations' });
  const { cnicHash, ...safe } = v;
  return safe;
}

// ---------------------------------------------------------------- users

export async function listUsers({ role, active }) {
  const where = {};
  if (role) where.role = role;
  if (active !== undefined) where.active = active === 'true';
  const users = await prisma.user.findMany({
    where,
    include: { organisation: { select: { id: true, name: true, type: true, verificationStatus: true } }, volunteerProfile: true },
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  return users.map(publicUser);
}

export async function setUserActive(admin, id, active) {
  if (admin.id === id && !active) throw badRequest('You cannot deactivate your own account');
  const user = await prisma.user.update({ where: { id }, data: { active } });
  return publicUser(user);
}

// ---------------------------------------------------------------- config panel

export async function getConfigView() {
  const values = await getAllConfig();
  const rows = await prisma.systemConfig.findMany({ include: { updatedBy: { select: { name: true } } } });
  const meta = Object.fromEntries(rows.map((r) => [r.key, r]));
  return Object.keys(values).sort().map((key) => ({
    key,
    value: values[key],
    description: meta[key]?.description ?? CONFIG_DEFAULTS[key]?.description ?? null,
    default: CONFIG_DEFAULTS[key]?.value ?? null,
    updatedBy: meta[key]?.updatedBy?.name ?? null,
    updatedAt: meta[key]?.updatedAt ?? null,
  }));
}

// Allowed range of each setting (whole numbers). A speed of 0 would make every travel time
// infinite and block all listings; 0 wrong codes would lock every handover.
const CONFIG_RANGE = (key) => {
  if (key.startsWith('WEIGHT_')) return [0, 100];
  if (key === 'RIDER_LOW_RATING') return [1, 5];
  if (key === 'AVERAGE_SPEED_KMH') return [1, 120];
  if (['RIDER_PRIORITY_MINUTES', 'RIDER_FREE_CANCEL_MINUTES', 'HANDOVER_BUFFER_MINUTES', 'RIDER_LATE_UNCLAIM_MINUTES', 'TRIP_EXTRA_PICKUP_RS'].includes(key)) return [0, 10000];
  return [1, 100000];
};

export async function setConfig(admin, key, value) {
  if (!CONFIG_DEFAULTS[key]) throw badRequest(`${key} is not a setting`);
  if (value === '' || value === null || value === undefined || !Number.isInteger(Number(value))) throw badRequest(`${key} must be a whole number`);
  const [min, max] = CONFIG_RANGE(key);
  if (Number(value) < min || Number(value) > max) throw badRequest(`${key} must be between ${min} and ${max}`);
  const row = await prisma.systemConfig.upsert({
    where: { key },
    update: { value: String(value), updatedById: admin.id },
    create: { key, value: String(value), description: CONFIG_DEFAULTS[key]?.description, updatedById: admin.id },
  });
  invalidateConfigCache();
  return row;
}

// ---------------------------------------------------------------- engine controls

export const runSweepNow = () => runSweep();
export const runMatching = () => runMatchingNow('admin');

/** Manual allocation tool (also used by the concurrency demo). Goes through every rule and the lock. */
export function manualAllocation(admin, { listingId, requestId, quantity, explanation }) {
  return createAllocation({ listingId, requestId, quantity, explanation: explanation || 'Manual allocation by administrator', actorUserId: admin.id });
}

/**
 * Expiry simulation (M12): move one deadline into the past, then run the sweep, so
 * the demo can show expiry and reallocation without waiting hours.
 */
export async function simulateExpiry(admin, { listingId, allocationId, requestId, taskId }) {
  const past = new Date(Date.now() - 60_000);
  const note = 'Deadline moved to the past by expiry simulation';

  await withAllocationLock(async (tx) => {
    if (allocationId) {
      const a = await tx.allocation.findUnique({ where: { id: allocationId }, include: { listing: true } });
      if (!a) throw notFound('Allocation');
      if (a.status === 'PROPOSED') await tx.allocation.update({ where: { id: a.id }, data: { responseDeadline: past } });
      else if (a.status === 'ACCEPTED') await tx.allocation.update({ where: { id: a.id }, data: { pickupDeadline: past } });
      else if (a.status === 'PICKED_UP') await tx.surplusListing.update({ where: { id: a.listingId }, data: { safeUntil: past, collectionDeadline: past } });
      else throw badRequest(`Nothing to expire on a ${a.status.toLowerCase()} allocation`);
      await recordTransition(tx, { entity: ENTITY.ALLOCATION, entityId: a.id, from: a.status, to: a.status, reason: note, actorUserId: admin.id });
    }
    if (listingId) {
      const l = await tx.surplusListing.findUnique({ where: { id: listingId } });
      if (!l) throw notFound('Listing');
      await tx.surplusListing.update({ where: { id: listingId }, data: { collectionDeadline: past } });
    }
    if (requestId) {
      const r = await tx.nGORequest.findUnique({ where: { id: requestId } });
      if (!r) throw notFound('Request');
      await tx.nGORequest.update({ where: { id: requestId }, data: { requiredBy: past } });
    }
    if (taskId) {
      const t = await tx.rescueTask.findUnique({ where: { id: taskId } });
      if (!t) throw notFound('Task');
      if (t.status !== 'CLAIMED') throw badRequest('Only a claimed task can be simulated as a no-show');
      await tx.rescueTask.update({ where: { id: taskId }, data: { claimDeadline: past } });
    }
  });

  return { simulated: true, sweep: await runSweep() };
}
