// Which tasks a Food Rider may see and claim. Used by single tasks and pooled trips, so
// both follow exactly the same rules:
//  - organisation suspension: a rider suspended by the donor or the NGO cannot take its food
//  - priority: for RIDER_PRIORITY_MINUTES after a task appears it is reserved for riders of
//    its donor or NGO, but only if one of them could take it right now (on duty, not at the
//    active-task limit, vehicle big enough), and never for near-expiry food
//  - vehicle capacity: no task or trip bigger than the rider can carry
//  - work radius (lists only): pickups near the rider's area, plus all of their own
//    organisations' tasks; `?all=true` shows everything
import { getNumber } from '../../lib/config.js';
import { haversineKm } from '../../lib/haversine.js';
import { conflict, forbidden } from '../../lib/errors.js';
import { pkTimeLabel } from '../../lib/time.js';
import { riderOrganisations, availableOrgRiders, riderPoint } from '../../lib/riders.js';
import { urgency } from '../listings/listing.service.js';

const ACTIVE = ['CLAIMED', 'PICKED_UP', 'LOCKED'];

/** Everything about the rider that the rules need, loaded once per request. */
export async function riderContext(db, user) {
  const profile = user.volunteerProfile;
  return {
    profile,
    orgs: await riderOrganisations(db, profile.id),
    point: riderPoint(profile),
    radiusKm: profile.workRadiusKm ?? 10,
    maxServings: profile.maxServings ?? null,
    priorityMinutes: await getNumber('RIDER_PRIORITY_MINUTES', db),
  };
}

/** Tasks the rider holds right now (claimed, picked up, or locked by wrong codes). */
export function activeTaskCount(db, volunteerId) {
  return db.rescueTask.count({ where: { volunteerId, status: { in: ACTIVE } } });
}

const ownOrgIds = (task) => [task.allocation.listing.organisationId, task.allocation.request.ngoId];

/** Is the task from (or for) one of the rider's own organisations? */
export const isOwnTask = (ctx, task) => ownOrgIds(task).some((id) => ctx.orgs.approved.has(id));

/** Riders of the tasks' organisations who could take a task now, for a batch of tasks (one query). */
export function onDutyOrgsFor(db, tasks) {
  return availableOrgRiders(db, tasks.flatMap(ownOrgIds));
}

/** Could one of the task's own organisations' riders (other than this rider) take it right now? */
function ownRiderCanTake(ctx, task, orgRiders) {
  const servings = task.allocation.quantity;
  return ownOrgIds(task).some((id) =>
    (orgRiders.get(id) ?? []).some((r) => r.volunteerId !== ctx.profile.id && (r.maxServings === null || r.maxServings >= servings)),
  );
}

/**
 * Why the rider may not take this task right now, or null. `onDutyOrgs` comes from
 * onDutyOrgsFor() so a list of tasks needs only one extra query.
 */
export function blockReason(ctx, task, onDutyOrgs, now = new Date()) {
  const { listing, request } = task.allocation;
  for (const id of ownOrgIds(task)) {
    if (ctx.orgs.suspended.has(id)) {
      return forbidden(`${ctx.orgs.suspended.get(id)} has suspended you, so you cannot take food from or to it`);
    }
  }
  if (ctx.priorityMinutes > 0 && !isOwnTask(ctx, task) && !urgency(listing.safeUntil).nearExpiry) {
    const until = new Date(new Date(task.createdAt).getTime() + ctx.priorityMinutes * 60_000);
    if (now < until && ownRiderCanTake(ctx, task, onDutyOrgs)) {
      const names = [listing.organisation?.name, request.ngo?.name].filter(Boolean).join(' / ');
      return conflict(`This task is reserved for the riders of ${names} until ${pkTimeLabel(until)}. Try again then.`, { code: 'RESERVED_FOR_ORG_RIDERS', availableAt: until });
    }
  }
  return null;
}

/** Can the rider's vehicle carry this many servings? */
export function fitsVehicle(ctx, servings) {
  return ctx.maxServings === null || servings <= ctx.maxServings;
}

export function capacityError(ctx, servings) {
  return conflict(`This is ${servings} servings, more than your vehicle can carry (${ctx.maxServings}). Update your vehicle details if that has changed.`, { code: 'OVER_CAPACITY', servings, maxServings: ctx.maxServings });
}

/** Is the pickup inside the rider's work radius? Own organisations' tasks always count as in reach. */
export function inReach(ctx, task) {
  if (isOwnTask(ctx, task) || !ctx.point) return true;
  const { listing } = task.allocation;
  const km = haversineKm(ctx.point.latitude, ctx.point.longitude, listing.latitude, listing.longitude);
  return km === null || km <= ctx.radiusKm;
}
