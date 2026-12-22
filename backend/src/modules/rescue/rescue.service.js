// M7 Rescue: rescue tasks, rider claim, "I have arrived" handover codes, pickup and
// delivery with counts from both sides, self-collect, quality rejection, rider pay.
//
// Every state change runs under the allocation lock, so two riders pressing "Claim" at
// the same moment can never both get the task (claim race, CP4), and a pickup can never
// happen on an offer that was just cancelled.
//
// Handover (change list section 10, decided 2026-12-13):
//   1. The collector presses "I have arrived" at the restaurant. A pickup code is made,
//      valid PICKUP_CODE_MINUTES (5), and shown to the COLLECTOR. The collector shows it to
//      the restaurant, which enters it to confirm the handover, with how many servings it
//      handed over. The collector enters how many servings they took. (Either side may enter
//      the code; the second side only adds its count.)
//   2. At the NGO the collector presses "I have arrived" again. A delivery code is made,
//      valid DELIVERY_CODE_MINUTES (10), and shown to the NGO, who reads it to the collector.
//      The collector enters it with the servings handed over; the NGO enters how many it
//      received.
//   3. Fewer servings than expected, or two sides that disagree, need a reason. Less food
//      arriving than was picked up is flagged to the admin and the rider's NGO and shows on
//      the rider's record. A code that ran out is replaced by pressing "I have arrived" again;
//      the food's safe-until time ends every code.
// Tasks created before 2026-12-13 keep their old codes (made when the offer was accepted).
import { prisma } from '../../lib/prisma.js';
import { withAllocationLock } from '../../lib/lock.js';
import { recordTransition, ENTITY } from '../../lib/history.js';
import { notifyUsers, orgUserIds, listingDonorUserIds, adminUserIds } from '../../lib/notify.js';
import { getNumber } from '../../lib/config.js';
import { deriveOtp, otpMatches, newNonce, hashOtp } from '../../lib/otp.js';
import { ownsListing, ownsRequest, isCollector, isVerified } from '../../lib/access.js';
import { maskLocation } from '../../lib/privacy.js';
import { distanceBetween, prepareRoutes, roadPath } from '../../lib/geo.js';
import { fareForKm, tripFare } from '../../lib/fares.js';
import { HANDOVER_REASONS, CANCELLATION_REASONS, reasonText } from '../../lib/reasons.js';
import { isLateCancellation, recordCancellation, suspendAtNgo } from '../../lib/cancellations.js';
import { AppError, badRequest, conflict, forbidden, gone, locked, notFound } from '../../lib/errors.js';
import { sweepLocked } from '../allocations/sweep.service.js';
import { closeListingIfDone, urgency } from '../listings/listing.service.js';
import { fulfilIfComplete } from '../matching/request.service.js';
import { triggerMatching } from '../matching/matching.trigger.js';
import { riderContext, activeTaskCount, blockReason, fitsVehicle, capacityError, inReach, isOwnTask, distanceFromRider } from './eligibility.js';
import { planRoute } from './trip.service.js';

export const TASK_INCLUDE = {
  allocation: {
    include: {
      listing: {
        include: {
          category: true,
          organisation: { select: { id: true, name: true, type: true } },
          event: { select: { id: true, name: true, organisationId: true } },
        },
      },
      request: { include: { ngo: true } },
    },
  },
  volunteer: { include: { user: { select: { id: true, name: true, phone: true } } } },
  handovers: { orderBy: { recordedAt: 'asc' } },
};

const ACTIVE_TASK = ['OPEN', 'CLAIMED', 'PICKED_UP', 'LOCKED'];

/**
 * Where the food is collected: event leftovers and marquee / caterer accounts are a MARQUEE,
 * everything else a RESTAURANT, so screens and messages name the right kind of place.
 */
export const pickupKind = (listing) => (listing?.sourceType === 'EVENT' || listing?.organisation?.type === 'MARQUEE_CATERER' ? 'MARQUEE' : 'RESTAURANT');
const pickupWord = (listing) => (pickupKind(listing) === 'MARQUEE' ? 'marquee' : 'restaurant');
const LIVE_FRESH_MS = 30 * 60_000;
const minutesFromNow = (m) => new Date(Date.now() + m * 60_000);
const earliest = (...d) => new Date(Math.min(...d.filter(Boolean).map((x) => new Date(x).getTime())));
const point = (o) => ({ latitude: o.latitude, longitude: o.longitude });

export async function loadTask(tx, id) {
  const task = await tx.rescueTask.findUnique({ where: { id }, include: TASK_INCLUDE });
  if (!task) throw notFound('Task');
  return task;
}

function roleInTask(user, task) {
  const { listing, request } = task.allocation;
  if (user.role === 'ADMIN') return 'ADMIN';
  if (ownsListing(user, listing)) return 'DONOR';
  if (ownsRequest(user, request)) return 'NGO';
  if (user.role === 'VOLUNTEER' && task.volunteerId && task.volunteerId === user.volunteerProfile?.id) return 'COLLECTOR';
  return null;
}

// A task made before 2026-12-13 has its codes from when the offer was accepted (otpNonce).
// Once its collector presses "I have arrived", that stop uses a new code like every task.
const legacyCode = (task, type) => (type === 'PICKUP' ? !task.pickupNonce && !!task.pickupOtpHash : !task.deliveryNonce && !!task.deliveryOtpHash);
const codeLive = (expiresAt, now = new Date()) => !expiresAt || new Date(expiresAt) > now;

/** Where the collector is in the handover. */
function handoverStep(task) {
  if (task.status === 'DELIVERED') return 'DONE';
  if (task.status === 'CANCELLED') return 'CANCELLED';
  if (task.status === 'OPEN') return 'WAITING_FOR_RIDER';
  const pickedUp = task.handovers.some((h) => h.type === 'PICKUP');
  if (!pickedUp) return task.arrivedAtPickupAt ? 'AT_RESTAURANT' : 'GOING_TO_RESTAURANT';
  return task.arrivedAtDropoffAt ? 'AT_NGO' : 'GOING_TO_NGO';
}

// ---------------------------------------------------------------- views

/**
 * Task view with privacy rules (NFR8):
 *  - exact pickup/drop-off addresses and phone numbers only for involved parties,
 *    and only while the task is active
 *  - the pickup code is shown to the COLLECTOR after "I have arrived" (they show it to the
 *    restaurant); the delivery code to the NGO after the collector arrives there
 *  - the rider's live location only to the restaurant, the NGO and admins, during the task
 */
export async function taskView(user, task) {
  const role = roleInTask(user, task);
  const collector = isCollector(user, task, task.allocation.request);
  const active = ACTIVE_TASK.includes(task.status);
  const { listing, request } = task.allocation;
  const exact = role === 'ADMIN' || (active && role !== null && (role !== 'COLLECTOR' || task.status !== 'OPEN'));
  const now = new Date();

  const donorUser = exact ? await prisma.user.findUnique({ where: { id: listing.createdById }, select: { name: true, phone: true } }) : null;
  const ngoContact = exact ? await prisma.user.findFirst({ where: { organisationId: request.ngoId, active: true }, select: { name: true, phone: true } }) : null;

  const pickedUp = task.handovers.some((h) => h.type === 'PICKUP');
  const codes = {};
  if (active && !pickedUp) {
    if (legacyCode(task, 'PICKUP')) {
      // Old tasks: the restaurant reads its code to the collector, as before
      if (role === 'DONOR') codes.pickupCode = deriveOtp(task.otpNonce, 'PICKUP');
    } else if (collector && task.pickupNonce && codeLive(task.pickupCodeExpiresAt, now)) {
      codes.pickupCode = deriveOtp(task.pickupNonce, 'PICKUP');
      codes.pickupCodeExpiresAt = task.pickupCodeExpiresAt;
    }
  }
  // Backup pickup code: shown only to the restaurant / marquee, which reads it out to the collector
  if (active && !pickedUp && role === 'DONOR' && task.pickupBackupNonce && codeLive(task.pickupBackupExpiresAt, now)) {
    codes.backupPickupCode = deriveOtp(task.pickupBackupNonce, 'PICKUP_BACKUP');
    codes.backupPickupCodeExpiresAt = task.pickupBackupExpiresAt;
  }
  if (active && role === 'NGO') {
    if (legacyCode(task, 'DELIVERY')) codes.deliveryCode = deriveOtp(task.otpNonce, 'DELIVERY');
    else if (task.deliveryNonce && codeLive(task.deliveryCodeExpiresAt, now)) {
      codes.deliveryCode = deriveOtp(task.deliveryNonce, 'DELIVERY');
      codes.deliveryCodeExpiresAt = task.deliveryCodeExpiresAt;
    }
  }

  // Where each code stands, for every involved side (not the code itself): the restaurant
  // and the NGO can see that a code ran out and ask the rider to press "I have arrived" again
  const state = (hash, nonce, expires) => (!hash ? 'NONE' : nonce && expires && new Date(expires) <= now ? 'EXPIRED' : 'ACTIVE');
  const codeStatus = role
    ? {
        pickup: pickedUp ? 'USED' : state(task.pickupOtpHash, task.pickupNonce, task.pickupCodeExpiresAt),
        pickupExpiresAt: pickedUp ? null : task.pickupCodeExpiresAt,
        pickupBackup: pickedUp ? (task.pickupBackupOtpHash ? 'USED' : 'NONE') : state(task.pickupBackupOtpHash, task.pickupBackupNonce, task.pickupBackupExpiresAt),
        pickupBackupExpiresAt: pickedUp ? null : task.pickupBackupExpiresAt,
        // Tasks from before 2026-12-13: the restaurant holds the code and reads it to the collector
        legacyPickup: legacyCode(task, 'PICKUP'),
        delivery: task.status === 'DELIVERED' ? 'USED' : state(task.deliveryOtpHash, task.deliveryNonce, task.deliveryCodeExpiresAt),
        deliveryExpiresAt: task.status === 'DELIVERED' ? null : task.deliveryCodeExpiresAt,
      }
    : null;

  // The restaurant and the NGO see who is coming: the rider's face photo, so they can check
  // the person in front of them before handing over food (the rider holds the pickup code)
  let collectorFace = null;
  if (active && task.volunteerId && task.status !== 'OPEN' && ['DONOR', 'NGO', 'ADMIN'].includes(role)) {
    const face = await prisma.document.findFirst({ where: { volunteerId: task.volunteerId, kind: 'RIDER_FACE' }, orderBy: { createdAt: 'desc' }, select: { id: true } });
    collectorFace = face ? { documentId: face.id } : null;
  }

  const { pickupOtpHash, deliveryOtpHash, otpNonce, pickupNonce, deliveryNonce, pickupBackupNonce, pickupBackupOtpHash, ...safeTask } = task;
  const route = distanceBetween(point(listing), point(request.ngo));
  const v = task.volunteer;
  const showLive = active && task.status !== 'OPEN' && v && ['DONOR', 'NGO', 'ADMIN'].includes(role) && v.liveLocationAt && now - new Date(v.liveLocationAt) < LIVE_FRESH_MS;

  return {
    ...safeTask,
    ...urgency(listing.safeUntil),
    yourRole: role,
    pickupKind: pickupKind(listing),
    handoverStep: handoverStep(task),
    codes,
    codeStatus,
    collectorFace,
    distanceKm: route.km === null ? null : Math.round(route.km * 10) / 10,
    distanceSource: route.source, // ROAD (OpenStreetMap) or STRAIGHT (estimate)
    travelMinutes: route.minutes === null ? null : Math.round(route.minutes),
    fare: task.fareRs !== null && task.fareRs !== undefined ? { rs: task.fareRs, km: task.rideDistanceKm, paid: !!task.farePaidAt } : { estimateRs: fareForKm(route.km) },
    allocation: {
      ...task.allocation,
      listing: maskLocation(listing, exact),
      request: {
        id: request.id,
        requiredBy: request.requiredBy,
        ngo: maskLocation({ id: request.ngo.id, name: request.ngo.name, address: request.ngo.address, area: request.ngo.area, latitude: request.ngo.latitude, longitude: request.ngo.longitude }, exact),
      },
    },
    volunteer: v ? { id: v.id, name: v.user.name, phone: exact ? v.user.phone : null } : null,
    riderLocation: showLive ? { latitude: v.liveLatitude, longitude: v.liveLongitude, at: v.liveLocationAt } : null,
    contacts: exact ? { donor: donorUser, ngo: ngoContact } : null,
  };
}

/**
 * Open tasks of the rider's NGOs, most urgent first (item 27: tasks too big for the rider's
 * vehicle are shown too, marked `fitsYourVehicle: false`, but cannot be claimed). Hidden:
 * tasks of NGOs that blocked the rider and, unless `all`, pickups outside the work radius.
 */
export async function listAvailableTasks(user, { all = false } = {}) {
  assertRiderApproved(user);
  const ctx = await riderContext(prisma, user);
  const ngoIds = [...ctx.orgs.approved];
  if (ngoIds.length === 0) return [];
  const tasks = await prisma.rescueTask.findMany({
    where: { status: 'OPEN', collectorType: 'VOLUNTEER', allocation: { status: 'ACCEPTED', request: { ngoId: { in: ngoIds } } } },
    include: TASK_INCLUDE,
    // Most urgent food first (near-expiry tasks at the top)
    orderBy: { allocation: { listing: { safeUntil: 'asc' } } },
  });
  const visible = tasks.filter((t) => !blockReason(ctx, t) && (all || inReach(ctx, t)));
  return Promise.all(
    visible.map(async (t) => ({
      ...(await taskView(user, t)),
      fromYourOrganisation: isOwnTask(ctx, t),
      fitsYourVehicle: fitsVehicle(ctx, t.allocation.quantity),
      distanceFromYouKm: distanceFromRider(ctx, t),
    })),
  );
}

export async function listMyTasks(user, { status }) {
  const where = {};
  if (status) where.status = { in: status.split(',') };
  if (user.role === 'VOLUNTEER') where.volunteerId = user.volunteerProfile?.id ?? -1;
  else if (user.role === 'NGO') where.allocation = { request: { ngoId: user.organisationId } };
  else if (user.role === 'DONOR') {
    where.allocation = {
      listing: { organisationId: user.organisationId ?? -1 },
    };
  }
  const tasks = await prisma.rescueTask.findMany({ where, include: TASK_INCLUDE, orderBy: { updatedAt: 'desc' }, take: 200 });
  return Promise.all(tasks.map((t) => taskView(user, t)));
}

export async function getTask(user, id) {
  const task = await loadTask(prisma, id);
  const role = roleInTask(user, task);
  const openForVolunteers = user.role === 'VOLUNTEER' && task.status === 'OPEN' && task.collectorType === 'VOLUNTEER';
  if (!role && !openForVolunteers) throw forbidden('You are not involved in this task');
  return taskView(user, task);
}

// ---------------------------------------------------------------- map lines

/**
 * The road path for a task's map: pickup to NGO, and (while the rider is on the way, with a
 * fresh live position) the rider to the next stop with km and minutes ("arriving in X min").
 * Only for the people who may see the exact addresses (same rule as the task view).
 */
export async function taskRoute(user, id) {
  const task = await loadTask(prisma, id);
  const role = roleInTask(user, task);
  if (!role) throw forbidden('You are not involved in this task');
  const exact = role === 'ADMIN' || (ACTIVE_TASK.includes(task.status) && (role !== 'COLLECTOR' || task.status !== 'OPEN'));
  if (!exact) return { available: false, stops: null, approach: null };

  const { listing, request } = task.allocation;
  const speed = await getNumber('AVERAGE_SPEED_KMH');
  const withMinutes = (p) => (p && p.minutes === null ? { ...p, minutes: Math.max(1, Math.round((p.km / speed) * 60)) } : p);
  const stops = withMinutes(await roadPath([point(listing), point(request.ngo)]));

  let approach = null;
  const v = task.volunteer;
  const fresh = v?.liveLocationAt && Date.now() - new Date(v.liveLocationAt) < LIVE_FRESH_MS;
  if (['CLAIMED', 'PICKED_UP'].includes(task.status) && fresh && v.liveLatitude != null) {
    const pickedUp = task.status === 'PICKED_UP' || task.handovers.some((h) => h.type === 'PICKUP');
    const rider = { latitude: v.liveLatitude, longitude: v.liveLongitude };
    const leg = withMinutes(await roadPath([rider, pickedUp ? point(request.ngo) : point(listing)]));
    if (leg) approach = { ...leg, to: pickedUp ? 'DROPOFF' : 'PICKUP', rider: { ...rider, at: v.liveLocationAt } };
  }
  return { available: true, stops, approach };
}

// ---------------------------------------------------------------- claim

/** Approved rider? (admin check passed AND an NGO approved them; not blocked by an admin) */
export function assertRiderApproved(user) {
  if (isVerified(user)) return;
  const p = user.volunteerProfile;
  if (p?.approvalStatus === 'REJECTED') throw forbidden('Your rider account has been blocked by an administrator. Contact an administrator.');
  if (p?.adminCheckStatus !== 'VERIFIED') throw forbidden('Your rider account is waiting for the admin check of your CNIC, name, driving licence and vehicle papers.');
  throw forbidden('Your rider account is waiting for approval: apply to up to 3 NGOs and wait until one approves you.');
}

/** Can this rider claim at all? (approved, code of conduct accepted, on duty, under the no-show limit) */
export async function assertCanClaim(user) {
  assertRiderApproved(user);
  const profile = user.volunteerProfile;
  if (!profile.conductAcceptedAt) throw forbidden('Accept the Food Rider code of conduct in your profile before claiming tasks.');
  if (!profile.onDuty) throw forbidden('Switch on duty before claiming tasks.');
  const limit = await getNumber('VOLUNTEER_NO_SHOW_LIMIT');
  if (profile.noShowCount >= limit) throw forbidden('You have too many no-shows to claim new tasks. Contact an administrator.');
}

/**
 * Claim one task. Caller MUST hold the allocation lock. `extraMinutes` gives later stops of
 * a pooled trip more time (travel time to reach them). `ctx` (from eligibility.js) applies
 * the rider rules; a trip checks capacity for the whole trip.
 */
export async function claimTaskLocked(tx, user, id, { extraMinutes = 0, tripNote = '', ctx, checkCapacity = true, now = new Date() } = {}) {
  const task = await loadTask(tx, id);
  if (task.collectorType !== 'VOLUNTEER') throw conflict('The NGO is collecting this food itself');
  if (task.status !== 'OPEN') throw conflict(task.volunteerId === user.volunteerProfile.id ? 'You already claimed this task' : 'Another rider has already claimed this task');
  if (task.allocation.status !== 'ACCEPTED') throw gone('This task is no longer available');
  const blocked = blockReason(ctx, task);
  if (blocked) throw blocked;
  if (checkCapacity && !fitsVehicle(ctx, task.allocation.quantity)) throw capacityError(ctx, task.allocation.quantity);

  const claimMinutes = await getNumber('CLAIM_WINDOW_MINUTES', tx);
  const claimDeadline = earliest(minutesFromNow(claimMinutes + extraMinutes), task.allocation.pickupDeadline);
  await tx.rescueTask.update({ where: { id }, data: { status: 'CLAIMED', volunteerId: user.volunteerProfile.id, claimDeadline, claimedAt: now } });
  await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: 'OPEN', to: 'CLAIMED', reason: `Claimed by rider ${user.name}${tripNote}`, actorUserId: user.id });

  const { listing, request } = task.allocation;
  await notifyUsers(tx, [...(await listingDonorUserIds(tx, listing)), ...(await orgUserIds(tx, request.ngoId))], {
    type: 'TASK_CLAIMED',
    message: `Rider ${user.name} will collect ${task.allocation.quantity} servings (task #${id}${tripNote}).`,
    link: `/tasks/${id}`,
  });
}

export async function claimTask(user, id) {
  await assertCanClaim(user);
  await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const max = await getNumber('RIDER_MAX_ACTIVE_TASKS', tx);
    if ((await activeTaskCount(tx, user.volunteerProfile.id)) >= max) {
      throw conflict(`You already have ${max} active task${max === 1 ? '' : 's'}. Deliver or give back one before claiming another.`, { code: 'TOO_MANY_ACTIVE_TASKS' });
    }
    await claimTaskLocked(tx, user, id, { ctx: await riderContext(tx, user) });
  });
  // Build the response AFTER the lock is released (taskView runs extra queries)
  return taskView(user, await loadTask(prisma, id));
}

/** Forget a rider's live position once they hold no active task (it was only shown during tasks). */
async function forgetLocationIfIdle(tx, volunteerId) {
  if (!volunteerId) return;
  const busy = await tx.rescueTask.count({ where: { volunteerId, status: { in: ['CLAIMED', 'PICKED_UP', 'LOCKED'] } } });
  if (!busy) await tx.volunteerProfile.update({ where: { id: volunteerId }, data: { liveLatitude: null, liveLongitude: null, liveLocationAt: null } });
}

/** Fields that go back to "nobody has claimed this" when a task is given back. */
const UNCLAIMED = { status: 'OPEN', volunteerId: null, claimDeadline: null, claimedAt: null, arrivedAtPickupAt: null, pickupCodeExpiresAt: null, tripKey: null, tripKm: null };

/**
 * The rider gives a claimed task back, with a reason (item 37). Within
 * RIDER_FREE_CANCEL_MINUTES of claiming and before arriving it is free; otherwise it is a
 * late cancellation: warnings, then a block by the task's NGO (lib/cancellations.js).
 */
export async function unclaimTask(user, id, { reasonCode, note } = {}) {
  let reason;
  try {
    reason = reasonText(CANCELLATION_REASONS, reasonCode ?? 'OTHER', note);
  } catch {
    throw badRequest('Choose why you are giving this task back (reasonCode), or write a short note');
  }
  let outcome;
  await withAllocationLock(async (tx) => {
    const task = await loadTask(tx, id);
    if (task.volunteerId !== user.volunteerProfile?.id) throw forbidden('This is not your task');
    if (task.status !== 'CLAIMED') throw conflict(`Cannot give back a task that is ${task.status.toLowerCase()}`);
    let claimedAt = task.claimedAt;
    if (!claimedAt) {
      const h = await tx.statusHistory.findFirst({ where: { entity: ENTITY.TASK, entityId: id, toStatus: 'CLAIMED' }, orderBy: { time: 'desc' }, select: { time: true } });
      claimedAt = h?.time ?? null;
    }
    const late = await isLateCancellation(tx, task, claimedAt);
    // New-style tasks lose their pickup code with the claim; old tasks keep theirs
    const codeReset = task.pickupNonce ? { pickupNonce: null, pickupOtpHash: null } : {};
    await tx.rescueTask.update({ where: { id }, data: { ...UNCLAIMED, ...codeReset } });
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: 'CLAIMED', to: 'OPEN', reason: `Rider gave the task back${late ? ' (late)' : ''}: ${reason}`, actorUserId: user.id });
    const { request } = task.allocation;
    outcome = await recordCancellation(
      tx,
      { volunteerId: user.volunteerProfile.id, riderUserId: user.id, taskId: id, ngoId: request.ngoId, ngoName: request.ngo.name, reason, late },
      suspendAtNgo,
    );
    await notifyUsers(tx, await orgUserIds(tx, request.ngoId), { type: 'TASK_RELEASED', message: `The rider gave back task #${id} (${reason}); it is open again.`, link: `/tasks/${id}` });
    await forgetLocationIfIdle(tx, user.volunteerProfile.id);
  });
  return { ...(await taskView(user, await loadTask(prisma, id))), cancellation: outcome };
}

// ---------------------------------------------------------------- blocked riders

/**
 * A rider blocked by an administrator must not carry on with food they had not collected
 * yet: no arrival, no pickup. (Food already in their hands may still be delivered, so it
 * reaches the NGO.)
 */
function assertNotBlocked(user) {
  if (user.role === 'VOLUNTEER' && user.volunteerProfile?.approvalStatus === 'REJECTED') {
    throw forbidden('Your rider account has been blocked by an administrator, so you cannot collect food. Contact an administrator.');
  }
}

/**
 * When an administrator blocks a rider, the tasks they claimed but did not collect go back
 * to OPEN for another rider. Call inside the allocation lock.
 */
export async function releaseBlockedRiderTasks(tx, volunteerId, actorUserId) {
  const tasks = await tx.rescueTask.findMany({ where: { volunteerId, status: 'CLAIMED' }, include: { allocation: { include: { request: true } } } });
  for (const t of tasks) {
    const codeReset = t.pickupNonce ? { pickupNonce: null, pickupOtpHash: null } : {};
    await tx.rescueTask.update({ where: { id: t.id }, data: { ...UNCLAIMED, ...codeReset } });
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: t.id, from: 'CLAIMED', to: 'OPEN', reason: 'Rider blocked by an administrator; task released', actorUserId });
    await notifyUsers(tx, await orgUserIds(tx, t.allocation.request.ngoId), { type: 'TASK_RELEASED', message: `The rider of task #${t.id} was blocked by an administrator. The task is open for another rider.`, link: `/tasks/${t.id}` });
  }
  return tasks.length;
}

// ---------------------------------------------------------------- "I have arrived"

/**
 * The stops that share one arrival at the NGO: this task alone, or for a pooled trip
 * every stop of the trip still being delivered. All of them must be collected first.
 */
async function tripStopsAtNgo(tx, task) {
  if (!task.tripKey) return [task];
  const stops = await tx.rescueTask.findMany({
    where: { tripKey: task.tripKey, volunteerId: task.volunteerId, status: { in: ['CLAIMED', 'PICKED_UP'] } },
    select: { id: true },
    orderBy: { id: 'asc' },
  });
  const group = [];
  for (const { id } of stops) group.push(await loadTask(tx, id));
  const waiting = group.filter((g) => g.status === 'CLAIMED');
  if (waiting.length) {
    const names = waiting.map((g) => g.allocation.listing.organisation?.name ?? `task #${g.id}`).join(', ');
    throw conflict(`Collect every stop of the trip before arriving at the NGO (still to collect: ${names})`);
  }
  // A stop whose food is no longer safe cannot be handed over; it is left out
  const now = new Date();
  return group.filter((g) => g.allocation.status === 'PICKED_UP' && g.allocation.listing.safeUntil > now);
}

/**
 * The collector arrived at the restaurant (stop PICKUP) or at the NGO (stop DROPOFF).
 * Makes a fresh code each time, so a code that ran out is replaced by pressing again.
 */
export async function arrive(user, id, { stop }) {
  if (stop === 'PICKUP') assertNotBlocked(user);
  await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const task = await loadTask(tx, id);
    const { allocation } = task;
    const { listing, request } = allocation;
    if (!isCollector(user, task, request)) throw forbidden('Only the collector of this task can say they have arrived');
    const now = new Date();
    if (listing.safeUntil <= now) throw gone('The food is past its safe-until time, so it can no longer be handed over');
    if (task.status === 'LOCKED') throw locked('Too many wrong codes. This task is locked; an administrator must unlock it.');
    const pickedUp = task.handovers.some((h) => h.type === 'PICKUP');

    if (stop === 'PICKUP') {
      if (pickedUp) throw conflict('The food has already been picked up. Press "I have arrived" at the NGO instead.');
      if (task.status !== 'CLAIMED' || allocation.status !== 'ACCEPTED') throw conflict(`Task is ${task.status.toLowerCase()}`);
      const minutes = await getNumber('PICKUP_CODE_MINUTES', tx);
      const nonce = newNonce();
      const expires = earliest(minutesFromNow(minutes), listing.safeUntil);
      await tx.rescueTask.update({
        where: { id },
        data: { pickupNonce: nonce, pickupOtpHash: hashOtp(deriveOtp(nonce, 'PICKUP')), pickupCodeExpiresAt: expires, arrivedAtPickupAt: task.arrivedAtPickupAt ?? now, failedAttempts: 0 },
      });
      await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: task.status, to: task.status, reason: `Collector arrived at ${listing.organisation?.name ?? `the ${pickupWord(listing)}`}; pickup code made (valid ${minutes} min)`, actorUserId: user.id });
      await notifyUsers(tx, await listingDonorUserIds(tx, listing), {
        type: 'COLLECTOR_ARRIVED',
        message: `${task.volunteer?.user.name ?? 'The collector'} has arrived for task #${id} (${allocation.quantity} servings). Ask for the pickup code on their screen and enter it before handing over the food.`,
        link: `/tasks/${id}`,
      });
    } else {
      if (!pickedUp || allocation.status !== 'PICKED_UP' || task.status !== 'PICKED_UP') throw conflict('Pick up the food first, then press "I have arrived" at the NGO');
      // A pooled trip arrives at the NGO once: every collected stop of the trip gets the
      // SAME delivery code (testing issue 7, 21 Dec 2026). The NGO still counts each
      // restaurant's food separately, so shortfalls stay tied to the right stop.
      const group = await tripStopsAtNgo(tx, task);
      const minutes = await getNumber('DELIVERY_CODE_MINUTES', tx);
      const nonce = newNonce();
      const expires = earliest(minutesFromNow(minutes), ...group.map((g) => g.allocation.listing.safeUntil));
      for (const g of group) {
        await tx.rescueTask.update({
          where: { id: g.id },
          data: { deliveryNonce: nonce, deliveryOtpHash: hashOtp(deriveOtp(nonce, 'DELIVERY')), deliveryCodeExpiresAt: expires, arrivedAtDropoffAt: g.arrivedAtDropoffAt ?? now, failedAttempts: 0 },
        });
        await recordTransition(tx, { entity: ENTITY.TASK, entityId: g.id, from: g.status, to: g.status, reason: `Collector arrived at ${request.ngo.name}; delivery code made (valid ${minutes} min)${group.length > 1 ? `, shared by the ${group.length} stops of the trip` : ''}`, actorUserId: user.id });
      }
      const ids = group.map((g) => `#${g.id}`).join(', ');
      await notifyUsers(tx, await orgUserIds(tx, request.ngoId), {
        type: 'COLLECTOR_ARRIVED',
        message: group.length > 1
          ? `A pooled trip has arrived (tasks ${ids}). One delivery code covers all of them: open any of these tasks to see it (valid ${minutes} minutes) and read it to the collector.`
          : `The food for task #${id} has arrived. Open the task to see the delivery code (valid ${minutes} minutes) and read it to the collector.`,
        link: `/tasks/${id}`,
      });
    }
  });
  return taskView(user, await loadTask(prisma, id));
}

// ---------------------------------------------------------------- OTP handovers

/**
 * Shared OTP check. Wrong codes must be COUNTED even though the request fails, so
 * instead of throwing inside the transaction (which would roll the count back) this
 * returns an error object; the caller throws it after the transaction commits.
 */
async function checkOtp(tx, task, code, type, user, hashToCheck) {
  if (task.status === 'LOCKED') return locked('Too many wrong codes. This task is locked; an administrator must unlock it.');
  if (task.otpExpiresAt <= new Date()) return gone('The code has expired because the food is past its safe-until time');
  const hash = hashToCheck ?? (type === 'PICKUP' ? task.pickupOtpHash : task.deliveryOtpHash);
  if (otpMatches(code, hash)) return null;

  const max = await getNumber('OTP_MAX_ATTEMPTS', tx);
  const attempts = task.failedAttempts + 1;
  if (attempts >= max) {
    await tx.rescueTask.update({ where: { id: task.id }, data: { failedAttempts: attempts, status: 'LOCKED' } });
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: task.id, from: task.status, to: 'LOCKED', reason: `${attempts} wrong ${type.toLowerCase()} codes`, actorUserId: user.id });
    await notifyUsers(tx, await adminUserIds(tx), { type: 'TASK_LOCKED', message: `Task #${task.id} was locked after ${attempts} wrong codes.`, link: `/admin/tasks/${task.id}` });
    return locked('Too many wrong codes. The task is now locked; an administrator must unlock it.');
  }
  await tx.rescueTask.update({ where: { id: task.id }, data: { failedAttempts: attempts } });
  return new AppError(400, 'WRONG_CODE', `Wrong code. ${max - attempts} attempt(s) left.`, { attemptsLeft: max - attempts });
}

/** The code exists and has not run out (new-style tasks), else the error to throw. */
function codeProblem(task, type) {
  const hash = type === 'PICKUP' ? task.pickupOtpHash : task.deliveryOtpHash;
  const expires = type === 'PICKUP' ? task.pickupCodeExpiresAt : task.deliveryCodeExpiresAt;
  const where = type === 'PICKUP' ? `the ${pickupWord(task.allocation?.listing)}` : 'the NGO';
  if (!hash) return conflict(`The collector must press "I have arrived" at ${where} first. That makes the ${type.toLowerCase()} code.`, { code: 'NOT_ARRIVED' });
  if (expires && new Date(expires) <= new Date()) {
    return gone(`This ${type.toLowerCase()} code has run out. The collector presses "I have arrived" again for a new one.`);
  }
  return null;
}

/** Reason text for a count (code from HANDOVER_REASONS and / or a note), required when `needed`. */
function countReason(needed, reasonCode, note, why) {
  if (!reasonCode && !note) {
    if (needed) throw badRequest(`Give a reason: ${why} (reasonCode from the list, or a note)`, { code: 'REASON_REQUIRED' });
    return null;
  }
  try {
    return reasonText(HANDOVER_REASONS, reasonCode ?? 'OTHER', note);
  } catch (err) {
    throw badRequest(err.message);
  }
}

/** Tell the admin and the rider's NGO that less food arrived than was picked up (item 61). */
async function flagShortfall(tx, task, handover, pickedUp, delivered) {
  if (delivered >= pickedUp || handover.flaggedAt) return;
  await tx.handoverRecord.update({ where: { id: handover.id }, data: { flaggedAt: new Date() } });
  const reasons = [handover.giverReason && `collector: ${handover.giverReason}`, handover.receiverReason && `NGO: ${handover.receiverReason}`].filter(Boolean).join('; ');
  const who = task.volunteer ? `rider ${task.volunteer.user.name}` : 'the NGO team';
  await notifyUsers(tx, [...(await adminUserIds(tx)), ...(await orgUserIds(tx, task.allocation.request.ngoId))], {
    type: 'DELIVERY_SHORTFALL',
    message: `Task #${task.id}: ${pickedUp} servings were picked up but ${delivered} arrived (${pickedUp - delivered} missing, ${who}). ${reasons ? `Reasons: ${reasons}.` : 'No reason given.'}`,
    link: `/tasks/${task.id}`,
  });
}

// ---------------------------------------------------------------- pooled trip route

/** The trip's stops that still count (not cancelled) and its route length (road when cached). */
async function tripRoute(db, tripKey) {
  const stops = await db.rescueTask.findMany({ where: { tripKey, status: { not: 'CANCELLED' } }, include: TASK_INCLUDE, orderBy: { id: 'asc' } });
  if (!stops.length) return { stops, km: null };
  return { stops, km: planRoute(stops, 25).totalKm };
}

/** Before the lock: fetch the road distances between a trip's pickups and to its NGO. */
async function warmTripRoutes(tripKey) {
  if (!tripKey) return;
  const stops = await prisma.rescueTask.findMany({ where: { tripKey, status: { not: 'CANCELLED' } }, include: TASK_INCLUDE });
  const pairs = [];
  for (const a of stops) {
    pairs.push([point(a.allocation.listing), point(a.allocation.request.ngo)]);
    for (const b of stops) if (a.id !== b.id) pairs.push([point(a.allocation.listing), point(b.allocation.listing)]);
  }
  await prepareRoutes(pairs);
}

/**
 * Backup pickup code (2026-12-21): the collector is at the counter but cannot show the pickup
 * code (dead phone, no internet). The restaurant / marquee makes a backup code, valid
 * PICKUP_CODE_MINUTES, sees it on its own screen and reads it out; only the collector may enter
 * it. Pressing again replaces the old backup code.
 */
export async function makeBackupPickupCode(user, id) {
  await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const task = await loadTask(tx, id);
    const { allocation } = task;
    const { listing } = allocation;
    if (!ownsListing(user, listing)) throw forbidden(`Only the ${pickupWord(listing)} giving this food can make a backup code`);
    const now = new Date();
    if (listing.safeUntil <= now) throw gone('The food is past its safe-until time, so it can no longer be handed over');
    if (task.status === 'LOCKED') throw locked('Too many wrong codes. This task is locked; an administrator must unlock it.');
    if (task.handovers.some((h) => h.type === 'PICKUP')) throw conflict('The food has already been picked up');
    if (task.status !== 'CLAIMED' || allocation.status !== 'ACCEPTED') throw conflict('A backup code can only be made once a collector has taken this task and before the pickup');
    if (legacyCode(task, 'PICKUP')) throw conflict('This older task already has your pickup code on the task page: read that one out');
    const minutes = await getNumber('PICKUP_CODE_MINUTES', tx);
    const nonce = newNonce();
    const expires = earliest(minutesFromNow(minutes), listing.safeUntil);
    await tx.rescueTask.update({
      where: { id },
      data: { pickupBackupNonce: nonce, pickupBackupOtpHash: hashOtp(deriveOtp(nonce, 'PICKUP_BACKUP')), pickupBackupExpiresAt: expires, arrivedAtPickupAt: task.arrivedAtPickupAt ?? now },
    });
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: task.status, to: task.status, reason: `The ${pickupWord(listing)} made a backup pickup code because the collector could not show theirs (valid ${minutes} min)`, actorUserId: user.id });
    const collectorIds = task.collectorType === 'NGO' ? await orgUserIds(tx, allocation.request.ngoId) : [task.volunteer?.user.id];
    await notifyUsers(tx, collectorIds.filter(Boolean), {
      type: 'BACKUP_PICKUP_CODE',
      message: `${listing.organisation?.name ?? `The ${pickupWord(listing)}`} has a backup pickup code for task #${id}. Ask them to read it out, then enter it in the task (valid ${minutes} minutes).`,
      link: `/tasks/${id}`,
    });
  });
  return taskView(user, await loadTask(prisma, id));
}

/**
 * Confirm the pickup. The restaurant (with the code the collector shows) or the collector
 * (with the code) records the handover; whoever comes second adds only its own count.
 * `quantity`: restaurant = servings handed over, collector = servings taken.
 */
export async function confirmPickup(user, id, { code, quantity, reasonCode, note }) {
  const out = await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const task = await loadTask(tx, id);
    const { allocation } = task;
    const asDonor = ownsListing(user, allocation.listing);
    const asCollector = isCollector(user, task, allocation.request);
    if (!asDonor && !asCollector) throw forbidden(`Only the ${pickupWord(allocation.listing)} or the collector of this task can confirm the pickup`);
    if (asCollector) assertNotBlocked(user);
    const side = asDonor && !asCollector ? 'giver' : 'receiver';
    if (quantity > allocation.quantity) throw badRequest(`You can pick up at most ${allocation.quantity} servings`);
    // Nothing handed over is not a pickup: the rider gives the task back, or a problem is reported
    if (quantity === 0 && !task.handovers.some((h) => h.type === 'PICKUP')) {
      throw badRequest('Nothing was handed over, so this is not a pickup. Give the task back (with a reason) or report a problem instead.', { code: 'NOTHING_PICKED_UP' });
    }

    // Second side: the food has changed hands already, so only its count is added
    const existing = task.handovers.find((h) => h.type === 'PICKUP');
    if (existing) {
      if (existing[`${side}Quantity`] !== null) return { alreadyRecorded: true };
      const other = existing[side === 'giver' ? 'receiverQuantity' : 'giverQuantity'];
      const reason = countReason(quantity !== other || quantity < allocation.quantity, reasonCode, note, quantity !== other ? `the other side counted ${other}` : `fewer than the ${allocation.quantity} servings offered`);
      const agreed = side === 'receiver' ? quantity : (existing.receiverQuantity ?? quantity);
      await tx.handoverRecord.update({ where: { id: existing.id }, data: { [`${side}Quantity`]: quantity, [`${side}Reason`]: reason, quantity: agreed } });
      if (allocation.status === 'PICKED_UP') await tx.allocation.update({ where: { id: allocation.id }, data: { lostQuantity: allocation.quantity - agreed } });
      return { counted: true };
    }

    if (task.status === 'CANCELLED' || allocation.status !== 'ACCEPTED') throw gone('This task was cancelled or expired');
    if (task.status !== 'CLAIMED' && task.status !== 'LOCKED') throw conflict(`Task is ${task.status.toLowerCase()}`);
    // The person who SEES a code never enters it. Normal way: the collector shows the pickup
    // code and the restaurant / marquee enters it. Backup way: the restaurant reads out its
    // backup code and the collector enters it. Old tasks keep their old rule.
    const legacy = legacyCode(task, 'PICKUP');
    const byBackup = !legacy && side === 'receiver';
    if (byBackup) {
      const place = pickupWord(allocation.listing);
      if (!task.pickupBackupOtpHash) {
        throw conflict(`The ${place} enters the pickup code shown on your screen. If your screen is not working, ask the ${place} to make a backup code and read it out to you.`, { code: 'GIVER_ENTERS_CODE' });
      }
      if (task.pickupBackupExpiresAt && new Date(task.pickupBackupExpiresAt) <= new Date()) {
        throw gone(`This backup code has run out. Ask the ${place} to make a new one.`);
      }
    } else if (!legacy) {
      const notReady = codeProblem(task, 'PICKUP');
      if (notReady) throw notReady;
    }
    if (!code) throw badRequest('Enter the 6-digit pickup code');
    const error = await checkOtp(tx, task, code, 'PICKUP', user, byBackup ? task.pickupBackupOtpHash : undefined);
    if (error) return { error };
    const reason = countReason(quantity < allocation.quantity, reasonCode, note, `fewer than the ${allocation.quantity} servings offered`);

    await tx.handoverRecord.create({ data: { taskId: id, type: 'PICKUP', quantity, recordedById: user.id, [`${side}Quantity`]: quantity, [`${side}Reason`]: reason } });
    await tx.rescueTask.update({ where: { id }, data: { status: 'PICKED_UP', failedAttempts: 0 } });
    await tx.allocation.update({ where: { id: allocation.id }, data: { status: 'PICKED_UP', lostQuantity: allocation.quantity - quantity } });
    const partial = quantity < allocation.quantity ? ` (partial: ${quantity} of ${allocation.quantity})` : '';
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: task.status, to: 'PICKED_UP', reason: `Pickup verified by ${byBackup ? 'backup code (read out by the ' + pickupWord(allocation.listing) + ')' : 'code'}${partial}`, actorUserId: user.id });
    await recordTransition(tx, { entity: ENTITY.ALLOCATION, entityId: allocation.id, from: 'ACCEPTED', to: 'PICKED_UP', reason: `Picked up ${quantity} servings${partial}${reason ? `: ${reason}` : ''}`, actorUserId: user.id });
    await notifyUsers(tx, [...(await listingDonorUserIds(tx, allocation.listing)), ...(await orgUserIds(tx, allocation.request.ngoId)), task.volunteer?.user.id], {
      type: 'PICKED_UP',
      message: `${quantity} servings picked up for task #${id}${partial}. On the way to ${allocation.request.ngo.name}. ${side === 'giver' ? 'Collector' : pickupKind(allocation.listing) === 'MARQUEE' ? 'Marquee' : 'Restaurant'}: confirm your count in the task screen.`,
      link: `/tasks/${id}`,
    });
    return {};
  });
  if (out.error) throw out.error;
  return { task: await taskView(user, await loadTask(prisma, id)), alreadyRecorded: !!out.alreadyRecorded };
}

/**
 * Confirm the delivery. The collector enters the code the NGO reads out, with the servings
 * handed over; the NGO then confirms how many it received. Only verified deliveries count as
 * Rescued; the rider's fare is recorded here.
 */
export async function confirmDelivery(user, id, { code, quantity, reasonCode, note }) {
  // Road distance for the fare, fetched before taking the lock (never inside it)
  const before = await loadTask(prisma, id);
  await prepareRoutes([[point(before.allocation.listing), point(before.allocation.request.ngo)]]);
  await warmTripRoutes(before.tripKey);

  const out = await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const task = await loadTask(tx, id);
    const { allocation } = task;
    const asCollector = isCollector(user, task, allocation.request);
    const asNgo = ownsRequest(user, allocation.request);
    if (!asCollector && !asNgo) throw forbidden('Only the collector or the receiving NGO can confirm the delivery');
    const selfCollect = task.collectorType === 'NGO';
    const pickedUp = allocation.quantity - allocation.lostQuantity;

    const existing = task.handovers.find((h) => h.type === 'DELIVERY');
    if (existing) {
      // The NGO adds how many servings it received (the collector already gave the code)
      if (!asNgo || selfCollect || existing.receiverQuantity !== null) return { alreadyRecorded: true };
      if (quantity > existing.giverQuantity) throw badRequest(`The collector handed over ${existing.giverQuantity} servings; you cannot have received more`);
      const reason = countReason(quantity !== existing.giverQuantity, reasonCode, note, `the collector counted ${existing.giverQuantity}`);
      const updated = await tx.handoverRecord.update({ where: { id: existing.id }, data: { receiverQuantity: quantity, receiverReason: reason, quantity } });
      await tx.allocation.update({ where: { id: allocation.id }, data: { lostQuantity: allocation.quantity - quantity } });
      await flagShortfall(tx, task, updated, pickedUp, quantity);
      return { counted: true };
    }

    if (asNgo && !asCollector) {
      throw conflict('The collector enters the delivery code you read to them. After that, confirm here how many servings you received.');
    }
    if (allocation.status !== 'PICKED_UP') throw conflict(allocation.status === 'FAILED' ? 'This delivery already failed' : 'Food has not been picked up yet');
    if (task.status !== 'PICKED_UP' && task.status !== 'LOCKED') throw conflict(`Task is ${task.status.toLowerCase()}`);
    const notReady = legacyCode(task, 'DELIVERY') ? null : codeProblem(task, 'DELIVERY');
    if (notReady) throw notReady;
    if (!code) throw badRequest('Enter the 6-digit delivery code the NGO reads to you');
    const error = await checkOtp(tx, task, code, 'DELIVERY', user);
    if (error) return { error };
    await recordDeliveryLocked(tx, user, task, { quantity, reasonCode, note });
    return {};
  });
  if (out.error) throw out.error;
  return { task: await taskView(user, await loadTask(prisma, id)), alreadyRecorded: !!out.alreadyRecorded };
}

/**
 * Record a verified delivery of one task (the code is already checked): the handover,
 * the rider's fare, the status changes and the notices. Used by a single delivery and by
 * each stop of a pooled trip delivered with one code.
 */
async function recordDeliveryLocked(tx, user, task, { quantity, reasonCode, note }) {
  const { id, allocation } = task;
  const selfCollect = task.collectorType === 'NGO';
  const pickedUp = allocation.quantity - allocation.lostQuantity;
  if (quantity > pickedUp) throw badRequest(`Only ${pickedUp} servings were picked up`);
  const reason = countReason(quantity < pickedUp, reasonCode, note, `${pickedUp} servings were picked up`);

  const handover = await tx.handoverRecord.create({
    data: { taskId: id, type: 'DELIVERY', quantity, recordedById: user.id, giverQuantity: quantity, giverReason: reason, ...(selfCollect ? { receiverQuantity: quantity } : {}) },
  });
  // Rider pay: per completed ride, by road distance (straight line if not known yet).
  // A pooled trip is ONE ride (2026-12-22): the whole route is measured again now, at
  // delivery, with the road distances fetched before the lock; its fare is the route's
  // distance fare plus a bonus per extra pickup, shared by the stops that were not cancelled.
  let fare = {};
  // No food delivered, no ride to pay (the NGO pays for completed deliveries only)
  if (task.collectorType === 'VOLUNTEER' && quantity > 0) {
    if (task.tripKey) {
      const { stops, km } = await tripRoute(tx, task.tripKey);
      const routeKm = km ?? task.tripKm;
      const share = routeKm == null ? null : tripFare(routeKm, stops.map((t) => t.id), task.id, await getNumber('TRIP_EXTRA_PICKUP_RS', tx));
      if (share) {
        fare = { rideDistanceKm: Math.round(routeKm * 10) / 10, fareRs: share.shareRs };
        await tx.rescueTask.updateMany({ where: { tripKey: task.tripKey }, data: { tripKm: routeKm } });
      }
    } else {
      const route = distanceBetween(point(allocation.listing), point(allocation.request.ngo));
      if (route.km !== null) fare = { rideDistanceKm: Math.round(route.km * 10) / 10, fareRs: fareForKm(route.km) };
    }
  }
  await tx.rescueTask.update({ where: { id }, data: { status: 'DELIVERED', failedAttempts: 0, ...fare } });
  await tx.allocation.update({ where: { id: allocation.id }, data: { status: 'DELIVERED', lostQuantity: allocation.quantity - quantity } });
  const partial = quantity < pickedUp ? ` (${pickedUp - quantity} servings lost on the way)` : '';
  await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: 'PICKED_UP', to: 'DELIVERED', reason: `Delivery verified by code${partial}`, actorUserId: user.id });
  await recordTransition(tx, { entity: ENTITY.ALLOCATION, entityId: allocation.id, from: 'PICKED_UP', to: 'DELIVERED', reason: `Delivered ${quantity} servings${partial}${reason ? `: ${reason}` : ''}`, actorUserId: user.id });
  await flagShortfall(tx, task, handover, pickedUp, quantity);

  await fulfilIfComplete(tx, allocation.requestId, user.id);
  await closeListingIfDone(tx, allocation.listingId, user.id);
  await forgetLocationIfIdle(tx, task.volunteerId);
  await notifyUsers(tx, [...(await listingDonorUserIds(tx, allocation.listing)), ...(await orgUserIds(tx, allocation.request.ngoId))], {
    type: 'DELIVERED',
    message: `${quantity} servings delivered to ${allocation.request.ngo.name} (task #${id}). Thank you!${selfCollect ? '' : ' NGO: confirm how many servings you received.'}${fare.fareRs ? ` Rider fare: Rs ${fare.fareRs} (${fare.rideDistanceKm} km).` : ''}`,
    link: `/tasks/${id}`,
  });
}

/**
 * A pooled trip at the NGO (testing issue 7): the collector enters the ONE delivery code
 * once, with the servings for each stop. Each stop is still recorded and counted on its
 * own (shortfalls, fares, the NGO's count), all in one transaction.
 * items: [{ taskId, quantity, reasonCode?, note? }]
 */
export async function deliverTrip(user, { code, items }) {
  const ids = items.map((i) => i.taskId);
  const before = await Promise.all(ids.map((id) => loadTask(prisma, id)));
  await prepareRoutes(before.map((t) => [point(t.allocation.listing), point(t.allocation.request.ngo)]));
  await warmTripRoutes(before[0]?.tripKey);

  const out = await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const tasks = [];
    for (const id of ids) tasks.push(await loadTask(tx, id));
    const [first] = tasks;
    if (!first.tripKey || tasks.some((t) => t.tripKey !== first.tripKey)) throw badRequest('These tasks are not one pooled trip');
    for (const t of tasks) {
      if (!isCollector(user, t, t.allocation.request)) throw forbidden('Only the collector of this trip can confirm its delivery');
      if (t.handovers.some((h) => h.type === 'DELIVERY')) throw conflict(`Task #${t.id} is already delivered`);
      if (t.allocation.status !== 'PICKED_UP' || (t.status !== 'PICKED_UP' && t.status !== 'LOCKED')) throw conflict(`Task #${t.id} is ${t.status.toLowerCase()}`);
      if (t.deliveryOtpHash !== first.deliveryOtpHash) {
        throw conflict('Press "I have arrived" at the NGO again, so every stop of the trip shares one code', { code: 'NOT_ARRIVED' });
      }
    }
    const notReady = codeProblem(first, 'DELIVERY');
    if (notReady) throw notReady;
    const error = await checkOtp(tx, first, code, 'DELIVERY', user);
    if (error) return { error };
    for (const [i, t] of tasks.entries()) {
      try {
        await recordDeliveryLocked(tx, user, t, items[i]);
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        const name = t.allocation.listing.organisation?.name ?? `Task #${t.id}`;
        throw new AppError(err.status, err.code, `${name}: ${err.message}`, { ...err.details, taskId: t.id });
      }
    }
    return {};
  });
  if (out.error) throw out.error;
  return { tasks: await Promise.all(ids.map(async (id) => taskView(user, await loadTask(prisma, id)))) };
}

/**
 * The NGO refuses the food on arrival because of its quality (FR10 "rejected
 * handovers are recorded"). The allocation FAILS, all of it counts as Lost, and the
 * request's need opens again for reallocation.
 */
export async function rejectForQuality(user, id, { reason }) {
  await withAllocationLock(async (tx) => {
    const task = await loadTask(tx, id);
    const { allocation } = task;
    if (user.role !== 'ADMIN' && !ownsRequest(user, allocation.request)) throw forbidden('Only the receiving NGO can reject the food');
    if (allocation.status !== 'PICKED_UP') throw conflict('Food can only be rejected when it arrives (after pickup)');

    await tx.allocation.update({ where: { id: allocation.id }, data: { status: 'FAILED', lostQuantity: allocation.quantity, decisionReason: `Quality rejection: ${reason}` } });
    await tx.rescueTask.update({ where: { id }, data: { status: 'CANCELLED' } });
    await recordTransition(tx, { entity: ENTITY.ALLOCATION, entityId: allocation.id, from: 'PICKED_UP', to: 'FAILED', reason: `Rejected on arrival for quality: ${reason}`, actorUserId: user.id });
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: task.status, to: 'CANCELLED', reason: 'Food rejected for quality', actorUserId: user.id });
    await tx.nGORequest.updateMany({ where: { id: allocation.requestId, status: 'OPEN' }, data: { reallocationPending: true } });
    await closeListingIfDone(tx, allocation.listingId, user.id);
    await notifyUsers(tx, [...(await listingDonorUserIds(tx, allocation.listing)), task.volunteer?.userId, ...(await adminUserIds(tx))], {
      type: 'QUALITY_REJECTED',
      message: `${allocation.request.ngo.name} rejected the food from task #${id} for quality: ${reason}`,
      link: `/tasks/${id}`,
    });
  });
  triggerMatching('quality-rejection');
  return taskView(user, await loadTask(prisma, id));
}

// ---------------------------------------------------------------- admin

/** Admin unlocks a task locked by wrong codes; it returns to the state it was in. */
export async function unlockTask(user, id) {
  await withAllocationLock(async (tx) => {
    const task = await loadTask(tx, id);
    if (task.status !== 'LOCKED') throw conflict('Task is not locked');
    let back = 'OPEN';
    if (task.handovers.some((h) => h.type === 'PICKUP')) back = 'PICKED_UP';
    else if (task.collectorType === 'NGO' || task.volunteerId) back = 'CLAIMED';
    await tx.rescueTask.update({ where: { id }, data: { status: back, failedAttempts: 0 } });
    await recordTransition(tx, { entity: ENTITY.TASK, entityId: id, from: 'LOCKED', to: back, reason: 'Unlocked by administrator', actorUserId: user.id });
    await notifyUsers(tx, [task.volunteer?.userId, ...(await orgUserIds(tx, task.allocation.request.ngoId))], { type: 'TASK_UNLOCKED', message: `Task #${id} was unlocked by an administrator.`, link: `/tasks/${id}` });
  });
  return taskView(user, await loadTask(prisma, id));
}

