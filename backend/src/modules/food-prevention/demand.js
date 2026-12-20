// Demand prediction factors (change list items 51-55, decided 2026-12-13). Pure functions,
// no database, so they are easy to test and explain in the viva.
//
// Member 2's weekday forecast (forecast.js) stays the BASE. On top of it:
//   1. Exception days (item 55): days when restaurants get more (or fewer) customers, e.g.
//      Father's Day, Eid, 14 August, a good-weather day. They are recorded with their dates
//      (DemandException rows, plus the built-in special days below). They are LEFT OUT of
//      the normal history (they would inflate an ordinary day), and when one falls on the
//      forecast day the forecast is raised by what that kind of day did in the past:
//      learned uplift = average of (sold that day / normal forecast for that day). With no
//      past example yet, the manual estimate or a default is used.
//   2. Weekday versus weekend (item 51): the base already compares like with like (same
//      weekday). With too little weekday history, the average of recent days of the same
//      type (weekday or weekend) is used instead. The weekend/weekday ratio is shown.
//   3. Seasons and weather (item 52): a season factor = average sales in the forecast day's
//      season / average sales in the season the base weeks came from (only with enough
//      history). Weather is recorded as GOOD_WEATHER / BAD_WEATHER exception days.
//   4. Special days and events (item 53): SPECIAL_DAY and LOCAL_EVENT exception days.
//   5. Bakery (item 54): bakery goods keep for a day and sell steadily, so their forecast
//      blends the weekday base 50/50 with the average of the last 7 ordinary days.
//
// When the number of customers changes (added 2026-12-20):
//   6. Sold-out days: what was sold is less than the demand. With "customers turned away"
//      (missedDemand) the demand is sold + missed; without it, sold + SOLD_OUT_BOOST. Running
//      out often on this weekday is reported (stockouts).
//   7. Unusual days: a day far above or below its neighbours (same weekday, 4 weeks either
//      side) that is not a recorded exception is left out and listed, so the restaurant can
//      say what it was. One surprise rush no longer raises the next 4 weeks.
//   8. Trend: the base averages the last 4 weeks, so it lags about 2 weeks behind a business
//      that is growing or shrinking. Trend = recent 14 days / the 14 days before (same
//      weekdays compared), applied when it is at least 6% and capped at 0.7..1.5.
//   9. Limits: all exception increases together are capped at +100% / -70%.
//  10. Ramadan is a built-in period (its own kind, so its effect is learned after a few days).
//  11. Bookings (known groups) are added on top; booked servings are taken out of the history
//      so a past booking does not look like walk-in demand.
//  12. New dishes: see food.service.js (estimate from the restaurant's similar dishes).
import { weekdayForecast } from './forecast.js';

const DAY_MS = 24 * 3_600_000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));

export const DEFAULT_UPLIFT = { SPECIAL_DAY: 25, GOOD_WEATHER: 15, BAD_WEATHER: -15, LOCAL_EVENT: 20, RAMADAN: -10, OTHER: 0 };
// Sold out without a "turned away" count: assume this much more demand
export const SOLD_OUT_BOOST = 0.15;
// Unusual day: above HIGH or below LOW times the typical value of its neighbours
export const UNUSUAL_HIGH = 1.6;
export const UNUSUAL_LOW = 0.5;
export const TREND_MIN = 0.06;
export const TREND_LIMITS = [0.7, 1.5];
// Exception days together: at most double, at least 30% of normal
export const UPLIFT_LIMITS = [0.3, 2];
// Shortage warning: plan this much below the forecast (in %)
export const SHORTAGE_LOW = 10;
export const SHORTAGE_HIGH = 25;
export const BAKERY_CATEGORY = 'Bread and bakery';

// Pakistan: weekend = Saturday and Sunday (restaurants are busiest then)
export const isWeekend = (date) => [0, 6].includes(new Date(date).getUTCDay());

/** Pakistan seasons by month. */
export function seasonOf(date) {
  const m = new Date(date).getUTCMonth() + 1;
  if (m === 12 || m <= 2) return 'WINTER';
  if (m <= 4) return 'SPRING';
  if (m <= 6) return 'SUMMER';
  if (m <= 9) return 'MONSOON';
  return 'AUTUMN';
}

function nthWeekday(year, month, weekday, n) {
  const first = utc(year, month, 1);
  const offset = (weekday - first.getUTCDay() + 7) % 7;
  return utc(year, month, 1 + offset + (n - 1) * 7);
}

// Eid dates depend on the moon; these are the expected dates (an admin can record the
// exact day as an exception if it differs)
const EID_DATES = {
  2025: [['2025-03-31', 'Eid ul Fitr'], ['2025-06-07', 'Eid ul Adha']],
  2026: [['2026-03-20', 'Eid ul Fitr'], ['2026-05-27', 'Eid ul Adha']],
  2027: [['2027-03-10', 'Eid ul Fitr'], ['2027-05-17', 'Eid ul Adha']],
};

// Expected Ramadan dates in Pakistan (moon-dependent; the day before Eid ul Fitr is the last)
const RAMADAN_DATES = {
  2025: ['2025-03-02', '2025-03-30'],
  2026: ['2026-02-19', '2026-03-19'],
  2027: ['2027-02-09', '2027-03-09'],
};

/** Built-in special days of a year: [{ date, kind, label, upliftPercent }] */
export function builtInSpecialDays(year) {
  const days = [
    [utc(year, 0, 1), "New Year's Day", 20],
    [utc(year, 1, 14), "Valentine's Day", 15],
    [utc(year, 2, 23), 'Pakistan Day', 20],
    [nthWeekday(year, 4, 0, 2), "Mother's Day", 25],
    [nthWeekday(year, 5, 0, 3), "Father's Day", 25],
    [utc(year, 7, 14), 'Independence Day', 25],
    [utc(year, 11, 25), 'Quaid Day', 20],
  ].map(([date, label, upliftPercent]) => ({ date: iso(date), kind: 'SPECIAL_DAY', label, upliftPercent, builtIn: true }));
  // Ramadan: a month of changed habits (lunch drops, iftar and sehri rise)
  const ramadan = RAMADAN_DATES[year];
  if (ramadan) {
    for (let t = new Date(`${ramadan[0]}T00:00:00Z`).getTime(); t <= new Date(`${ramadan[1]}T00:00:00Z`).getTime(); t += DAY_MS) {
      days.push({ date: iso(t), kind: 'RAMADAN', label: 'Ramadan', upliftPercent: DEFAULT_UPLIFT.RAMADAN, builtIn: true });
    }
  }
  for (const [date, label] of EID_DATES[year] ?? []) {
    // Day 1 many restaurants close; days 2 and 3 are very busy
    for (const add of [1, 2]) days.push({ date: iso(new Date(new Date(`${date}T00:00:00Z`).getTime() + add * DAY_MS)), kind: 'SPECIAL_DAY', label: `${label} (day ${add + 1})`, upliftPercent: 30, builtIn: true });
  }
  return days;
}

/** Exceptions (recorded + built-in) indexed by date: Map<'YYYY-MM-DD', [{ kind, label, upliftPercent }]> */
export function exceptionIndex(recorded, years) {
  const map = new Map();
  const add = (e) => {
    const key = iso(e.date);
    if (!map.has(key)) map.set(key, []);
    // A recorded row of the same kind replaces the built-in one for that day
    const list = map.get(key);
    const same = list.findIndex((x) => x.kind === e.kind && x.builtIn);
    if (same >= 0 && !e.builtIn) list.splice(same, 1);
    if (!(e.builtIn && list.some((x) => x.kind === e.kind))) list.push(e);
  };
  for (const y of years) for (const e of builtInSpecialDays(y)) add(e);
  for (const e of recorded) add({ date: e.date, kind: e.kind, label: e.label, upliftPercent: e.upliftPercent, builtIn: false });
  return map;
}

const avg = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const median = (xs) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const weekdayName = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });

/**
 * Walk-in demand of a past day: what was sold minus booked servings; a sold-out day adds the
 * customers turned away (or SOLD_OUT_BOOST when that was not recorded, and stays marked
 * soldOut so the base can still leave it out).
 */
export function walkInDemand(r) {
  const booked = r.booked ?? 0;
  if (!r.soldOut) return { sold: Math.max(0, r.sold - booked), soldOut: false };
  if (r.missedDemand !== null && r.missedDemand !== undefined) return { sold: Math.max(0, r.sold + r.missedDemand - booked), soldOut: false };
  return { sold: Math.max(0, Math.round(r.sold * (1 + SOLD_OUT_BOOST)) - booked), soldOut: true };
}

/**
 * Days far from their neighbours (same weekday, up to 4 weeks either side, at least 3 of
 * them): [{ date, sold, typical }]. A day only counts as unusual when the days around it
 * (3 days either side) look normal: one odd day is a surprise, but when the whole week is
 * high or low the business itself changed (that is the trend, not an unusual day).
 * Sold-out days are never unusual (they understate).
 */
export function unusualDays(days) {
  const typicalOf = (r) => {
    const t = new Date(r.date).getTime();
    const near = days.filter((o) => o !== r && !o.soldOut && new Date(o.date).getUTCDay() === new Date(r.date).getUTCDay() && Math.abs(new Date(o.date).getTime() - t) <= 28 * DAY_MS).map((o) => o.sold);
    return near.length >= 3 ? median(near) : null;
  };
  const ratio = new Map();
  for (const r of days) {
    if (r.soldOut) continue;
    const typical = typicalOf(r);
    if (typical > 0) ratio.set(r, { typical, value: r.sold / typical });
  }
  const out = [];
  for (const [r, { typical, value }] of ratio) {
    if (value <= UNUSUAL_HIGH && value >= UNUSUAL_LOW) continue;
    const t = new Date(r.date).getTime();
    const around = [...ratio].filter(([o]) => o !== r && Math.abs(new Date(o.date).getTime() - t) <= 3 * DAY_MS).map(([, x]) => x.value);
    const aroundNormal = around.length === 0 || (median(around) > 0.8 && median(around) < 1.25);
    if (aroundNormal) out.push({ date: iso(r.date), sold: r.sold, typical: Math.round(typical) });
  }
  return out.sort((x, y) => x.date.localeCompare(y.date));
}

/** Recent 14 days against the 14 before, weekday by weekday: the ratio, or null. */
export function trendRatio(day, days) {
  const ratios = [];
  for (let wd = 0; wd < 7; wd++) {
    const pick = (fromDays, toDays) => days.filter((r) => {
      const age = (day - new Date(r.date)) / DAY_MS;
      return !r.soldOut && new Date(r.date).getUTCDay() === wd && age >= fromDays && age <= toDays;
    }).map((r) => r.sold);
    const recent = avg(pick(1, 14));
    const before = avg(pick(15, 28));
    if (recent !== null && before) ratios.push(recent / before);
  }
  return ratios.length >= 4 ? avg(ratios) : null;
}

/** Warning when the plan is well BELOW the forecast: the restaurant may run out. */
export function shortageWarning(planned, forecast) {
  if (forecast === null || forecast === undefined || planned === null || planned === undefined || planned >= forecast || forecast <= 0) return null;
  const short = forecast - planned;
  const pct = Math.round((short / forecast) * 100);
  if (pct < SHORTAGE_LOW) return null;
  return {
    shortBy: short,
    percentBelowForecast: pct,
    level: pct >= SHORTAGE_HIGH ? 'HIGH' : 'LOW',
    message: `You plan ${planned} but about ${forecast} servings are expected: you may run out about ${short} servings early. Cook closer to ${forecast}, or add an extra batch if it gets busy.`,
  };
}

/**
 * Forecast for one item on one day.
 * history: [{ date, sold, soldOut, missedDemand?, booked? }] for the last ~120 days before `date`
 * exceptions: Map from exceptionIndex()
 * category: the item's category name
 * booked: servings already booked for this item on `date` (added on top)
 */
export function predictDemand(date, history, exceptions, category, { booked = 0 } = {}) {
  const day = new Date(date);
  const known = history.filter((r) => r.sold !== null && r.sold !== undefined);
  // Walk-in demand per day (sold-out and booked days corrected)
  const demand = known.map((r) => ({ date: r.date, ...walkInDemand(r), wasSoldOut: !!r.soldOut }));
  const notExceptional = demand.filter((r) => !exceptions.has(iso(r.date)));
  const unusual = unusualDays(notExceptional);
  const unusualSet = new Set(unusual.map((u) => u.date));
  const ordinary = notExceptional.filter((r) => !unusualSet.has(iso(r.date)));
  const skippedExceptions = known.length - notExceptional.length;

  // 1. Base: Member 2's weekday forecast on ordinary days only
  const base = weekdayForecast(day, ordinary);
  let forecast = base.forecast;
  const notes = [base.note].filter(Boolean);
  let method = 'WEEKDAY';

  // 2. Weekday vs weekend: fallback to recent days of the same type
  const recent = ordinary.filter((r) => day - new Date(r.date) <= 28 * DAY_MS && !r.soldOut);
  const weekendAvg = avg(recent.filter((r) => isWeekend(r.date)).map((r) => r.sold));
  const weekdayAvg = avg(recent.filter((r) => !isWeekend(r.date)).map((r) => r.sold));
  if (forecast === null) {
    const same = recent.filter((r) => isWeekend(r.date) === isWeekend(day)).map((r) => r.sold);
    if (same.length >= 3) {
      forecast = Math.round(avg(same));
      method = 'DAY_TYPE';
      notes.push(`Not enough ${weekdayName(day)} history: used the average of recent ${isWeekend(day) ? 'weekend' : 'weekday'} days.`);
    }
  }
  if (forecast === null) {
    return { forecast: null, baseForecast: null, walkIn: null, booked, basedOn: base.basedOn, note: notes.join(' ') || base.note, factors: null, unusualDays: unusual, stockouts: null };
  }

  // 8. Trend: the base lags about 2 weeks behind a growing or shrinking business
  let trendFactor = 1;
  const ratio = trendRatio(day, ordinary);
  if (ratio !== null && Math.abs(ratio - 1) >= TREND_MIN) {
    trendFactor = Math.round(clamp(ratio, TREND_LIMITS) * 100) / 100;
    forecast = Math.round(forecast * trendFactor);
    notes.push(`Customers are ${trendFactor > 1 ? 'increasing' : 'decreasing'}: the last 2 weeks were ${Math.round(Math.abs(ratio - 1) * 100)}% ${ratio > 1 ? 'above' : 'below'} the 2 weeks before${ratio !== trendFactor ? ' (limited)' : ''}.`);
  }

  // 5. Bakery: blend with the last 7 ordinary days
  let bakeryBlend = null;
  if (category === BAKERY_CATEGORY) {
    const last7 = ordinary.filter((r) => day - new Date(r.date) <= 7 * DAY_MS).map((r) => r.sold);
    if (last7.length >= 3) {
      bakeryBlend = Math.round(avg(last7));
      forecast = Math.round(0.5 * forecast + 0.5 * bakeryBlend);
      notes.push('Bakery item: blended with the last 7 days because baked goods keep a day and sell steadily.');
    }
  }
  const baseForecast = forecast;

  // 3. Season factor (needs history in both seasons)
  let seasonFactor = 1;
  const usedDates = base.basedOn.filter((b) => b.used).map((b) => b.date);
  const baseSeason = usedDates.length ? seasonOf(usedDates[0]) : seasonOf(new Date(day.getTime() - 7 * DAY_MS));
  const targetSeason = seasonOf(day);
  if (baseSeason !== targetSeason) {
    const inSeason = (s) => ordinary.filter((r) => seasonOf(r.date) === s).map((r) => r.sold);
    const a = inSeason(targetSeason);
    const b = inSeason(baseSeason);
    if (a.length >= 14 && b.length >= 14 && avg(b) > 0) {
      seasonFactor = Math.round((avg(a) / avg(b)) * 100) / 100;
      notes.push(`Season changes from ${baseSeason.toLowerCase()} to ${targetSeason.toLowerCase()}: sales then were ${Math.round(seasonFactor * 100)}% of now.`);
    }
  }

  // 1 + 4 + 10. Exception days on the forecast day: learned uplift per kind, capped
  const today = exceptions.get(iso(day)) ?? [];
  const applied = today.map((e) => {
    const past = demand.filter((r) => (exceptions.get(iso(r.date)) ?? []).some((x) => x.kind === e.kind));
    const ratios = [];
    for (const p of past) {
      const normal = weekdayForecast(new Date(p.date), ordinary.filter((r) => new Date(r.date) < new Date(p.date))).forecast;
      if (normal) ratios.push(p.sold / normal);
    }
    const learned = ratios.length ? Math.round(clamp((avg(ratios) - 1) * 100, [-70, 150])) : null;
    const pct = learned ?? e.upliftPercent ?? DEFAULT_UPLIFT[e.kind] ?? 0;
    return { kind: e.kind, label: e.label, upliftPercent: pct, source: learned !== null ? `learned from ${ratios.length} past day(s)` : e.upliftPercent != null ? 'estimate' : 'default' };
  });
  const rawUplift = applied.reduce((f, e) => f * (1 + e.upliftPercent / 100), 1);
  const upliftFactor = clamp(rawUplift, UPLIFT_LIMITS);
  if (applied.length) {
    const pct = Math.round((upliftFactor - 1) * 100);
    notes.push(`${applied.map((e) => e.label).join(', ')}: expect ${Math.abs(pct)}% ${pct >= 0 ? 'more' : 'fewer'} customers (${applied.map((e) => e.source).join('; ')})${upliftFactor !== rawUplift ? ', limited to a realistic range' : ''}.`);
  }
  if (skippedExceptions) notes.push(`${skippedExceptions} exception day(s) left out of the normal history.`);
  if (unusual.length) notes.push(`${unusual.length} unusual day(s) left out: ${unusual.map((u) => `${u.date} (${u.sold} instead of about ${u.typical})`).join(', ')}. Record what happened as an exception day so the forecast can learn from it.`);

  // 6. Running out often on this weekday
  const sameWeekday = known.filter((r) => new Date(r.date).getUTCDay() === day.getUTCDay() && day - new Date(r.date) <= 28 * DAY_MS);
  const ranOut = sameWeekday.filter((r) => r.soldOut).length;
  const stockouts = sameWeekday.length ? { count: ranOut, of: sameWeekday.length, recordedMissed: sameWeekday.some((r) => r.soldOut && r.missedDemand != null) } : null;
  if (ranOut >= 2) notes.push(`Sold out on ${ranOut} of the last ${sameWeekday.length} ${weekdayName(day)}s: the forecast adds the customers you could not serve${stockouts.recordedMissed ? '' : ' (an estimate; enter "customers turned away" when you run out)'}.`);

  // 11. Bookings on top (not affected by weather or special days)
  const walkIn = Math.max(0, Math.round(baseForecast * seasonFactor * upliftFactor));
  if (booked) notes.push(`${booked} booked serving(s) added.`);

  return {
    forecast: walkIn + booked,
    baseForecast,
    walkIn,
    booked,
    basedOn: base.basedOn,
    note: notes.join(' ') || null,
    unusualDays: unusual,
    stockouts,
    factors: {
      method,
      dayType: isWeekend(day) ? 'WEEKEND' : 'WEEKDAY',
      weekendVsWeekday: weekendAvg && weekdayAvg ? Math.round((weekendAvg / weekdayAvg) * 100) / 100 : null,
      season: targetSeason,
      seasonFactor,
      trendFactor,
      exceptions: applied,
      upliftLimited: upliftFactor !== rawUplift,
      bakeryBlend,
    },
  };
}
