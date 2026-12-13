// Which tasks a Food Rider may see and claim. Used by single tasks and pooled trips, so
// both follow exactly the same rules (since 2026-12-13):
//  - NGO riders only: a rider sees and claims only the tasks going to an NGO that approved
//    them (the NGO is accountable for its riders). Riders no longer work for restaurants.
//  - NGO block: a rider the NGO suspended (or blocked for late cancellations) cannot take
//    its tasks until the NGO lifts it
//  - vehicle capacity: a task or trip bigger than the rider's vehicle is shown (marked) but
//    cannot be claimed
// The old 15-minute priority for "own" riders is gone: every visible task is already the
// rider's own NGO's task.
import { haversineKm } from '../../lib/haversine.js';
import { conflict, forbidden } from '../../lib/errors.js';
import { riderOrganisations, riderPoint } from '../../lib/riders.js';

const ACTIVE = ['CLAIMED', 'PICKED_UP', 'LOCKED'];
const LIVE_FRESH_MS = 30 * 60_000;

/** The rider's current position: live phone location if recent, otherwise their area's centre. */
export function riderPosition(profile, now = new Date()) {
  if (profile.liveLatitude != null && profile.liveLocationAt && now - new Date(profile.liveLocationAt) < LIVE_FRESH_MS) {
    return { latitude: profile.liveLatitude, longitude: profile.liveLongitude, live: true };
  }
  const area = riderPoint(profile);
  return area ? { ...area, live: false } : null;
}

/** Everything about the rider that the rules need, loaded once per request. */
export async function riderContext(db, user) {
  const profile = user.volunteerProfile;
  return {
    profile,
    orgs: await riderOrganisations(db, profile.id),
    point: riderPosition(profile),
    radiusKm: profile.workRadiusKm ?? 10,
    maxServings: profile.maxServings ?? null,
  };
}

/** Tasks the rider holds right now (claimed, picked up, or locked by wrong codes). */
export function activeTaskCount(db, volunteerId) {
  return db.rescueTask.count({ where: { volunteerId, status: { in: ACTIVE } } });
}

/** Is the task going to one of the rider's approved NGOs? */
export const isOwnTask = (ctx, task) => ctx.orgs.approved.has(task.allocation.request.ngoId);

/** Kept for the trip module's signature; the priority window no longer exists. */
export async function onDutyOrgsFor() {
  return new Map();
}

/** Why the rider may not take this task, or null. */
export function blockReason(ctx, task) {
  const { request } = task.allocation;
  if (ctx.orgs.suspended.has(request.ngoId)) {
    return forbidden(`${ctx.orgs.suspended.get(request.ngoId)} has blocked you for now, so you cannot take its tasks until it lifts the block`);
  }
  if (!ctx.orgs.approved.has(request.ngoId)) {
    return forbidden(`This task is for ${request.ngo?.name ?? 'another NGO'}. Only riders that NGO approved can take it.`, { code: 'NOT_YOUR_NGO' });
  }
  return null;
}

/** Can the rider's vehicle carry this many servings? */
export function fitsVehicle(ctx, servings) {
  return ctx.maxServings === null || servings <= ctx.maxServings;
}

export function capacityError(ctx, servings) {
  return conflict(`This is ${servings} servings, more than your vehicle can carry (${ctx.maxServings}). Switch to a bigger vehicle in your profile if you have one.`, { code: 'OVER_CAPACITY', servings, maxServings: ctx.maxServings });
}

/** Distance from the rider to the pickup (straight line), or null. */
export function distanceFromRider(ctx, task) {
  if (!ctx.point) return null;
  const { listing } = task.allocation;
  const km = haversineKm(ctx.point.latitude, ctx.point.longitude, listing.latitude, listing.longitude);
  return km === null ? null : Math.round(km * 10) / 10;
}

/** Is the pickup inside the rider's work radius? (Unknown position = yes.) */
export function inReach(ctx, task) {
  const km = distanceFromRider(ctx, task);
  return km === null || km <= ctx.radiusKm;
}
