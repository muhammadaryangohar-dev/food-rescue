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
import { weekdayForecast } from './forecast.js';

const DAY_MS = 24 * 3_600_000;
const iso = (d) => new Date(d).toISOString().slice(0, 10);
const utc = (y, m, d) => new Date(Date.UTC(y, m, d));

export const DEFAULT_UPLIFT = { SPECIAL_DAY: 25, GOOD_WEATHER: 15, BAD_WEATHER: -15, LOCAL_EVENT: 20, OTHER: 0 };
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

/**
 * Forecast for one item on one day.
 * history: [{ date, sold, soldOut }] for the last ~120 days before `date`
 * exceptions: Map from exceptionIndex()
 * category: the item's category name
 */
export function predictDemand(date, history, exceptions, category) {
  const day = new Date(date);
  const ordinary = history.filter((r) => r.sold !== null && r.sold !== undefined && !exceptions.has(iso(r.date)));
  const skippedExceptions = history.filter((r) => exceptions.has(iso(r.date))).length;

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
      notes.push(`Not enough ${day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })} history: used the average of recent ${isWeekend(day) ? 'weekend' : 'weekday'} days.`);
    }
  }
  if (forecast === null) return { forecast: null, baseForecast: null, basedOn: base.basedOn, note: notes.join(' ') || base.note, factors: null };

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

  // 1 + 4. Exception days on the forecast day: learned uplift per kind
  const today = exceptions.get(iso(day)) ?? [];
  const applied = today.map((e) => {
    const past = history.filter((r) => r.sold !== null && r.sold !== undefined && (exceptions.get(iso(r.date)) ?? []).some((x) => x.kind === e.kind));
    const ratios = [];
    for (const p of past) {
      const normal = weekdayForecast(new Date(p.date), ordinary.filter((r) => new Date(r.date) < new Date(p.date))).forecast;
      if (normal) ratios.push(p.sold / normal);
    }
    const learned = ratios.length ? Math.round((avg(ratios) - 1) * 100) : null;
    const pct = learned ?? e.upliftPercent ?? DEFAULT_UPLIFT[e.kind] ?? 0;
    return { kind: e.kind, label: e.label, upliftPercent: pct, source: learned !== null ? `learned from ${ratios.length} past day(s)` : e.upliftPercent != null ? 'estimate' : 'default' };
  });
  const upliftFactor = applied.reduce((f, e) => f * (1 + e.upliftPercent / 100), 1);
  if (applied.length) notes.push(`${applied.map((e) => e.label).join(', ')}: expect ${Math.round((upliftFactor - 1) * 100)}% more customers (${applied.map((e) => e.source).join('; ')}).`);
  if (skippedExceptions) notes.push(`${skippedExceptions} exception day(s) left out of the normal history.`);

  return {
    forecast: Math.max(0, Math.round(baseForecast * seasonFactor * upliftFactor)),
    baseForecast,
    basedOn: base.basedOn,
    note: notes.join(' ') || null,
    factors: {
      method,
      dayType: isWeekend(day) ? 'WEEKEND' : 'WEEKDAY',
      weekendVsWeekday: weekendAvg && weekdayAvg ? Math.round((weekendAvg / weekdayAvg) * 100) / 100 : null,
      season: targetSeason,
      seasonFactor,
      exceptions: applied,
      bakeryBlend,
    },
  };
}
