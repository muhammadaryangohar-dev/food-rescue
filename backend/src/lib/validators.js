// Shared input rules (Zod), so every form checks names, phones and licence numbers the
// same way. Messages are plain sentences shown to users.
import { z } from 'zod';

const digitsOf = (v) => String(v ?? '').replace(/\D/g, '');

/** A person's name: letters, spaces and . ' - only (no digits-only or symbol names). */
export const personName = (label = 'Name') =>
  z
    .string()
    .trim()
    .min(2, `${label} is required`)
    .max(100, `${label} is too long`)
    .regex(/^[\p{L}][\p{L}\p{M} .'-]*$/u, `${label} can only contain letters, spaces, dots, apostrophes and hyphens`);

/** An organisation name: must contain at least 2 letters (digits and & , . ( ) are fine). */
export const orgName = (label = 'Organisation name') =>
  z
    .string()
    .trim()
    .min(2, `${label} is required`)
    .max(150, `${label} is too long`)
    .refine((v) => (v.match(/\p{L}/gu) ?? []).length >= 2, `${label} must contain letters`);

// Pakistani numbers: mobile 03XX-XXXXXXX (or +92 3XX...), landline e.g. 051-1234567
const MOBILE = /^(?:\+92|0092|92|0)3\d{9}$/;
const ANY_PK = /^(?:\+92|0092|0)\d{9,10}$/;
const compactPhone = (v) => String(v).replace(/[\s-]/g, '');

/** A Pakistani mobile number (riders, emergency contacts). */
export const pkMobile = (label = 'Phone number') =>
  z
    .string()
    .trim()
    .refine((v) => MOBILE.test(compactPhone(v)), `${label}: enter a Pakistani mobile number, e.g. 0300-1234567`);

/** A Pakistani mobile or landline number (people and organisations). */
export const pkPhone = (label = 'Phone number') =>
  z
    .string()
    .trim()
    .refine((v) => ANY_PK.test(compactPhone(v)) || MOBILE.test(compactPhone(v)), `${label}: enter a Pakistani phone number, e.g. 0300-1234567 or 051-1234567`);

/** Same number? (e.g. a rider's own phone given as the emergency contact) */
export function samePhone(a, b) {
  if (!a || !b) return false;
  const tail = (v) => digitsOf(v).slice(-10); // ignores 0 / +92 / 92 at the start
  return tail(a) === tail(b);
}

/**
 * Pakistani driving licence number. Formats differ by city (e.g. ISB-123456,
 * 35202-1234567-1 in Punjab), so: 5 to 20 letters, digits, - or /, with at least 4 digits.
 * Spaces are removed and letters upper-cased.
 */
export const drivingLicence = z
  .string()
  .transform((v) => v.replace(/\s+/g, '').toUpperCase())
  .refine((v) => /^[A-Z0-9][A-Z0-9/-]{4,19}$/.test(v), 'Driving licence number: 5 to 20 letters, digits, - or /')
  .refine((v) => (v.match(/\d/g) ?? []).length >= 4, 'Driving licence number must contain at least 4 digits');

/** Vehicle registration, e.g. LEB-1234, ICT-AB-123, RIZ 4567. */
export const vehicleRegistration = z
  .string()
  .transform((v) => v.trim().replace(/\s+/g, '-').toUpperCase())
  .refine((v) => /^[A-Z]{1,4}(?:-[A-Z]{1,3})?-?\d{1,5}$/.test(v), 'Vehicle registration: letters then numbers, e.g. LEB-1234');

/** Free text that must say something (not only spaces or dots). */
export const meaningfulText = (label, min = 2, max = 300) =>
  z
    .string()
    .trim()
    .min(min, `${label} is required`)
    .max(max, `${label} is too long (at most ${max} characters)`)
    .refine((v) => /[\p{L}\p{N}]/u.test(v), `${label} must contain words`);

/**
 * A real calendar date "YYYY-MM-DD" (2026-02-31 and 2026-13-45 are refused, instead of
 * rolling over to another day or reaching the database as an invalid date).
 */
export const calendarDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-11-27')
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && d.getUTCFullYear() >= 2020 && d.getUTCFullYear() <= 2100;
  }, 'This is not a real date');

/** A comma-separated list of statuses, each one of `allowed` (e.g. "PROPOSED,ACCEPTED"). */
export const statusList = (allowed) =>
  z
    .string()
    .transform((s) => s.split(',').map((x) => x.trim()).filter(Boolean))
    .refine((xs) => xs.length > 0 && xs.every((x) => allowed.includes(x)), `Status must be one or more of ${allowed.join(', ')}`)
    .transform((xs) => xs.join(','));

/** from <= to and at most maxDays apart (both "YYYY-MM-DD", either may be missing). */
export const rangeCheck = (maxDays = 366) => (q, ctx) => {
  if (!q.from || !q.to) return;
  const days = (new Date(`${q.to}T00:00:00Z`) - new Date(`${q.from}T00:00:00Z`)) / 86_400_000;
  if (days < 0) ctx.addIssue({ code: 'custom', path: ['to'], message: '"To" must be on or after "from"' });
  else if (days > maxDays) ctx.addIssue({ code: 'custom', path: ['to'], message: `Choose at most ${maxDays} days` });
};

// FoodRescue serves Islamabad and Rawalpindi: a map point far outside them is a mistake
// (or a test value) and would break distances. Same box as the map service (lib/geo.js).
export const TWIN_CITIES = { minLat: 33.35, maxLat: 33.9, minLng: 72.7, maxLng: 73.45 };
export const latitude = z.number().min(TWIN_CITIES.minLat, 'This point is outside Islamabad and Rawalpindi').max(TWIN_CITIES.maxLat, 'This point is outside Islamabad and Rawalpindi');
export const longitude = z.number().min(TWIN_CITIES.minLng, 'This point is outside Islamabad and Rawalpindi').max(TWIN_CITIES.maxLng, 'This point is outside Islamabad and Rawalpindi');

/** Latitude and longitude come together or not at all. */
export const pointTogether = (d, ctx) => {
  const has = (x) => x !== undefined && x !== null;
  if (has(d.latitude) !== has(d.longitude)) ctx.addIssue({ code: 'custom', path: ['longitude'], message: 'Give both latitude and longitude (pick the point on the map)' });
};
