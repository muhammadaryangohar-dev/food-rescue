// Client-side checks that mirror backend/src/lib/validators.js, so people see the problem
// next to the field before sending the form. The server checks everything again.

const compact = (v) => String(v ?? '').trim().replace(/[\s-]/g, '');
const digits = (v) => String(v ?? '').replace(/\D/g, '');

export const isEmail = (v) => /^\S+@\S+\.\S+$/.test((v ?? '').trim()) && (v ?? '').trim().length <= 254;
/** Pakistani mobile: 0300-1234567 or +92 300 1234567. */
export const isMobile = (v) => /^(?:\+92|0092|92|0)3\d{9}$/.test(compact(v));
/** Pakistani mobile or landline (e.g. 051-1234567). */
export const isPkPhone = (v) => isMobile(v) || /^(?:\+92|0092|0)\d{9,10}$/.test(compact(v));
export const samePhone = (a, b) => !!a && !!b && digits(a).slice(-10) === digits(b).slice(-10);

export const isPersonName = (v) => {
  const t = (v ?? '').trim();
  return t.length >= 2 && t.length <= 100 && /^[\p{L}][\p{L}\p{M} .'-]*$/u.test(t);
};
export const isOrgName = (v) => {
  const t = (v ?? '').trim();
  return t.length >= 2 && t.length <= 150 && (t.match(/\p{L}/gu) ?? []).length >= 2;
};
export const isCnic = (v) => /^\d{5}-?\d{7}-?\d$/.test((v ?? '').trim());
export const isDrivingLicence = (v) => {
  const t = String(v ?? '').replace(/\s+/g, '').toUpperCase();
  return /^[A-Z0-9][A-Z0-9/-]{4,19}$/.test(t) && (t.match(/\d/g) ?? []).length >= 4;
};
export const isVehicleRegistration = (v) => /^[A-Z]{1,4}(?:-[A-Z]{1,3})?-?\d{1,5}$/.test(String(v ?? '').trim().replace(/\s+/g, '-').toUpperCase());
/** A whole number between min and max (inclusive); '' is not one. */
export const isWhole = (v, min = 0, max = 100000) => v !== '' && v !== null && v !== undefined && Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;
/** Text that says something (not only spaces or dots). */
export const hasWords = (v, min = 2) => (v ?? '').trim().length >= min && /[\p{L}\p{N}]/u.test(v ?? '');

export const MESSAGES = {
  personName: 'Use letters only (spaces, dots, apostrophes and hyphens are fine)',
  orgName: 'The name must contain letters',
  mobile: 'Enter a Pakistani mobile number, e.g. 0300-1234567',
  phone: 'Enter a Pakistani phone number, e.g. 0300-1234567 or 051-1234567',
  cnic: 'Enter the 13-digit CNIC, e.g. 12345-1234567-1',
  drivingLicence: 'Driving licence number: 5 to 20 letters, digits, - or /, with at least 4 digits',
  vehicleRegistration: 'Registration: letters then numbers, e.g. LEB-1234',
};
