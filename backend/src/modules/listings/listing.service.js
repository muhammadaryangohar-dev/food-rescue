// M4 Listings: surplus listings, safe-until and deadlines, safety confirmation,
// withdrawal and edit rules. Remaining quantity is derived here (lib/quantities.js).
import { prisma, TX_OPTIONS } from '../../lib/prisma.js';
import { withAllocationLock } from '../../lib/lock.js';
import { recordTransition, ENTITY } from '../../lib/history.js';
import { listingQuantities, listingQuantity, LISTING_HOLDING, RELEASABLE } from '../../lib/quantities.js';
import { canSeeExactListing, maskLocation } from '../../lib/privacy.js';
import { ownsListing } from '../../lib/access.js';
import { badRequest, forbidden, notFound, conflict } from '../../lib/errors.js';
import { pkTimeLabel } from '../../lib/time.js';
import { releaseAllocationLocked } from '../allocations/allocation.service.js';
import { sweepLocked } from '../allocations/sweep.service.js';
import { triggerMatching } from '../matching/matching.trigger.js';
import { LOCKED_FIELDS } from './listing.schemas.js';
import { withAreaFallback } from '../../lib/areas.js';
import { getCachedNumber, getNumber } from '../../lib/config.js';
import { distanceBetween, prepareRoutes } from '../../lib/geo.js';
import { leftoverWindowProblem } from '../events/event.rules.js';

export const LISTING_INCLUDE = {
  organisation: { select: { id: true, name: true, type: true, verificationStatus: true } },
  event: { select: { id: true, name: true, organisationId: true } },
  category: true,
};

const HOUR = 3_600_000;

// ---------------------------------------------------------------- views

function donorName(listing) {
  const org = listing.organisation?.name ?? 'Donor';
  return listing.event ? `${org} (event: ${listing.event.name})` : org;
}

/** Urgency flag shown on listings and tasks (near-expiry alert, NEAR_EXPIRY_HOURS). */
export function urgency(safeUntil, now = new Date()) {
  const hoursLeft = Math.round(((new Date(safeUntil) - now) / 3_600_000) * 10) / 10;
  return { hoursLeft, nearExpiry: hoursLeft > 0 && hoursLeft < getCachedNumber('NEAR_EXPIRY_HOURS') };
}

export function listingView(listing, qty, exact) {
  return maskLocation({ ...listing, donorName: donorName(listing), quantities: qty, ...urgency(listing.safeUntil) }, exact);
}

// ---------------------------------------------------------------- rules

/** Date rules shared by create and edit. */
// Time rules decided 2026-12-20 (option A): NGOs and riders get at least 2 hours to collect
// (Collect by >= prepared + 2 h), and at least 3 hours stay to serve the food after collection
// (Safe until >= Collect by + 3 h), so a rider stuck in traffic still delivers safe food.
// Short-life food (safe for less than 5 hours, e.g. salads and raita: 4 h) cannot fit 2 + 3, so
// for it the rule scales: a quarter of its safe time to collect, half of it to serve.
export const MIN_COLLECT_WINDOW_MS = 2 * HOUR;
export const MIN_SERVE_AFTER_COLLECT_MS = 3 * HOUR;
export function timeWindows(category) {
  const life = category.defaultSafeHours * HOUR;
  if (life >= MIN_COLLECT_WINDOW_MS + MIN_SERVE_AFTER_COLLECT_MS) return { collectMs: MIN_COLLECT_WINDOW_MS, serveMs: MIN_SERVE_AFTER_COLLECT_MS };
  return { collectMs: life / 4, serveMs: life / 2 };
}
const hoursText = (ms) => { const h = ms / HOUR; return `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? '' : 's'}`; };

function checkDates({ preparedAt, safeUntil, collectionDeadline }, category, now = new Date()) {
  if (preparedAt > new Date(now.getTime() + 5 * 60_000)) throw badRequest('Prepared time cannot be in the future');
  if (safeUntil <= now) throw badRequest('Safe-until time must be in the future');
  if (collectionDeadline <= now) throw badRequest('Collection deadline must be in the future');
  if (collectionDeadline > safeUntil) throw badRequest('Collection deadline cannot be later than the safe-until time');
  if (preparedAt >= safeUntil) throw badRequest('Safe-until must be after the prepared time');
  const maxSafe = new Date(preparedAt.getTime() + category.defaultSafeHours * HOUR);
  if (safeUntil > maxSafe) {
    throw badRequest(`${category.name} is only safe for ${category.defaultSafeHours} hours after preparation (until ${maxSafe.toISOString()})`);
  }
  const { collectMs, serveMs } = timeWindows(category);
  const earliestCollectBy = new Date(preparedAt.getTime() + collectMs);
  const latestCollectBy = new Date(safeUntil.getTime() - serveMs);
  if (latestCollectBy < earliestCollectBy) {
    throw badRequest(`This food is no longer safe long enough to donate: it needs ${hoursText(collectMs)} to be collected and ${hoursText(serveMs)} more to be served.`, { code: 'TOO_SHORT_TO_DONATE' });
  }
  if (collectionDeadline < earliestCollectBy) {
    throw badRequest(`Give NGOs and riders at least ${hoursText(collectMs)} to collect: set Collect by to ${pkTimeLabel(earliestCollectBy)} or later.`, { code: 'COLLECT_WINDOW', earliestCollectBy });
  }
  if (collectionDeadline > latestCollectBy) {
    throw badRequest(`The food must stay safe for at least ${hoursText(serveMs)} after collection, even if the rider is delayed: set Collect by to ${pkTimeLabel(latestCollectBy)} or earlier.`, { code: 'SERVE_WINDOW', latestCollectBy });
  }
}

// ---------------------------------------------------------------- distance-based collection gap

/**
 * Minutes that must stay between Collect by and Safe until (item 17): the travel time from
 * the pickup to the nearest NGO that could take it (road time from OpenStreetMap when
 * known, otherwise the straight line at AVERAGE_SPEED_KMH) plus HANDOVER_BUFFER_MINUTES.
 */
export async function collectionGap(tx, from) {
  const buffer = await getNumber('HANDOVER_BUFFER_MINUTES', tx);
  if (from?.latitude == null || from?.longitude == null) return { minutes: buffer, travelMinutes: null, buffer, nearestNgo: null };
  const speed = await getNumber('AVERAGE_SPEED_KMH', tx);
  const ngos = await tx.organisation.findMany({
    where: { type: 'NGO', verificationStatus: 'VERIFIED', blockedAt: null, latitude: { not: null }, longitude: { not: null } },
    select: { id: true, name: true, latitude: true, longitude: true, serviceRadiusKm: true },
  });
  let best = null;
  for (const n of ngos) {
    const d = distanceBetween(from, n);
    if (d.km === null) continue;
    if (n.serviceRadiusKm != null && d.km > n.serviceRadiusKm) continue; // this NGO would not take it
    const minutes = d.minutes ?? (d.km / speed) * 60;
    if (!best || minutes < best.minutes) best = { minutes, ngo: n.name, km: d.km };
  }
  const travel = best ? Math.ceil(best.minutes) : 0;
  return { minutes: travel + buffer, travelMinutes: best ? travel : null, buffer, nearestNgo: best ? { name: best.ngo, km: Math.round(best.km * 10) / 10 } : null };
}

/**
 * Fetch road distances from a pickup point to the NGOs BEFORE a transaction (never inside
 * one): the gap check and the matching engine then use real road times.
 */
export async function warmNgoRoutes(from) {
  if (from?.latitude == null || from?.longitude == null) return;
  const ngos = await prisma.organisation.findMany({
    where: { type: 'NGO', verificationStatus: 'VERIFIED', blockedAt: null, latitude: { not: null }, longitude: { not: null } },
    select: { latitude: true, longitude: true },
  });
  await prepareRoutes(ngos.map((n) => [from, n]));
}

async function checkCollectionGap(tx, data) {
  const gap = await collectionGap(tx, data);
  const have = (new Date(data.safeUntil) - new Date(data.collectionDeadline)) / 60_000;
  if (have < gap.minutes) {
    const latest = new Date(new Date(data.safeUntil).getTime() - gap.minutes * 60_000);
    const travel = gap.travelMinutes !== null ? `about ${gap.travelMinutes} min to reach the nearest NGO (${gap.nearestNgo.name}) plus ` : '';
    throw badRequest(
      `Collect by must leave time to deliver the food before it stops being safe: ${travel}${gap.buffer} min for the handovers. Set Collect by to ${pkTimeLabel(latest)} or earlier.`,
      { code: 'COLLECTION_GAP', minimumGapMinutes: gap.minutes, latestCollectBy: latest },
    );
  }
}

// ---------------------------------------------------------------- create

/**
 * Create a listing inside an existing transaction. Exported so the Events module
 * (Member 2) can create a listing when leftovers are confirmed:
 *   createListingTx(tx, user, data, { sourceType: 'EVENT', eventId })
 * The listing always belongs to a donor business: for an event it is the event's organiser.
 */
export async function createListingTx(tx, user, data, { sourceType, organisationId = null, eventId = null }) {
  const category = await tx.foodCategory.findUnique({ where: { id: data.categoryId } });
  if (!category) throw badRequest('Unknown food category');
  // Restaurants and marquees list from their own category lists (change list item 43)
  const wanted = sourceType === 'EVENT' ? 'EVENT' : 'RESTAURANT';
  if (category.scope !== 'ALL' && category.scope !== wanted) {
    throw badRequest(sourceType === 'EVENT' ? `${category.name} is a restaurant category. Choose one of the event food categories.` : `${category.name} is an event (marquee) category. Choose one of the restaurant categories.`);
  }
  checkDates(data, category);
  await checkCollectionGap(tx, data);
  if (eventId) {
    const event = await tx.event.findUnique({ where: { id: eventId }, select: { organisationId: true } });
    if (!event) throw badRequest('Unknown event');
    if (organisationId && organisationId !== event.organisationId) throw badRequest('The event belongs to another organisation');
    organisationId = event.organisationId;
  }
  if (!organisationId) throw badRequest('A listing must belong to a donor business');

  const listing = await tx.surplusListing.create({
    data: {
      sourceType,
      organisationId,
      eventId,
      createdById: user.id,
      categoryId: data.categoryId,
      description: data.description,
      confirmedQuantity: data.confirmedQuantity,
      preparedAt: data.preparedAt,
      safeUntil: data.safeUntil,
      collectionDeadline: data.collectionDeadline,
      address: data.address,
      area: data.area,
      latitude: data.latitude ?? null,
      longitude: data.longitude ?? null,
      handlingNotes: data.handlingNotes,
      dietaryInfo: data.dietaryInfo,
      safetyConfirmed: true,
    },
    include: LISTING_INCLUDE,
  });
  await recordTransition(tx, { entity: ENTITY.LISTING, entityId: listing.id, from: null, to: 'OPEN', reason: 'Listing created', actorUserId: user.id });
  return listing;
}

export async function createListing(user, data) {
  await warmNgoRoutes(data.latitude != null ? data : user.organisation);
  const listing = await prisma.$transaction(async (tx) => {
    // Pick the donor source and default the location from the donor's profile
    let source;
    let defaults;
    if (data.eventId) {
      const event = await tx.event.findUnique({ where: { id: data.eventId } });
      if (!event || event.organisationId !== user.organisationId) throw forbidden('That event is not yours');
      // Leftovers only from an event that started in the last 24 hours and is not
      // confirmed yet (the event page enforces the same rule)
      const problem = leftoverWindowProblem(event);
      if (problem) throw conflict(problem);
      source = { sourceType: 'EVENT', organisationId: user.organisationId, eventId: event.id };
      defaults = user.organisation;
    } else {
      if (user.donorType !== 'RESTAURANT') throw badRequest('Marquees and caterers list leftovers from one of their events (eventId)');
      source = { sourceType: 'RESTAURANT', organisationId: user.organisationId };
      defaults = user.organisation;
    }
    // Location: a map point if given; otherwise a newly chosen area's centre (manual
    // area fallback); otherwise the donor's profile location.
    const point =
      data.area !== undefined && data.latitude == null
        ? { area: data.area, latitude: null, longitude: null }
        : { area: data.area ?? defaults.area, latitude: data.latitude ?? defaults.latitude, longitude: data.longitude ?? defaults.longitude };
    const withLocation = { ...data, ...withAreaFallback(point), address: data.address ?? defaults.address };
    return createListingTx(tx, user, withLocation, source);
  }, TX_OPTIONS);
  triggerMatching('listing-created');
  return listingView(listing, await listingQuantity(prisma, listing), true);
}

// ---------------------------------------------------------------- read

function ownedListingsWhere(user) {
  return { organisationId: user.organisationId ?? -1 };
}

export async function listListings(user, query) {
  const where = {};
  if (query.categoryId) where.categoryId = query.categoryId;
  if (query.area) where.area = { equals: query.area, mode: 'insensitive' };

  if (user.role === 'DONOR') {
    Object.assign(where, ownedListingsWhere(user));
    if (query.status) where.status = query.status;
  } else if (user.role === 'NGO' || user.role === 'ADMIN') {
    where.status = query.status || 'OPEN';
    // Food past its collection deadline or safe time is never shown as available (item 20),
    // even in the seconds before the sweep marks it expired
    if (where.status === 'OPEN') {
      const now = new Date();
      where.collectionDeadline = { gt: now };
      where.safeUntil = { gt: now };
    }
  } else {
    throw forbidden('Food Riders see food through rescue tasks');
  }

  const listings = await prisma.surplusListing.findMany({ where, include: LISTING_INCLUDE, orderBy: [{ status: 'asc' }, { safeUntil: 'asc' }], take: 200 });
  const qty = await listingQuantities(prisma, listings);
  const views = [];
  for (const l of listings) {
    const q = qty.get(l.id);
    // NGOs browsing open food only see listings that still have food left
    if (user.role === 'NGO' && l.status === 'OPEN' && q.remaining === 0) continue;
    // NGOs see the complete pickup address of available food (item 19): it is a business address
    views.push(listingView(l, q, user.role === 'NGO' || (await canSeeExactListing(prisma, user, l))));
  }
  return views;
}

export async function getListing(user, id) {
  const listing = await prisma.surplusListing.findUnique({ where: { id }, include: LISTING_INCLUDE });
  if (!listing) throw notFound('Listing');
  if (user.role === 'VOLUNTEER') {
    const ok = await canSeeExactListing(prisma, user, listing);
    if (!ok) throw forbidden('You can only see listings for tasks you hold');
  }
  const owner = user.role === 'ADMIN' || ownsListing(user, listing);
  const exact = user.role === 'NGO' || (await canSeeExactListing(prisma, user, listing));

  // Owners/admins see every allocation; an NGO sees only its own
  const allocWhere = { listingId: id };
  if (!owner) {
    if (user.role === 'NGO') allocWhere.request = { ngoId: user.organisationId };
    else allocWhere.id = -1;
  }
  const allocations = await prisma.allocation.findMany({
    where: allocWhere,
    include: { request: { select: { id: true, ngo: { select: { id: true, name: true } } } }, task: { select: { id: true, status: true, collectorType: true } } },
    orderBy: { proposedAt: 'desc' },
  });
  return { ...listingView(listing, await listingQuantity(prisma, listing), exact), allocations };
}

// ---------------------------------------------------------------- edit / withdraw

async function loadOwned(tx, user, id) {
  const listing = await tx.surplusListing.findUnique({ where: { id }, include: LISTING_INCLUDE });
  if (!listing) throw notFound('Listing');
  if (user.role !== 'ADMIN' && !ownsListing(user, listing)) throw forbidden('This is not your listing');
  return listing;
}

/**
 * Edit rules (FR5): "A listing cannot be changed in a way that conflicts with its
 * existing allocations". Once any allocation holds food from it, quantity,
 * deadlines, category and location are locked; only description, handling notes
 * and dietary info can change. To change the rest: withdraw and create a new one.
 */
export async function updateListing(user, id, data) {
  return withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const listing = await loadOwned(tx, user, id);
    if (listing.status !== 'OPEN') throw conflict(`Cannot edit a ${listing.status.toLowerCase()} listing`);

    const touchesLocked = LOCKED_FIELDS.filter((f) => data[f] !== undefined);
    if (touchesLocked.length) {
      const holding = await tx.allocation.count({ where: { listingId: id, status: { in: LISTING_HOLDING } } });
      if (holding > 0) {
        throw conflict(`This listing already has allocations, so ${touchesLocked.join(', ')} cannot change. Withdraw it and create a new listing instead.`, { lockedFields: touchesLocked });
      }
      const category = await tx.foodCategory.findUnique({ where: { id: data.categoryId ?? listing.categoryId } });
      if (!category) throw badRequest('Unknown food category');
      // The same category lists as on create (restaurant vs event food)
      const wanted = listing.sourceType === 'EVENT' ? 'EVENT' : 'RESTAURANT';
      if (data.categoryId !== undefined && category.scope !== 'ALL' && category.scope !== wanted) {
        throw badRequest(wanted === 'EVENT' ? `${category.name} is a restaurant category. Choose one of the event food categories.` : `${category.name} is an event (marquee) category. Choose one of the restaurant categories.`);
      }
      // A new area without a map point: use that area's centre, never the old point
      if (data.area !== undefined && data.latitude == null) Object.assign(data, withAreaFallback({ area: data.area, latitude: null, longitude: null }));
      const merged = { preparedAt: data.preparedAt ?? listing.preparedAt, safeUntil: data.safeUntil ?? listing.safeUntil, collectionDeadline: data.collectionDeadline ?? listing.collectionDeadline };
      checkDates(merged, category);
      if (data.safeUntil !== undefined || data.collectionDeadline !== undefined || data.area !== undefined || data.latitude !== undefined) {
        await checkCollectionGap(tx, { ...merged, latitude: data.latitude ?? listing.latitude, longitude: data.longitude ?? listing.longitude });
      }
    }

    const updated = await tx.surplusListing.update({ where: { id }, data, include: LISTING_INCLUDE });
    return listingView(updated, await listingQuantity(tx, updated), true);
  });
}

/**
 * Donor withdraws a listing: it is CLOSED, offers that are proposed or accepted
 * (not yet picked up) are CANCELLED and their requests flagged for reallocation.
 * Food already picked up continues to its NGO.
 */
export async function withdrawListing(user, id, { reason } = {}) {
  const result = await withAllocationLock(async (tx) => {
    await sweepLocked(tx);
    const listing = await loadOwned(tx, user, id);
    if (listing.status !== 'OPEN') throw conflict(`Listing is already ${listing.status.toLowerCase()}`);
    const why = reason ? `Listing withdrawn by donor: ${reason}` : 'Listing withdrawn by donor';
    const pending = await tx.allocation.findMany({ where: { listingId: id, status: { in: RELEASABLE } } });
    for (const a of pending) await releaseAllocationLocked(tx, a, { to: 'CANCELLED', reason: why, actorUserId: user.id });
    await tx.surplusListing.update({ where: { id }, data: { status: 'CLOSED' } });
    await recordTransition(tx, { entity: ENTITY.LISTING, entityId: id, from: 'OPEN', to: 'CLOSED', reason: why, actorUserId: user.id });
    return { listingId: id, cancelledAllocations: pending.length };
  });
  if (result.cancelledAllocations) triggerMatching('listing-withdrawn');
  return result;
}

/** Close a listing automatically once all of its food has finished moving. Call inside the lock. */
export async function closeListingIfDone(tx, listingId, actorUserId = null) {
  const listing = await tx.surplusListing.findUnique({ where: { id: listingId } });
  if (!listing || listing.status !== 'OPEN') return;
  const qty = await listingQuantity(tx, listing);
  if (qty.remaining === 0 && qty.inProgress === 0) {
    await tx.surplusListing.update({ where: { id: listingId }, data: { status: 'CLOSED' } });
    await recordTransition(tx, { entity: ENTITY.LISTING, entityId: listingId, from: 'OPEN', to: 'CLOSED', reason: 'All food allocated and handled', actorUserId });
  }
}
