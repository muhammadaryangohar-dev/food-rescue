import { z } from 'zod';
import { pkToday } from '../../lib/time.js';
import { normaliseAuthority, AUTHORITIES, AUTHORITY_FOR_CITY, cityOfArea } from '../../lib/access.js';
import { VEHICLES } from '../../lib/riders.js';
import { personName, orgName, pkPhone, pkMobile, drivingLicence, vehicleRegistration, samePhone, latitude, longitude, pointTogether } from '../../lib/validators.js';

const email = z.string().trim().toLowerCase().max(254, 'This email address is too long').email('Enter a valid email address');
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(72, 'Password is too long')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/[0-9]/, 'Password must contain a number');
// Pakistani numbers only (mobile or landline); riders and emergency contacts need a mobile
const phone = pkPhone();
// Map points inside Islamabad and Rawalpindi only (lib/validators.js)
const lat = latitude;
const lng = longitude;

const location = {
  address: z.string().trim().min(3, 'Address is required').max(300),
  area: z.string().trim().min(2, 'Area is required').max(100),
  latitude: lat.optional().nullable(),
  longitude: lng.optional().nullable(),
};

const organisation = z.object({
  name: orgName(),
  ...location,
  contactPhone: phone.optional(),
  contactEmail: email.optional(),
});

// Food licence of a donor business (restaurant, marquee, caterer, event venue).
// Since 2026-12-13 the business uploads its food authority certificate after signing up
// (POST /api/documents) and the details are read from the scan, so the typed number is
// optional. The authority must be the one for the business's city.
const authority = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const a = normaliseAuthority(v);
    if (!a) ctx.addIssue({ code: 'custom', message: `Choose ${AUTHORITIES.join(' or ')}` });
    return a;
  });
const licence = {
  licenceNumber: z.string().trim().min(3, 'Food licence number is too short').max(50).optional(),
  licenceAuthority: authority.optional(),
  licenceExpiresOn: z.coerce.date().refine((d) => d <= new Date(Date.now() + 10 * 366 * 86_400_000), 'Check the expiry date: food licences run for a few years, not decades').optional(),
};
// 13 digits; a real CNIC never starts with 0 and is not one digit repeated
const cnicInput = z
  .string()
  .trim()
  .regex(/^[0-9]{5}-?[0-9]{7}-?[0-9]$/, 'Enter the 13-digit CNIC, e.g. 12345-1234567-1')
  .refine((v) => /^[1-9]/.test(v) && !/^(\d)\1+$/.test(v.replace(/-/g, '')), 'This is not a valid CNIC number');

const donorOrganisation = organisation.extend({
  ...licence,
  city: z.enum(['Islamabad', 'Rawalpindi'], { errorMap: () => ({ message: 'We serve Islamabad and Rawalpindi only' }) }).optional(),
  ownerName: personName("Owner's name").optional(),
  ownerCnic: cnicInput.optional(),
});

/** The authority must match the city (Islamabad -> IFA, Rawalpindi -> PFA). */
export function authorityError(city, licenceAuthority) {
  if (!licenceAuthority || !city) return null;
  const expected = AUTHORITY_FOR_CITY[city];
  return expected && expected !== licenceAuthority ? `${city} businesses need a ${expected} certificate, not ${licenceAuthority}` : null;
}

export const NGO_TYPES = ['FOOD_KITCHEN', 'ORPHANAGE', 'OLD_AGE_HOME', 'SHELTER', 'OTHER'];

// ---- Food Rider details (role VOLUNTEER)
const hour = z.number().int().min(0, 'Hours are 0 to 23').max(23, 'Hours are 0 to 23');
const riderFields = {
  availability: z.string().trim().max(200).optional(),
  serviceArea: z.string().trim().max(100).optional(),
  // Bicycles and rickshaws were removed on 2026-12-13; a pickup was added
  vehicleType: z.enum(VEHICLES, { errorMap: () => ({ message: 'Choose motorbike, car or pickup' }) }),
  vehicleRegistration: vehicleRegistration.optional(),
  maxServings: z.number().int().min(1).max(500, 'At most 500 servings').optional(),
  drivingLicenceNumber: drivingLicence.optional(),
  emergencyContactName: personName('Emergency contact name'),
  emergencyContactPhone: pkMobile('Emergency contact phone'),
  availableFromHour: hour.optional(),
  availableToHour: hour.optional(),
  workRadiusKm: z.number().min(1, 'At least 1 km').max(50, 'At most 50 km').optional(),
};
// Both hours or neither; null for both clears them (works any time)
const bothHoursOrNone = (v, ctx) => {
  const given = (h) => h !== undefined && h !== null;
  if (given(v.availableFromHour) !== given(v.availableToHour) || (v.availableFromHour === null) !== (v.availableToHour === null)) {
    ctx.addIssue({ code: 'custom', path: ['availableToHour'], message: 'Give both the start and the end hour, or neither' });
  }
};
const riderSignup = z
  .object({
    ...riderFields,
    cnic: cnicInput,
    // Required at sign-up since 2026-12-20: the admin checks it against the licence picture
    drivingLicenceNumber: drivingLicence,
    acceptConduct: z.literal(true, { errorMap: () => ({ message: 'You must accept the Food Rider code of conduct' }) }),
  })
  .superRefine(bothHoursOrNone);
const riderUpdate = z
  .object({
    ...riderFields,
    availableFromHour: hour.nullable(),
    availableToHour: hour.nullable(),
    acceptConduct: z.literal(true).optional(),
    // Re-entering the CNIC (same person only) lets the admin and NGOs see it in full
    cnic: cnicInput,
  })
  .partial()
  .strict()
  .superRefine(bothHoursOrNone);

// Servings per person per day that still count as believable (breakfast, lunch, dinner)
export const MAX_SERVINGS_PER_BENEFICIARY = 3;

const ngoOrganisation = organisation.extend({
  ngoType: z.enum(NGO_TYPES, { errorMap: () => ({ message: `NGO type must be one of ${NGO_TYPES.join(', ')}` }) }),
  dailyCapacity: z.number().int().min(1, 'Daily capacity is required').max(100000),
  beneficiaries: z.number().int().min(1, 'Number of people served is required').max(100000),
  serviceRadiusKm: z.number().min(0.5).max(200),
  description: z.string().trim().max(500).optional(),
  // Opt-in: only then do name, type, area and the public contact appear in the NGO directory
  showInDirectory: z.boolean().default(false),
});

/** Rules shared by registration and profile edits for NGOs (checked on the final values). */
export function ngoRuleErrors({ dailyCapacity, beneficiaries, showInDirectory, contactPhone, contactEmail }) {
  const errors = [];
  if (dailyCapacity != null && beneficiaries != null && dailyCapacity > beneficiaries * MAX_SERVINGS_PER_BENEFICIARY) {
    errors.push({ path: ['organisation', 'dailyCapacity'], message: `Daily capacity cannot be more than ${MAX_SERVINGS_PER_BENEFICIARY} servings per person served (${beneficiaries * MAX_SERVINGS_PER_BENEFICIARY})` });
  }
  if (showInDirectory && !contactPhone && !contactEmail) {
    errors.push({ path: ['organisation', 'contactPhone'], message: 'Add a public contact phone or email to appear in the NGO directory' });
  }
  return errors;
}

export const NOT_A_DONOR_MESSAGE =
  'Only licensed restaurants and marquees / caterers can donate on FoodRescue. Households: see the NGO directory (GET /api/ngos) and contact an NGO directly.';

// Today's date in Pakistan (licence expiry dates are Pakistan calendar dates)
export const startOfToday = () => pkToday();

const base = {
  name: personName('Your name'),
  email,
  password,
  phone: phone.optional(),
};

// Discriminated by role. ADMIN cannot self-register. Households cannot register as donors.
export const registerSchema = z.discriminatedUnion('role', [
  z.object({
    ...base,
    role: z.literal('DONOR'),
    donorType: z.enum(['RESTAURANT', 'MARQUEE_CATERER'], { errorMap: () => ({ message: NOT_A_DONOR_MESSAGE }) }),
    organisation: donorOrganisation,
  }),
  z.object({
    ...base,
    role: z.literal('NGO'),
    organisation: ngoOrganisation,
  }),
  z.object({
    ...base,
    role: z.literal('VOLUNTEER'), // shown to users as "Food Rider"
    volunteer: riderSignup,
  }),
]).superRefine((data, ctx) => {
  const expires = data.organisation?.licenceExpiresOn;
  if (data.role === 'DONOR' && expires && expires < startOfToday()) {
    ctx.addIssue({ code: 'custom', path: ['organisation', 'licenceExpiresOn'], message: 'This food licence has already expired' });
  }
  if (data.role === 'DONOR') {
    const city = data.organisation.city ?? cityOfArea(data.organisation.area);
    const wrong = authorityError(city, data.organisation.licenceAuthority);
    if (wrong) ctx.addIssue({ code: 'custom', path: ['organisation', 'licenceAuthority'], message: wrong });
  }
  if (data.role === 'NGO') for (const e of ngoRuleErrors(data.organisation)) ctx.addIssue({ code: 'custom', ...e });
  if (data.organisation) pointTogether(data.organisation, { addIssue: (i) => ctx.addIssue({ ...i, path: ['organisation', ...i.path] }) });
  if (data.role === 'VOLUNTEER') {
    // Riders are called during tasks: a mobile number is required, and the emergency
    // contact must be someone else
    if (!data.phone) ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Food Riders need a mobile number' });
    else if (!pkMobile().safeParse(data.phone).success) ctx.addIssue({ code: 'custom', path: ['phone'], message: 'Food Riders need a Pakistani mobile number, e.g. 0300-1234567' });
    if (samePhone(data.phone, data.volunteer.emergencyContactPhone)) ctx.addIssue({ code: 'custom', path: ['volunteer', 'emergencyContactPhone'], message: "The emergency contact must be someone else's phone number" });
    if (data.volunteer.emergencyContactName && data.volunteer.emergencyContactName.toLowerCase() === data.name.toLowerCase()) ctx.addIssue({ code: 'custom', path: ['volunteer', 'emergencyContactName'], message: 'The emergency contact must be another person' });
  }
});

// `portal` (optional): the login page the user used. A restaurant account on the NGO
// login page is refused with a clear message (change list item 5: separate logins).
export const PORTALS = ['RESTAURANT', 'MARQUEE_CATERER', 'NGO', 'VOLUNTEER', 'ADMIN'];
export const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Password is required'),
  portal: z.enum(PORTALS).optional(),
});

export const updateMeSchema = z
  .object({
    name: personName('Your name').optional(),
    phone: phone.optional().nullable(),
    organisation: organisation
      .extend({
        licenceNumber: z.string().trim().min(3).max(50),
        licenceAuthority: authority,
        licenceExpiresOn: z.coerce.date().nullable(),
        city: z.enum(['Islamabad', 'Rawalpindi']),
        ownerName: personName("Owner's name"),
        ownerCnic: cnicInput,
        ngoType: z.enum(NGO_TYPES),
        dailyCapacity: z.number().int().min(1).max(100000),
        beneficiaries: z.number().int().min(1).max(100000),
        serviceRadiusKm: z.number().min(0.5).max(200),
        showInDirectory: z.boolean(),
        // Restaurants and marquees: shown on the public Partners page
        partnerListed: z.boolean(),
        contactPhone: phone.nullable(),
        contactEmail: email.nullable(),
        description: z.string().trim().max(500).nullable(),
      })
      .partial()
      .optional(),
    volunteer: riderUpdate.optional(),
  })
  .strict();

export const changePasswordSchema = z
  .object({ currentPassword: z.string().min(1), newPassword: password })
  .refine((d) => d.currentPassword !== d.newPassword, { message: 'New password must be different', path: ['newPassword'] });
