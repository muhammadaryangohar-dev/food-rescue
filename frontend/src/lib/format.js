// All times are stored in UTC by the API. FoodRescue's "day" is a Pakistan day
// (UTC+5, no daylight saving), so everything is shown and entered in Pakistan time.
const TZ = 'Asia/Karachi';
const PK_OFFSET_MS = 5 * 3_600_000;

const fmt = (options) => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, ...options });
const DATE_TIME = fmt({ day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
const DATE = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
const TIME = fmt({ hour: 'numeric', minute: '2-digit', hour12: true });
const DATE_ONLY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });
const DAY_SHORT = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });

const valid = (v) => v !== null && v !== undefined && v !== '' && !Number.isNaN(new Date(v).getTime());

export const dateTime = (v) => (valid(v) ? DATE_TIME.format(new Date(v)) : '-');
export const date = (v) => (valid(v) ? DATE.format(new Date(v)) : '-');
export const time = (v) => (valid(v) ? TIME.format(new Date(v)) : '-');
/** For date-only values such as a licence expiry or a food record's day. */
export const dateOnly = (v) => (valid(v) ? DATE_ONLY.format(new Date(v)) : '-');
export const dayShort = (v) => (valid(v) ? DAY_SHORT.format(new Date(v)) : '');

/** Today's Pakistan date as YYYY-MM-DD, optionally shifted by whole days. */
export function pkDate(offsetDays = 0, now = new Date()) {
  return new Date(now.getTime() + PK_OFFSET_MS + offsetDays * 86_400_000).toISOString().slice(0, 10);
}

/** Value for <input type="datetime-local">, expressed in Pakistan time. */
export function toLocalInput(v = new Date()) {
  return new Date(new Date(v).getTime() + PK_OFFSET_MS).toISOString().slice(0, 16);
}

/** A datetime-local value (Pakistan time) back to an ISO UTC string. */
export function fromLocalInput(value) {
  if (!value) return undefined;
  const d = new Date(`${value}:00+05:00`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

export const num = (n) => (n === null || n === undefined ? '-' : new Intl.NumberFormat('en-GB').format(n));
export const percent = (ratio, digits = 0) => (ratio === null || ratio === undefined ? '-' : `${(ratio * 100).toFixed(digits)}%`);
export const plural = (n, word, many = `${word}s`) => `${num(n)} ${n === 1 ? word : many}`;
export const servings = (n) => plural(n, 'serving');
export const km = (n) => (n === null || n === undefined ? '-' : `${n} km`);

/** "in 24 min", "3 h left", "5 min ago". */
export function relative(v, now = Date.now()) {
  if (!valid(v)) return '-';
  const diff = new Date(v).getTime() - now;
  const abs = Math.abs(diff);
  const text =
    abs < 3_600_000 ? `${Math.max(1, Math.round(abs / 60_000))} min`
    : abs < 172_800_000 ? `${Math.round(abs / 3_600_000)} h`
    : `${Math.round(abs / 86_400_000)} days`;
  return diff >= 0 ? `in ${text}` : `${text} ago`;
}

export function hoursLeftText(hoursLeft) {
  if (hoursLeft === null || hoursLeft === undefined) return '';
  if (hoursLeft <= 0) return 'Past safe time';
  if (hoursLeft < 1) return `${Math.max(1, Math.round(hoursLeft * 60))} min safe`;
  return `${hoursLeft < 10 ? hoursLeft : Math.round(hoursLeft)} h safe`;
}

export const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? 'am' : 'pm'}`;
