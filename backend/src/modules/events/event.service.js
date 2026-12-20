// Events (M3, Member 2): marquees / caterers plan events, see how many servings are
// really needed, and after the event confirm leftovers, which become surplus listings.
//
// Event status: PLANNED -> COMPLETED (after it happens) -> CONFIRMED (leftovers confirmed,
// even if there were none). Every change writes a StatusHistory row.
//
// No prevented-food counter for marquees: guests are booked per head, so the customer,
// not the caterer, decides how much food is cooked. Marquees take part through rescue:
// confirmed leftovers become surplus listings. (Restaurants keep the forecast and the
// prevented counter in food-prevention/.)
import { prisma, TX_OPTIONS } from '../../lib/prisma.js';
import { recordTransition, ENTITY } from '../../lib/history.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { createListingTx, collectionGap, warmNgoRoutes, timeWindows } from '../listings/listing.service.js';
import { suggestedMenu, EVENT_TYPES } from './menus.js';
import { leftoverWindowProblem } from './event.rules.js';
import { triggerMatching } from '../matching/matching.trigger.js';

const HOUR = 3_600_000;
const MIN = 60_000;
const EVENT_INCLUDE = {
  foodPlans: { include: { foodItem: { include: { category: true } } } },
  listings: { select: { id: true, description: true, confirmedQuantity: true, status: true, safeUntil: true, category: { select: { name: true } } } },
};

/** Needed servings (guests x servings per guest) vs servings planned. Information only, no counter. */
export function eventEstimate(event) {
  const needed = Math.ceil(Math.round(event.expectedGuests * event.servingsPerGuest * 100) / 100); // round first: 200 x 1.1 is 220.00000000000003 in floating point
  const planned = (event.foodPlans || []).reduce((s, p) => s + p.plannedServings, 0);
  const over = Math.max(0, planned - needed);
  const pct = needed > 0 ? Math.round((over / needed) * 100) : 0;
  return {
    neededServings: needed,
    plannedServings: planned,
    overPlanned: over,
    warning: over > 0 ? `You plan ${planned} servings for about ${needed} needed: about ${over} servings (${pct}%) may be left over.` : null,
  };
}

const view = (e) => ({ ...e, estimate: eventEstimate(e) });

function requireMarquee(user) {
  if (user.role === 'DONOR' && user.donorType !== 'MARQUEE_CATERER') throw forbidden('Events are for marquees and caterers');
}

async function loadOwn(db, user, id) {
  const event = await db.event.findUnique({ where: { id }, include: EVENT_INCLUDE });
  if (!event) throw notFound('Event');
  if (user.role !== 'ADMIN' && event.organisationId !== user.organisationId) throw forbidden('This event is not yours');
  return event;
}

async function checkPlans(db, organisationId, plans = []) {
  const ids = [...new Set(plans.map((p) => p.foodItemId))];
  if (ids.length !== plans.length) throw badRequest('Each menu item can appear only once in a food plan');
  const own = await db.foodItem.count({ where: { id: { in: ids }, organisationId } });
  if (own !== ids.length) throw badRequest('Food plans can only use your own menu items');
}

export async function listEvents(user, { status } = {}) {
  requireMarquee(user);
  const where = { ...(status ? { status } : {}), ...(user.role === 'ADMIN' ? {} : { organisationId: user.organisationId }) };
  const events = await prisma.event.findMany({ where, include: EVENT_INCLUDE, orderBy: { date: 'desc' }, take: 200 });
  return events.map(view);
}

export async function getEvent(user, id) {
  requireMarquee(user);
  return view(await loadOwn(prisma, user, id));
}

/**
 * The food items of a suggested menu, created in the marquee's own menu if missing (event
 * categories). Returns plans [{ foodItemId, plannedServings }].
 */
async function menuPlans(tx, organisationId, eventType, expectedGuests) {
  const dishes = suggestedMenu(eventType, expectedGuests);
  const categories = await tx.foodCategory.findMany({ where: { name: { in: [...new Set(dishes.map((x) => x.category))] } } });
  const byName = new Map(categories.map((c) => [c.name, c]));
  const plans = [];
  for (const dish of dishes) {
    const category = byName.get(dish.category);
    if (!category) throw badRequest(`The event category "${dish.category}" is missing. Run the latest database migration.`);
    const item = await tx.foodItem.upsert({
      where: { organisationId_name: { organisationId, name: dish.name } },
      update: {},
      create: { organisationId, name: dish.name, categoryId: category.id },
    });
    plans.push({ foodItemId: item.id, plannedServings: dish.plannedServings });
  }
  return plans;
}

/** Event types for the dropdown, each with its suggested menu for a given guest count. */
export function eventTypes(guests = 100) {
  return EVENT_TYPES.map((t) => ({ ...t, suggestedMenu: suggestedMenu(t.type, guests) }));
}

export async function createEvent(user, { plans = [], useSuggestedMenu = false, ...data }) {
  requireMarquee(user);
  await checkPlans(prisma, user.organisationId, plans);
  const event = await prisma.$transaction(async (tx) => {
    // No dishes given: start from the event type's traditional menu, sized for the guests
    if (useSuggestedMenu && plans.length === 0) plans = await menuPlans(tx, user.organisationId, data.eventType ?? 'OTHER', data.expectedGuests);
    const e = await tx.event.create({ data: { ...data, organisationId: user.organisationId, foodPlans: { create: plans } }, include: EVENT_INCLUDE });
    await recordTransition(tx, { entity: ENTITY.EVENT, entityId: e.id, from: null, to: 'PLANNED', reason: 'Event planned', actorUserId: user.id });
    return view(e);
  }, TX_OPTIONS);
  return event;
}

/**
 * Edit a PLANNED event. `plans`, if given, replaces the whole food plan. If only the guest
 * count changes, the planned servings follow it (item 45: plan linked to the quantity).
 */
export async function updateEvent(user, id, { plans, ...data }) {
  requireMarquee(user);
  const event = await prisma.$transaction(async (tx) => {
    const e = await loadOwn(tx, user, id);
    if (e.status !== 'PLANNED') throw conflict('Only a planned event can be edited');
    if (data.date && data.date.getTime() !== new Date(e.date).getTime() && data.date < new Date(Date.now() - 12 * 3_600_000)) {
      throw badRequest('The event date cannot be moved into the past');
    }
    if (plans) {
      await checkPlans(tx, e.organisationId, plans);
      await tx.eventFoodPlan.deleteMany({ where: { eventId: id } });
      await tx.eventFoodPlan.createMany({ data: plans.map((p) => ({ ...p, eventId: id })) });
    } else if (data.expectedGuests && data.expectedGuests !== e.expectedGuests && e.expectedGuests > 0) {
      const ratio = data.expectedGuests / e.expectedGuests;
      for (const p of e.foodPlans) await tx.eventFoodPlan.update({ where: { id: p.id }, data: { plannedServings: Math.max(1, Math.round(p.plannedServings * ratio)) } });
    }
    const updated = await tx.event.update({ where: { id }, data, include: EVENT_INCLUDE });
    return view(updated);
  }, TX_OPTIONS);
  return event;
}

/** Replace the event's food plan with the suggested menu for its type and guest count. */
export async function applySuggestedMenu(user, id, { eventType } = {}) {
  requireMarquee(user);
  return prisma.$transaction(async (tx) => {
    const e = await loadOwn(tx, user, id);
    if (e.status !== 'PLANNED') throw conflict('Only a planned event can be edited');
    const type = eventType ?? e.eventType ?? 'OTHER';
    const plans = await menuPlans(tx, e.organisationId, type, e.expectedGuests);
    await tx.eventFoodPlan.deleteMany({ where: { eventId: id } });
    await tx.eventFoodPlan.createMany({ data: plans.map((p) => ({ ...p, eventId: id })) });
    return view(await tx.event.update({ where: { id }, data: { eventType: type }, include: EVENT_INCLUDE }));
  }, TX_OPTIONS);
}

/** Mark the event as held (only once its date has passed). */
export async function completeEvent(user, id) {
  requireMarquee(user);
  const event = await prisma.$transaction(async (tx) => {
    const e = await loadOwn(tx, user, id);
    if (e.status !== 'PLANNED') throw conflict(`Event is already ${e.status.toLowerCase()}`);
    if (e.date > new Date()) throw conflict('An event can be completed only after it has started');
    await recordTransition(tx, { entity: ENTITY.EVENT, entityId: id, from: 'PLANNED', to: 'COMPLETED', reason: 'Event held', actorUserId: user.id });
    const updated = await tx.event.update({ where: { id }, data: { status: 'COMPLETED' }, include: EVENT_INCLUDE });
    return view(updated);
  }, TX_OPTIONS);
  return event;
}

/**
 * Confirm the actual leftovers after the event. Each leftover becomes a surplus listing
 * (source EVENT), all in one transaction, then the matching engine runs.
 * An empty list is allowed: "no leftovers" still confirms the event.
 * Defaults: prepared at the event time; safe for the category's default hours;
 * collection closes 1 hour before safe-until.
 */
export async function confirmLeftovers(user, id, { leftovers, safetyConfirmed }) {
  requireMarquee(user);
  if (leftovers.length > 0 && safetyConfirmed !== true) throw badRequest('You must confirm the food is safe to eat');
  const now = new Date();
  await warmNgoRoutes(user.organisation); // road distances for the collection gap, before the transaction

  const result = await prisma.$transaction(async (tx) => {
    const e = await loadOwn(tx, user, id);
    if (e.status === 'CONFIRMED') throw conflict('Leftovers for this event are already confirmed');
    if (e.date > now) throw conflict('Leftovers can be confirmed only after the event has started');
    // Same 24-hour window as "Add a donation". "No leftovers" (an empty list) can still
    // close an older event, so it does not stay open forever.
    const problem = leftovers.length > 0 ? leftoverWindowProblem(e, now) : null;
    if (problem) throw conflict(problem);

    // Leftovers cannot be more than the food booked and planned for the event
    const total = leftovers.reduce((t, l) => t + l.quantity, 0);
    const planned = eventEstimate(e).plannedServings;
    if (planned > 0 && total > planned) throw badRequest(`Leftovers (${total} servings) cannot be more than the ${planned} servings planned`);
    // Without a food plan, the guests booked set the limit
    const booked = Math.ceil(e.expectedGuests * (e.servingsPerGuest ?? 1));
    if (planned === 0 && total > booked) throw badRequest(`Leftovers (${total} servings) cannot be more than the ${booked} servings booked for ${e.expectedGuests} guests`);

    const org = await tx.organisation.findUnique({ where: { id: e.organisationId } });

    const listings = [];
    for (const item of leftovers) {
      const category = await tx.foodCategory.findUnique({ where: { id: item.categoryId } });
      if (!category) throw badRequest('Unknown food category');
      const preparedAt = item.preparedAt ?? (e.date < now ? e.date : now);
      const safeUntil = item.safeUntil ?? new Date(preparedAt.getTime() + category.defaultSafeHours * HOUR);
      if (safeUntil <= now) throw badRequest(`${category.name} prepared at the event is no longer safe to donate`);
      // Default Collect by: early enough to reach the nearest NGO and still leave 2 hours to
      // serve (travel + handover buffer, at least 2 hours), but not in the past
      const gap = await collectionGap(tx, org);
      const gapMs = Math.max(timeWindows(category).serveMs, gap.minutes * MIN);
      const collectionDeadline = item.collectionDeadline ?? new Date(Math.max(safeUntil.getTime() - gapMs, Math.min(now.getTime() + 15 * MIN, safeUntil.getTime())));
      const listing = await createListingTx(
        tx,
        user,
        {
          categoryId: item.categoryId,
          description: item.description,
          confirmedQuantity: item.quantity,
          preparedAt,
          safeUntil,
          collectionDeadline,
          address: org.address,
          area: org.area,
          latitude: org.latitude,
          longitude: org.longitude,
          handlingNotes: item.handlingNotes,
          dietaryInfo: item.dietaryInfo,
        },
        { sourceType: 'EVENT', organisationId: e.organisationId, eventId: e.id },
      );
      listings.push(listing);
    }

    const reason = listings.length ? `Leftovers confirmed: ${listings.reduce((s, l) => s + l.confirmedQuantity, 0)} servings listed` : 'No leftovers';
    await recordTransition(tx, { entity: ENTITY.EVENT, entityId: id, from: e.status, to: 'CONFIRMED', reason, actorUserId: user.id });
    const event = await tx.event.update({ where: { id }, data: { status: 'CONFIRMED' }, include: EVENT_INCLUDE });
    return { event: view(event), listingsCreated: listings.length };
  }, TX_OPTIONS);

  if (result.listingsCreated) triggerMatching('event-leftovers');
  return result;
}
