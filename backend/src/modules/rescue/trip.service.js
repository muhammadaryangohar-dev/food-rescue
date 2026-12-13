// Combined pickup trip for pooled food (extra feature).
//
// When the matching engine pools several donors, each donor's food becomes its own
// rescue task. A "trip" groups the open volunteer tasks going to the SAME NGO, so one
// volunteer can claim them together and gets the stops in a sensible order: pickups
// first (starting from the one farthest from the NGO, then always the nearest next
// pickup), and the NGO drop-off last.
//
// Grouping by NGO (not by request) gives "full meal" trips: when an NGO's rice, kabab
// and naan requests are filled by different kitchens, one volunteer collects all of it
// in one run instead of three volunteers driving to the same NGO. A pool for a single
// request is simply a trip with one category.
//
// A trip is not stored: it is derived from the tasks (grouped by NGO), so there is
// no extra table and nothing that can get out of step with the tasks.
// Claiming a trip claims every task in ONE locked transaction: all or nothing.
import crypto from 'node:crypto';
import { prisma } from '../../lib/prisma.js';
import { withAllocationLock } from '../../lib/lock.js';
import { getNumber } from '../../lib/config.js';
import { travelMinutes } from '../../lib/haversine.js';
import { distanceBetween, prepareRoutes } from '../../lib/geo.js';
import { conflict, notFound } from '../../lib/errors.js';
import { sweepLocked } from '../allocations/sweep.service.js';
import { urgency } from '../listings/listing.service.js';
import { TASK_INCLUDE, taskView, assertCanClaim, assertRiderApproved, claimTaskLocked } from './rescue.service.js';
import { riderContext, activeTaskCount, blockReason, fitsVehicle, capacityError, inReach, isOwnTask } from './eligibility.js';

const round1 = (n) => (n === null ? null : Math.round(n * 10) / 10);
const point = (o) => (o.latitude == null || o.longitude == null ? null : { latitude: o.latitude, longitude: o.longitude });
// Road distance when OpenStreetMap already gave it (cached), otherwise the straight line
const km = (a, b) => (a && b ? distanceBetween(a, b).km : null);

/** Ask OpenStreetMap for the road distances of these trips in the background (next view uses them). */
function warmRoutes(groups) {
  const pairs = [];
  for (const g of groups) {
    const ngo = point(g[0].allocation.request.ngo);
    const stops = g.map((t) => point(t.allocation.listing)).filter(Boolean);
    for (const a of stops) {
      if (ngo) pairs.push([a, ngo]);
      for (const b of stops) if (a !== b) pairs.push([a, b]);
    }
  }
  prepareRoutes(pairs).catch(() => {});
}

/**
 * Order the pickups and work out leg distances. Returns the tasks in visiting order
 * with the cumulative travel minutes to reach each one (from the first pickup).
 */
export function planRoute(tasks, speedKmh) {
  const ngo = point(tasks[0].allocation.request.ngo);
  const located = tasks.filter((t) => point(t.allocation.listing));
  const unlocated = tasks.filter((t) => !point(t.allocation.listing));

  const order = [];
  if (located.length) {
    // Start from the pickup farthest from the NGO, so the route moves towards it
    const remaining = [...located].sort((a, b) => (km(point(b.allocation.listing), ngo) ?? 0) - (km(point(a.allocation.listing), ngo) ?? 0));
    order.push(remaining.shift());
    while (remaining.length) {
      const here = point(order.at(-1).allocation.listing);
      remaining.sort((a, b) => km(here, point(a.allocation.listing)) - km(here, point(b.allocation.listing)));
      order.push(remaining.shift());
    }
  }
  order.push(...unlocated); // no coordinates: visited last, distance unknown

  let totalKm = 0;
  let known = true;
  const legs = order.map((t, i) => {
    const from = i === 0 ? null : point(order[i - 1].allocation.listing);
    const leg = i === 0 ? 0 : km(from, point(t.allocation.listing));
    if (leg === null) known = false;
    totalKm += leg ?? 0;
    return { task: t, legKm: leg, minutesFromStart: known ? travelMinutes(totalKm, speedKmh) : null };
  });
  const lastLeg = km(point(order.at(-1).allocation.listing), ngo);
  if (lastLeg === null) known = false;
  totalKm += lastLeg ?? 0;

  return {
    legs,
    toNgoKm: round1(lastLeg),
    totalKm: known ? round1(totalKm) : null,
    totalMinutes: known ? Math.round(travelMinutes(totalKm, speedKmh)) : null,
  };
}

// Same limit as the claim route (taskIds max 10): a bigger group is split into several trips
export const MAX_TRIP_STOPS = 10;

/**
 * Split one NGO's tasks into trips whose pickups are all within `maxSpreadKm` of each other
 * (road distance when known), so a trip never mixes, say, F-7 and Saddar Rawalpindi.
 * Most urgent tasks seed the trips; a pickup without a map point joins the first trip.
 */
function bySpread(tasks, maxSpreadKm) {
  if (!Number.isFinite(maxSpreadKm)) return [tasks];
  const clusters = [];
  for (const t of tasks) {
    const p = point(t.allocation.listing);
    const fits = (c) => !p || c.every((o) => { const q = point(o.allocation.listing); const d = q ? km(p, q) : 0; return d === null || d <= maxSpreadKm; });
    const home = clusters.find(fits);
    if (home) home.push(t);
    else clusters.push([t]);
  }
  return clusters;
}

/**
 * Group tasks into trips: by NGO (so one trip can be a full meal), then by distance between
 * the pickups. `byTrip`: a rider's own claimed tasks group by the trip they were claimed in.
 */
function groupByNgo(tasks, { maxSpreadKm = Infinity, byTrip = false } = {}) {
  const groups = new Map();
  for (const t of tasks) {
    const key = byTrip && t.tripKey ? `trip:${t.tripKey}` : `ngo:${t.allocation.request.ngo.id}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const trips = [];
  for (const g of groups.values()) {
    g.sort((a, b) => a.allocation.pickupDeadline - b.allocation.pickupDeadline || a.id - b.id); // most urgent first
    for (const cluster of bySpread(g, maxSpreadKm)) {
      for (let i = 0; i < cluster.length; i += MAX_TRIP_STOPS) trips.push(cluster.slice(i, i + MAX_TRIP_STOPS));
    }
  }
  return trips;
}

/** What the trip brings the NGO: one line per request (category), largest first. */
function tripContents(tasks) {
  const byRequest = new Map();
  for (const t of tasks) {
    const { request, listing } = t.allocation;
    const row = byRequest.get(request.id) || { requestId: request.id, category: listing.category?.name ?? null, servings: 0 };
    row.servings += t.allocation.quantity;
    byRequest.set(request.id, row);
  }
  const requests = [...byRequest.values()].sort((a, b) => b.servings - a.servings || a.requestId - b.requestId);
  const categories = [...new Set(requests.map((r) => r.category))];
  return { requestIds: requests.map((r) => r.requestId), requests, categories, fullMeal: categories.length > 1 };
}

/** Area-level summary of a trip that has not been claimed yet (privacy, NFR8). */
function openTripView(tasks, speedKmh) {
  const route = planRoute(tasks, speedKmh);
  const { request } = tasks[0].allocation;
  return {
    ngoId: request.ngo.id,
    ...tripContents(tasks),
    ngo: { id: request.ngo.id, name: request.ngo.name, area: request.ngo.area },
    taskIds: route.legs.map((l) => l.task.id),
    totalServings: tasks.reduce((s, t) => s + t.allocation.quantity, 0),
    totalKm: route.totalKm,
    totalMinutes: route.totalMinutes,
    nearExpiry: tasks.some((t) => urgency(t.allocation.listing.safeUntil).nearExpiry),
    stops: [
      ...route.legs.map((l, i) => ({
        order: i + 1,
        type: 'PICKUP',
        taskId: l.task.id,
        donorName: l.task.allocation.listing.organisation?.name ?? 'Donor',
        area: l.task.allocation.listing.area,
        servings: l.task.allocation.quantity,
        category: l.task.allocation.listing.category?.name ?? null,
        collectBy: l.task.allocation.pickupDeadline,
        legKm: round1(l.legKm),
        ...urgency(l.task.allocation.listing.safeUntil),
      })),
      { order: route.legs.length + 1, type: 'DROPOFF', ngoName: request.ngo.name, area: request.ngo.area, legKm: route.toNgoKm },
    ],
  };
}

/**
 * Pooled trips a rider can claim: 2 or more open tasks going to the same NGO, which must be
 * one of the rider's NGOs (same rules as single tasks). A trip bigger than the rider's
 * vehicle is shown with `fitsYourVehicle: false` but cannot be claimed. Unless `all`, at
 * least one stop must be inside the work radius.
 */
export async function listAvailableTrips(user, { all = false } = {}) {
  assertRiderApproved(user);
  const speed = await getNumber('AVERAGE_SPEED_KMH');
  const ctx = await riderContext(prisma, user);
  const ngoIds = [...ctx.orgs.approved];
  if (ngoIds.length === 0) return [];
  const tasks = await prisma.rescueTask.findMany({
    where: { status: 'OPEN', collectorType: 'VOLUNTEER', allocation: { status: 'ACCEPTED', request: { ngoId: { in: ngoIds } } } },
    include: TASK_INCLUDE,
  });
  const servings = (g) => g.reduce((t, x) => t + x.allocation.quantity, 0);
  const maxSpreadKm = await getNumber('TRIP_MAX_SPREAD_KM');
  const groups = groupByNgo(tasks, { maxSpreadKm })
    .filter((g) => g.length >= 2)
    .filter((g) => g.every((t) => !blockReason(ctx, t)) && (all || g.some((t) => inReach(ctx, t))));
  warmRoutes(groups);
  return groups
    .map((g) => ({ ...openTripView(g, speed), fromYourOrganisation: g.some((t) => isOwnTask(ctx, t)), fitsYourVehicle: fitsVehicle(ctx, servings(g)) }))
    .sort((a, b) => Number(b.nearExpiry) - Number(a.nearExpiry) || b.totalServings - a.totalServings);
}

/**
 * Claim every task of a trip at once. `taskIds` is what the volunteer saw: if any of
 * them is no longer open, NOTHING is claimed (409) and the volunteer refreshes.
 */
export async function claimTrip(user, ngoId, taskIds) {
  await assertCanClaim(user);
  const speed = await getNumber('AVERAGE_SPEED_KMH');
  await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    // A trip is a whole run: the rider must not be holding other tasks
    if ((await activeTaskCount(tx, user.volunteerProfile.id)) > 0) {
      throw conflict('Finish or release your current tasks before taking a pooled trip.', { code: 'TOO_MANY_ACTIVE_TASKS' });
    }
    const tasks = await tx.rescueTask.findMany({ where: { id: { in: taskIds } }, include: TASK_INCLUDE });
    if (tasks.length !== taskIds.length) throw notFound('Task');
    const ctx = await riderContext(tx, user);
    const total = tasks.reduce((t, x) => t + x.allocation.quantity, 0);
    if (!fitsVehicle(ctx, total)) throw capacityError(ctx, total);
    const now = new Date();
    if (tasks.some((t) => t.allocation.request.ngo.id !== ngoId)) throw conflict('All tasks of a trip must deliver to the same NGO');
    const busy = tasks.filter((t) => t.status !== 'OPEN' || t.collectorType !== 'VOLUNTEER' || t.allocation.status !== 'ACCEPTED');
    if (busy.length) {
      throw conflict(`Task${busy.length > 1 ? 's' : ''} ${busy.map((t) => `#${t.id}`).join(', ')} ${busy.length > 1 ? 'are' : 'is'} no longer available. Refresh the trip list.`, { code: 'TRIP_CHANGED', unavailable: busy.map((t) => t.id) });
    }
    // Later stops get the travel time to reach them added to their claim window
    const route = planRoute(tasks, speed);
    // The trip is paid once, by the whole route (see confirmDelivery): remember which tasks
    // belong together and how long the route is
    const tripKey = crypto.randomUUID();
    for (const [i, leg] of route.legs.entries()) {
      await claimTaskLocked(tx, user, leg.task.id, {
        extraMinutes: Math.round(leg.minutesFromStart ?? 15 * i),
        tripNote: `, stop ${i + 1} of ${route.legs.length} on a pooled trip`,
        ctx,
        now,
        checkCapacity: false, // checked above for the whole trip
      });
    }
    if (tasks.length > 1) {
      await tx.rescueTask.updateMany({ where: { id: { in: tasks.map((t) => t.id) } }, data: { tripKey, tripKm: route.totalKm } });
    }
  });
  const mine = await listMyTrips(user);
  return mine.find((t) => t.ngoId === ngoId && taskIds.every((id) => t.taskIds.includes(id))) ?? mine.find((t) => t.ngoId === ngoId);
}

/** The volunteer's own active trips (claimed or picked up), with full stop details. */
export async function listMyTrips(user) {
  const speed = await getNumber('AVERAGE_SPEED_KMH');
  const tasks = await prisma.rescueTask.findMany({
    where: { volunteerId: user.volunteerProfile?.id ?? -1, status: { in: ['CLAIMED', 'PICKED_UP'] } },
    include: TASK_INCLUDE,
  });
  const trips = [];
  for (const group of groupByNgo(tasks, { byTrip: true })) {
    const route = planRoute(group, speed);
    const { request } = group[0].allocation;
    trips.push({
      ngoId: request.ngo.id,
      ...tripContents(group),
      taskIds: route.legs.map((l) => l.task.id),
      ngo: { id: request.ngo.id, name: request.ngo.name, area: request.ngo.area, address: request.ngo.address },
      totalServings: group.reduce((s, t) => s + t.allocation.quantity, 0),
      totalKm: route.totalKm,
      totalMinutes: route.totalMinutes,
      pickedUp: group.filter((t) => t.status === 'PICKED_UP').length,
      stops: [
        ...(await Promise.all(route.legs.map(async (l, i) => ({ order: i + 1, type: 'PICKUP', legKm: round1(l.legKm), task: await taskView(user, l.task) })))),
        { order: route.legs.length + 1, type: 'DROPOFF', ngoName: request.ngo.name, area: request.ngo.area, address: request.ngo.address, legKm: route.toNgoKm },
      ],
    });
  }
  return trips;
}
