// Track A, Prevention (M2, Member 2): menu items, daily food records, forecast,
// potential-surplus warning, prevented food and waste ratio.
//
// Anti-inflation rules (team review: "make sure the prevented-food counter cannot be
// inflated by editing records"):
//   - A plan can only be made for today or a future day, never back-dated.
//   - The forecast is snapshotted into forecastShown when the plan is saved.
//   - The planned quantity and forecastShown never change after that.
//   - Actual figures (prepared, sold, wasted) are entered on or after the day, and lock
//     ACTUALS_EDIT_DAYS days later.
//   - Prevention credit is capped (see forecast.js), and none is given when the forecast was
//     only an estimate (new dish, short history).
//   - Cooking more on the day is an extra batch with a reason; the plan stays as it was.
import { prisma } from '../../lib/prisma.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';
import { pkToday } from '../../lib/time.js';
import { surplusWarning, preventedServings, wasteRatio } from './forecast.js';
import { predictDemand, exceptionIndex, builtInSpecialDays, shortageWarning, walkInDemand } from './demand.js';
import { EXTRA_BATCH_REASONS, reasonText } from '../../lib/reasons.js';

export const PLAN_AHEAD_DAYS = 7;
export const ACTUALS_EDIT_DAYS = 2;
export const BOOK_AHEAD_DAYS = 60;
// A new dish is expected to sell about this share of the restaurant's similar dishes at first
export const NEW_ITEM_SHARE = 0.6;
const DAY_MS = 24 * 3_600_000;

export const toDateOnly = (s) => new Date(`${s}T00:00:00.000Z`);
export const dateLabel = (d) => new Date(d).toISOString().slice(0, 10);

function ownOrgId(user, organisationId) {
  if (user.role === 'ADMIN') {
    if (!organisationId) throw badRequest('Admins must give organisationId');
    return organisationId;
  }
  if (user.role !== 'DONOR' || !user.organisationId) throw forbidden('Only donor businesses keep food records');
  return user.organisationId;
}

function requireRestaurant(user) {
  if (user.role === 'DONOR' && user.donorType !== 'RESTAURANT') {
    throw forbidden('Daily food records and forecasts are for restaurants. Marquees and caterers plan food per event.');
  }
}

/** Prevention credit: none when the forecast shown was only an estimate. */
export const preventedFor = (r) => (r.forecastEstimated ? 0 : preventedServings(r));

/** One record with its derived numbers. */
export function recordView(r) {
  const extra = (r.extraBatches ?? []).reduce((t, b) => t + b.servings, 0);
  return {
    ...r,
    date: dateLabel(r.date),
    warning: surplusWarning(r.planned, r.forecastShown),
    shortageWarning: shortageWarning(r.planned, r.forecastShown),
    extraServings: extra,
    plannedWithExtra: r.planned + extra,
    prevented: preventedFor(r),
    wasteRatio: r.wasted !== null && r.prepared ? wasteRatio(r.wasted, r.prepared) : null,
  };
}

/**
 * Warnings for a plan against its forecast: too much (waste) or too little (running out).
 * When the dish often sold out and nobody recorded the customers turned away, real demand
 * may be higher than the forecast, so the waste warning is softened.
 */
export function planWarnings(planned, f) {
  const warning = surplusWarning(planned, f.forecast);
  if (warning && f.stockouts?.count >= 2 && !f.stockouts.recordedMissed) {
    warning.level = 'LOW';
    warning.message += ` You sold out on ${f.stockouts.count} of the last ${f.stockouts.of} days like this one, so customers you could not serve may make up the difference. Enter "customers turned away" when you run out.`;
  }
  return { warning, shortageWarning: shortageWarning(planned, f.forecast) };
}

// ---------------------------------------------------------------- menu items

export async function listItems(user, { organisationId } = {}) {
  const orgId = ownOrgId(user, organisationId);
  return prisma.foodItem.findMany({ where: { organisationId: orgId }, include: { category: true }, orderBy: { name: 'asc' } });
}

export async function createItem(user, { name, categoryId }) {
  const orgId = ownOrgId(user);
  const category = await prisma.foodCategory.findUnique({ where: { id: categoryId } });
  if (!category) throw badRequest('Unknown food category');
  // Restaurants and marquees have separate category lists (change list item 43)
  const wanted = user.donorType === 'MARQUEE_CATERER' ? 'EVENT' : 'RESTAURANT';
  if (user.role === 'DONOR' && category.scope !== 'ALL' && category.scope !== wanted) {
    throw badRequest(wanted === 'EVENT' ? `${category.name} is a restaurant category. Marquees choose from the event food categories.` : `${category.name} is an event (marquee) category. Choose a restaurant category.`);
  }
  // "Biryani" and "biryani" are the same dish: one history, one forecast
  const exists = await prisma.foodItem.findFirst({ where: { organisationId: orgId, name: { equals: name, mode: 'insensitive' } } });
  if (exists) throw conflict(`You already have a menu item called "${exists.name}"`);
  return prisma.foodItem.create({ data: { organisationId: orgId, name, categoryId }, include: { category: true } });
}

async function loadOwnItem(user, foodItemId) {
  const item = await prisma.foodItem.findUnique({ where: { id: foodItemId }, include: { category: true } });
  if (!item) throw notFound('Menu item');
  if (user.role !== 'ADMIN' && item.organisationId !== user.organisationId) throw forbidden('This menu item is not yours');
  return item;
}

// ---------------------------------------------------------------- forecast

const HISTORY_DAYS = 120;

/** Exception days for a restaurant around a date: its own, platform-wide and built-in. */
async function exceptionsFor(organisationId, from, to) {
  const recorded = await prisma.demandException.findMany({
    where: { date: { gte: from, lte: to }, OR: [{ organisationId }, { organisationId: null }] },
  });
  const years = [...new Set([from.getUTCFullYear(), to.getUTCFullYear()])];
  return exceptionIndex(recorded, years);
}

/** Servings of a booking for one dish: listed dishes, or the guests spread by usual sales. */
export function bookedServings(booking, itemId, shares) {
  const listed = Array.isArray(booking.items) ? booking.items : [];
  if (listed.length) return listed.filter((x) => x.foodItemId === itemId).reduce((t, x) => t + x.servings, 0);
  return Math.round(booking.guests * (shares.get(itemId) ?? 0));
}

/** Each dish's share of the restaurant's usual sales (last 28 days); equal when unknown. */
function salesShares(items, history, date) {
  const since = date.getTime() - 28 * DAY_MS;
  const avgOf = (id) => {
    const xs = history.filter((h) => h.foodItemId === id && h.sold !== null && new Date(h.date).getTime() >= since).map((h) => h.sold);
    return xs.length ? xs.reduce((t, x) => t + x, 0) / xs.length : 0;
  };
  const avgs = new Map(items.map((i) => [i.id, avgOf(i.id)]));
  const total = [...avgs.values()].reduce((t, x) => t + x, 0);
  return new Map(items.map((i) => [i.id, total > 0 ? avgs.get(i.id) / total : 1 / items.length]));
}

/**
 * A dish without enough history (new on the menu): its own few recent days, otherwise
 * NEW_ITEM_SHARE of the restaurant's similar dishes (same category). Marked as an estimate.
 */
function estimateNewItem(item, ownHistory, peers, date) {
  const recent = ownHistory.filter((h) => h.sold !== null && date - new Date(h.date) <= 14 * DAY_MS).map(walkInDemand);
  if (recent.length) {
    return { walkIn: Math.round(recent.reduce((t, r) => t + r.sold, 0) / recent.length), method: 'SHORT_HISTORY', note: `New on the menu: estimated from its ${recent.length} recorded day(s). The forecast improves after 2 weeks of the same weekday.` };
  }
  const similar = peers.filter((p) => p.categoryId === item.categoryId && p.forecast.walkIn !== null);
  if (similar.length) {
    const avgPeer = similar.reduce((t, p) => t + p.forecast.walkIn, 0) / similar.length;
    return { walkIn: Math.round(avgPeer * NEW_ITEM_SHARE), method: 'NEW_ITEM', note: `New dish: estimated at ${Math.round(NEW_ITEM_SHARE * 100)}% of your similar dishes (${similar.map((p) => p.name).join(', ')}). No prevention credit until it has its own history.` };
  }
  return null;
}

/**
 * Forecast for every menu item of a restaurant on a day: Member 2's weekday forecast as the
 * base, adjusted by demand.js, plus bookings, plus an estimate for new dishes.
 * Returns Map<itemId, forecast> (forecast.estimated = true for an estimate).
 */
async function forecastsFor(organisationId, date) {
  const items = await prisma.foodItem.findMany({ where: { organisationId }, include: { category: true }, orderBy: { name: 'asc' } });
  if (!items.length) return { items, forecasts: new Map(), bookings: [] };
  const from = new Date(date.getTime() - HISTORY_DAYS * DAY_MS);
  const [history, bookings] = await Promise.all([
    prisma.dailyFoodRecord.findMany({
      where: { foodItemId: { in: items.map((i) => i.id) }, date: { gte: from, lt: date } },
      select: { foodItemId: true, date: true, sold: true, soldOut: true, missedDemand: true },
    }),
    prisma.booking.findMany({ where: { organisationId, date: { gte: from, lte: date } } }),
  ]);
  const shares = salesShares(items, history, date);
  const bookingsOn = (day) => bookings.filter((b) => dateLabel(b.date) === dateLabel(day));
  const bookedOn = (day, itemId) => bookingsOn(day).reduce((t, b) => t + bookedServings(b, itemId, shares), 0);

  const byItem = new Map(items.map((i) => [i.id, []]));
  for (const h of history) byItem.get(h.foodItemId).push({ ...h, booked: bookedOn(h.date, h.foodItemId) });
  const exceptions = await exceptionsFor(organisationId, from, date);
  const forecasts = new Map(items.map((i) => [i.id, { ...predictDemand(date, byItem.get(i.id), exceptions, i.category?.name, { booked: bookedOn(date, i.id) }), estimated: false }]));

  const peers = items.map((i) => ({ ...i, forecast: forecasts.get(i.id) }));
  for (const i of items) {
    const f = forecasts.get(i.id);
    if (f.forecast !== null) continue;
    const est = estimateNewItem(i, byItem.get(i.id), peers, date);
    if (!est) continue;
    forecasts.set(i.id, { ...f, forecast: est.walkIn + f.booked, walkIn: est.walkIn, baseForecast: est.walkIn, estimated: true, note: [est.note, f.booked ? `${f.booked} booked serving(s) added.` : null].filter(Boolean).join(' '), factors: { method: est.method } });
  }
  return { items, forecasts, bookings: bookingsOn(date) };
}

/** Forecast for every menu item on a date (default: today in Pakistan), with that day's record. */
export async function getForecast(user, { date, organisationId } = {}) {
  requireRestaurant(user);
  const orgId = ownOrgId(user, organisationId);
  const day = date ? toDateOnly(date) : pkToday();
  const { items, forecasts, bookings } = await forecastsFor(orgId, day);
  const todays = (await exceptionsFor(orgId, day, day)).get(dateLabel(day)) ?? [];
  const records = await prisma.dailyFoodRecord.findMany({ where: { foodItemId: { in: items.map((i) => i.id) }, date: day }, include: { extraBatches: true } });
  const recordByItem = new Map(records.map((r) => [r.foodItemId, r]));
  return {
    date: dateLabel(day),
    weekday: day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' }),
    exceptions: todays.map((e) => ({ kind: e.kind, label: e.label })),
    bookings: bookings.map(bookingView),
    items: items.map((item) => {
      const f = forecasts.get(item.id);
      const rec = recordByItem.get(item.id);
      return {
        foodItem: { id: item.id, name: item.name, category: item.category.name },
        forecast: f.forecast,
        baseForecast: f.baseForecast,
        walkIn: f.walkIn,
        booked: f.booked,
        estimated: f.estimated,
        factors: f.factors,
        unusualDays: f.unusualDays ?? [],
        stockouts: f.stockouts ?? null,
        basedOn: f.basedOn.map((b) => ({ ...b, date: dateLabel(b.date) })),
        note: f.note,
        record: rec ? recordView(rec) : null,
      };
    }),
  };
}

// ---------------------------------------------------------------- daily records

/** Save the plan for an item on a day. The forecast shown is stored with it and never changes. */
export async function savePlan(user, { foodItemId, date, planned }) {
  requireRestaurant(user);
  const item = await loadOwnItem(user, foodItemId);
  const day = toDateOnly(date);
  const today = pkToday();
  if (day < today) throw badRequest('Plans cannot be back-dated: plan for today or a future day');
  if (day > new Date(today.getTime() + PLAN_AHEAD_DAYS * DAY_MS)) throw badRequest(`You can plan at most ${PLAN_AHEAD_DAYS} days ahead`);

  const existing = await prisma.dailyFoodRecord.findUnique({ where: { foodItemId_date: { foodItemId, date: day } } });
  if (existing) {
    throw conflict('A plan for this item and day is already saved. The plan and the forecast shown are locked so the prevented-food counter stays honest.', {
      code: 'PLAN_LOCKED',
    });
  }
  const f = (await forecastsFor(item.organisationId, day)).forecasts.get(foodItemId);
  const record = await prisma.dailyFoodRecord.create({ data: { foodItemId, date: day, planned, forecastShown: f.forecast, forecastEstimated: !!f.estimated } });
  return { foodItem: { id: item.id, name: item.name }, forecast: f.forecast, estimated: !!f.estimated, note: f.note, ...planWarnings(planned, f), record: recordView(record) };
}

/** Enter what was actually prepared, sold and wasted (on or after the day). */
export async function saveActuals(user, { foodItemId, date, prepared, sold, wasted, wasteReason, soldOut, missedDemand }) {
  requireRestaurant(user);
  await loadOwnItem(user, foodItemId);
  const day = toDateOnly(date);
  const today = pkToday();
  if (day > today) throw badRequest('Actual figures can only be entered on or after the day');
  if (day < new Date(today.getTime() - ACTUALS_EDIT_DAYS * DAY_MS)) {
    throw conflict(`Records older than ${ACTUALS_EDIT_DAYS} days are locked`, { code: 'RECORD_LOCKED' });
  }
  const record = await prisma.dailyFoodRecord.findUnique({ where: { foodItemId_date: { foodItemId, date: day } } });
  if (!record) throw notFound('Plan for this item and day (save the plan first)');

  const next = {
    prepared: prepared ?? record.prepared,
    sold: sold ?? record.sold,
    wasted: wasted ?? record.wasted,
    soldOut: soldOut ?? record.soldOut,
    wasteReason: wasteReason ?? record.wasteReason,
    missedDemand: missedDemand !== undefined ? missedDemand : record.missedDemand,
  };
  // Customers turned away only make sense when the dish sold out
  if (!next.soldOut) {
    if (missedDemand) throw badRequest('Customers turned away can only be entered when the dish sold out');
    next.missedDemand = null;
  }
  if (next.prepared === null) throw badRequest('Enter how much was prepared');
  if (next.sold !== null && next.sold > next.prepared) throw badRequest('Sold cannot be more than prepared');
  if (next.sold !== null && wasted === undefined && record.wasted === null) next.wasted = next.prepared - next.sold;
  if (next.wasted !== null && next.wasted > next.prepared) throw badRequest('Wasted cannot be more than prepared');
  if (next.sold !== null && next.wasted !== null && next.sold + next.wasted > next.prepared) {
    throw badRequest('Sold plus wasted cannot be more than prepared');
  }
  if (next.soldOut && next.sold !== null && next.prepared !== null && next.sold < next.prepared) {
    throw badRequest(`Sold out means everything was sold: sold (${next.sold}) should equal prepared (${next.prepared}). Untick "sold out" if food was left over.`);
  }
  if (next.soldOut && next.wasted) throw badRequest('A sold-out item cannot also have waste');

  const updated = await prisma.dailyFoodRecord.update({ where: { id: record.id }, data: next, include: { extraBatches: true } });
  return recordView(updated);
}

export async function listRecords(user, { from, to, foodItemId, organisationId } = {}) {
  requireRestaurant(user);
  const orgId = ownOrgId(user, organisationId);
  const end = to ? toDateOnly(to) : pkToday();
  const start = from ? toDateOnly(from) : new Date(end.getTime() - 13 * DAY_MS);
  const records = await prisma.dailyFoodRecord.findMany({
    where: { foodItem: { organisationId: orgId }, ...(foodItemId ? { foodItemId } : {}), date: { gte: start, lte: end } },
    include: { foodItem: { select: { id: true, name: true } }, extraBatches: true },
    orderBy: [{ date: 'desc' }, { foodItemId: 'asc' }],
  });
  return records.map(recordView);
}

/**
 * Servings of this business's food that were DONATED and delivered, per Pakistan day the
 * food was prepared. Leftovers that were rescued are not waste, so they are taken off
 * the "wasted" figure before the waste ratio is calculated.
 */
export async function donatedByDay(db, organisationId, { from, to }) {
  const rows = await db.handoverRecord.findMany({
    where: {
      type: 'DELIVERY',
      task: { allocation: { status: 'DELIVERED', listing: { organisationId, preparedAt: { gte: new Date(from.getTime() - 5 * 3_600_000), lt: new Date(to.getTime() + DAY_MS) } } } },
    },
    select: { quantity: true, task: { select: { allocation: { select: { listing: { select: { preparedAt: true } } } } } } },
  });
  const map = new Map();
  for (const r of rows) {
    const key = dateLabel(pkToday(r.task.allocation.listing.preparedAt));
    map.set(key, (map.get(key) || 0) + r.quantity);
  }
  return map;
}

/** Totals for a restaurant: prepared, sold, wasted, donated, waste ratio, prevented, per item and per week. */
export async function summary(user, { days = 28, organisationId } = {}) {
  requireRestaurant(user);
  const orgId = ownOrgId(user, organisationId);
  const end = pkToday();
  const start = new Date(end.getTime() - (days - 1) * DAY_MS);
  const records = await prisma.dailyFoodRecord.findMany({
    where: { foodItem: { organisationId: orgId }, date: { gte: start, lte: end } },
    include: { foodItem: { select: { id: true, name: true } } },
  });
  return summariseRecords(records, { from: start, to: end, donated: await donatedByDay(prisma, orgId, { from: start, to: end }) });
}

/**
 * wasted = what the restaurant recorded as left over; donated = rescued servings of its
 * food prepared that day; netWasted = wasted - donated (never below 0). The waste ratio
 * uses netWasted, so food that was rescued does not count as waste.
 */
export function summariseRecords(records, { from, to, donated = new Map() }) {
  const totals = { planned: 0, prepared: 0, sold: 0, wasted: 0, prevented: 0, days: 0 };
  const perItem = new Map();
  const perWeek = new Map();
  for (const r of records) {
    const prevented = preventedFor(r);
    const add = (t) => {
      t.planned += r.planned;
      t.prepared += r.prepared ?? 0;
      t.sold += r.sold ?? 0;
      t.wasted += r.wasted ?? 0;
      t.prevented += prevented;
    };
    add(totals);
    const item = perItem.get(r.foodItemId) || { foodItem: r.foodItem, planned: 0, prepared: 0, sold: 0, wasted: 0, prevented: 0 };
    add(item);
    perItem.set(r.foodItemId, item);
    const week = dateLabel(new Date(new Date(r.date).getTime() - ((new Date(r.date).getUTCDay() + 6) % 7) * DAY_MS)); // Monday
    const w = perWeek.get(week) || { weekStarting: week, planned: 0, prepared: 0, sold: 0, wasted: 0, prevented: 0 };
    add(w);
    perWeek.set(week, w);
  }
  const recordDays = new Set(records.map((r) => dateLabel(r.date)));
  totals.days = recordDays.size;
  // Donated servings only count on days that have records (same days as the waste)
  const weekOf = (day) => dateLabel(new Date(toDateOnly(day).getTime() - ((toDateOnly(day).getUTCDay() + 6) % 7) * DAY_MS));
  totals.donated = 0;
  for (const [day, qty] of donated) {
    if (!recordDays.has(day)) continue;
    totals.donated += qty;
    const w = perWeek.get(weekOf(day));
    if (w) w.donated = (w.donated || 0) + qty;
  }
  const withNet = (t) => {
    const netWasted = Math.max(0, t.wasted - (t.donated || 0));
    return { ...t, donated: t.donated || 0, netWasted, wasteRatio: wasteRatio(netWasted, t.prepared) };
  };
  return {
    from: dateLabel(from),
    to: dateLabel(to),
    totals: withNet(totals),
    // Donations cannot be traced to a single menu item, so per-item figures are before donations
    perItem: [...perItem.values()].map((t) => ({ ...t, wasteRatio: wasteRatio(t.wasted, t.prepared) })).sort((a, b) => b.wasted - a.wasted),
    weekly: [...perWeek.values()].map(withNet).sort((a, b) => a.weekStarting.localeCompare(b.weekStarting)),
  };
}

// ---------------------------------------------------------------- exception days (item 55)

/** Exception days in a date range (default: the next 30 days): own, platform-wide and built-in. */
export async function listExceptions(user, { from, to, organisationId } = {}) {
  const orgId = user.role === 'ADMIN' ? organisationId ?? null : ownOrgId(user);
  const start = from ? toDateOnly(from) : pkToday();
  const end = to ? toDateOnly(to) : new Date(start.getTime() + 30 * DAY_MS);
  const recorded = await prisma.demandException.findMany({
    where: { date: { gte: start, lte: end }, ...(orgId ? { OR: [{ organisationId: orgId }, { organisationId: null }] } : {}) },
    orderBy: { date: 'asc' },
  });
  const builtIn = [];
  for (let y = start.getUTCFullYear(); y <= end.getUTCFullYear(); y++) {
    for (const d of builtInSpecialDays(y)) if (d.date >= dateLabel(start) && d.date <= dateLabel(end)) builtIn.push(d);
  }
  return {
    from: dateLabel(start),
    to: dateLabel(end),
    exceptions: [
      ...recorded.map((e) => ({ id: e.id, date: dateLabel(e.date), kind: e.kind, label: e.label, upliftPercent: e.upliftPercent, allRestaurants: e.organisationId === null, builtIn: false })),
      ...builtIn,
    ].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/**
 * Record a day with unusual demand. A restaurant records it for itself; an admin can record
 * it for every restaurant (allRestaurants). The forecast learns its effect over time.
 */
export async function addException(user, { date, kind, label, upliftPercent, allRestaurants = false }) {
  if (allRestaurants && user.role !== 'ADMIN') throw forbidden('Only an administrator can add a day for every restaurant');
  const organisationId = allRestaurants ? null : ownOrgId(user);
  if (organisationId) requireRestaurant(user);
  const day = toDateOnly(date);
  const existing = await prisma.demandException.findFirst({ where: { organisationId, date: day, kind } });
  if (existing) throw conflict(`This day is already recorded as ${kind.toLowerCase().replace('_', ' ')} (${existing.label})`);
  const row = await prisma.demandException.create({ data: { organisationId, date: day, kind, label, upliftPercent: upliftPercent ?? null, createdById: user.id } });
  return { ...row, date: dateLabel(row.date) };
}

export async function removeException(user, id) {
  const row = await prisma.demandException.findUnique({ where: { id } });
  if (!row) throw notFound('Exception day');
  if (user.role !== 'ADMIN' && row.organisationId !== user.organisationId) throw forbidden('This exception day is not yours');
  await prisma.demandException.delete({ where: { id } });
  return { removed: id };
}

// ---------------------------------------------------------------- more customers on the day

/**
 * Cook more than planned on the day (a rush, a group without booking...). The plan and the
 * forecast shown stay locked; the extra is recorded with its reason, so the waste ratio and
 * the Prevented counter stay honest and the forecast can learn from the busy day.
 */
export async function addExtraBatch(user, { foodItemId, date, servings, reasonCode, note }) {
  requireRestaurant(user);
  await loadOwnItem(user, foodItemId);
  const day = toDateOnly(date);
  const today = pkToday();
  if (day > today || day < new Date(today.getTime() - DAY_MS)) throw badRequest('An extra batch is recorded on the day (or the day after, before closing the records)');
  const record = await prisma.dailyFoodRecord.findUnique({ where: { foodItemId_date: { foodItemId, date: day } }, include: { extraBatches: true } });
  if (!record) throw notFound('Plan for this item and day (save the plan first)');
  // The same batch sent twice (a double click), or extra cooking far beyond the day's plan
  const recent = record.extraBatches.find((b) => b.servings === servings && Date.now() - new Date(b.createdAt) < 60_000);
  if (recent) throw conflict('This extra batch was just recorded. Refresh to see it.');
  const limit = 3 * Math.max(record.planned, record.forecastShown ?? 0, 10);
  const already = record.extraBatches.reduce((t, b) => t + b.servings, 0);
  if (already + servings > limit) throw badRequest(`Extra batches can add at most ${limit} servings on top of a plan of ${record.planned} (already ${already}). Check the number.`);
  let text;
  try {
    text = reasonText(EXTRA_BATCH_REASONS, reasonCode, note);
  } catch (err) {
    throw badRequest(err.message);
  }
  await prisma.extraBatch.create({ data: { recordId: record.id, servings, reasonCode, note: note ?? null, createdById: user.id } });
  const updated = await prisma.dailyFoodRecord.findUnique({ where: { id: record.id }, include: { extraBatches: { orderBy: { createdAt: 'asc' } } } });
  return { record: recordView(updated), reason: text };
}

// ---------------------------------------------------------------- bookings (known groups)

function bookingView(b) {
  return { id: b.id, date: dateLabel(b.date), guests: b.guests, label: b.label, items: Array.isArray(b.items) ? b.items : [], createdAt: b.createdAt };
}

export async function listBookings(user, { from, to, organisationId } = {}) {
  requireRestaurant(user);
  const orgId = ownOrgId(user, organisationId);
  const start = from ? toDateOnly(from) : pkToday();
  const end = to ? toDateOnly(to) : new Date(start.getTime() + 30 * DAY_MS);
  const rows = await prisma.booking.findMany({ where: { organisationId: orgId, date: { gte: start, lte: end } }, orderBy: [{ date: 'asc' }, { id: 'asc' }] });
  return { from: dateLabel(start), to: dateLabel(end), bookings: rows.map(bookingView) };
}

/** A known group for a day. items (optional): which dishes and how many servings. */
export async function addBooking(user, { date, guests, label, items = [] }) {
  requireRestaurant(user);
  const orgId = ownOrgId(user);
  const day = toDateOnly(date);
  const today = pkToday();
  if (day < today) throw badRequest('A booking is for today or a later day');
  if (day > new Date(today.getTime() + BOOK_AHEAD_DAYS * DAY_MS)) throw badRequest(`Bookings can be entered at most ${BOOK_AHEAD_DAYS} days ahead`);
  // Each guest eats a few servings at most (rice, curry, bread): more is a typing mistake
  const listed = items.reduce((t, x) => t + x.servings, 0);
  if (listed > guests * 3) throw badRequest(`${listed} servings for ${guests} guests is more than 3 per guest. Check the numbers.`);
  const twin = await prisma.booking.findFirst({ where: { organisationId: orgId, date: day, label: { equals: label, mode: 'insensitive' } } });
  if (twin) throw conflict(`"${twin.label}" is already booked for that day`);
  if (items.length) {
    const ids = [...new Set(items.map((x) => x.foodItemId))];
    if (ids.length !== items.length) throw badRequest('List each dish once');
    const own = await prisma.foodItem.count({ where: { id: { in: ids }, organisationId: orgId } });
    if (own !== ids.length) throw badRequest('Choose dishes from your own menu');
  }
  const row = await prisma.booking.create({ data: { organisationId: orgId, date: day, guests, label, items: items.length ? items : undefined, createdById: user.id } });
  // A plan already saved for that day does not change (it is locked); say so
  const planned = await prisma.dailyFoodRecord.count({ where: { date: day, foodItem: { organisationId: orgId } } });
  return { booking: bookingView(row), note: planned ? 'Plans already saved for this day stay as they are: add an extra batch on the day if needed.' : null };
}

export async function removeBooking(user, id) {
  requireRestaurant(user);
  const row = await prisma.booking.findUnique({ where: { id } });
  if (!row) throw notFound('Booking');
  if (user.role !== 'ADMIN' && row.organisationId !== user.organisationId) throw forbidden('This booking is not yours');
  if (row.date < pkToday()) throw conflict('Past bookings are kept: they explain the busy day in the history');
  await prisma.booking.delete({ where: { id } });
  return { removed: id };
}
