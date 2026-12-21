// Reason codes (change list item 11 and Appendix A): every rejection needs a reason
// from a list, or OTHER with a written note. The front-end shows these as a dropdown
// (GET /api/admin/reasons). `final: true` means blocked, no reapplying.

export const ORG_REJECTION_REASONS = {
  LICENCE_MISSING: { message: 'No food authority certificate was provided. Upload your Islamabad Food Authority certificate (Islamabad) or Punjab Food Authority certificate (Rawalpindi).' },
  LICENCE_INVALID: { message: 'The licence number or issuing authority could not be verified. Check it matches your licence certificate.' },
  LICENCE_EXPIRED: { message: 'Your food licence has expired. Renew it and update the expiry date.' },
  LICENCE_NAME_MISMATCH: { message: 'The name on the licence does not match the business name you registered.' },
  WRONG_AUTHORITY: { message: 'The certificate is from the wrong authority for your city. Islamabad businesses need an Islamabad Food Authority certificate and Rawalpindi businesses a Punjab Food Authority certificate.' },
  DOCUMENT_BLURRY: { message: 'The uploaded document is blurry or unreadable. Upload a clearer picture.' },
  ADDRESS_UNVERIFIED: { message: 'We could not confirm the business at the address or area you gave.' },
  OUTSIDE_SERVICE_AREA: { message: 'The business is outside Islamabad and Rawalpindi, the only cities we serve for now.' },
  CONTACT_UNREACHABLE: { message: 'We could not reach you on the phone or email you provided.' },
  INCOMPLETE_PROFILE: { message: 'Required details are missing or unclear.' },
  WRONG_ACCOUNT_TYPE: { message: 'This looks like a household, home kitchen or NGO, not a restaurant or marquee. Register with the correct type.' },
  BAD_CUSTOMER_EXPERIENCE: { message: 'Repeated complaints about this business on FoodRescue.' },
  DUPLICATE_ACCOUNT: { message: 'This business or branch is already registered on another account.', final: true },
  FAKE_OR_MISLEADING: { message: 'The information provided appears false or belongs to another business.', final: true },
  FOOD_SAFETY_RECORD: { message: 'The food authority has suspended or sealed these premises.', final: true },
  OTHER: { message: null }, // the admin writes the note
};

// Admin's first check of a rider, and an NGO's decision on a rider application
export const RIDER_REJECTION_REASONS = {
  CNIC_INVALID: { message: 'The CNIC could not be verified.' },
  NAME_MISMATCH: { message: 'The name does not match the CNIC.' },
  DOCUMENT_BLURRY: { message: 'A document is blurry or unreadable. Upload a clearer picture.' },
  LICENCE_INVALID: { message: 'The driving licence number could not be verified.' },
  VEHICLE_DOCUMENTS_MISSING: { message: 'The vehicle documents are missing or do not match the vehicle.' },
  FACE_MISMATCH: { message: 'The face photo does not match the CNIC picture.' },
  OUTSIDE_SERVICE_AREA: { message: 'We need riders in Islamabad and Rawalpindi only.' },
  BAD_CUSTOMER_EXPERIENCE: { message: 'Repeated complaints about this rider.' },
  DUPLICATE_ACCOUNT: { message: 'This person already has a rider account.', final: true },
  FAKE_OR_MISLEADING: { message: 'The information provided appears false.', final: true },
  OTHER: { message: null },
};

// Why fewer servings changed hands than expected (pickup and delivery)
export const HANDOVER_REASONS = {
  RIDER_COULD_NOT_CARRY: 'The rider could not carry it all',
  LESS_FOOD_THAN_LISTED: 'The restaurant or marquee had less food than listed',
  FOOD_SPOILED: 'Part of the food had spoiled',
  DAMAGED_ON_THE_WAY: 'Part of the food was damaged on the way',
  COUNTING_ERROR: 'The count was wrong at the other end',
  OTHER: null,
};

// Why a rider gives back a task they claimed
export const CANCELLATION_REASONS = {
  VEHICLE_PROBLEM: 'Problem with my vehicle',
  EMERGENCY: 'Personal emergency',
  TOO_FAR: 'The pickup is further than I thought',
  CLAIMED_BY_MISTAKE: 'I claimed it by mistake',
  RESTAURANT_CLOSED: 'The restaurant or marquee was closed or not ready',
  OTHER: null,
};

// Why a restaurant cooked more than planned on the day (prevention track, 2026-12-20)
export const EXTRA_BATCH_REASONS = {
  RUSH: 'More walk-in customers than expected',
  GROUP_WALK_IN: 'A large group came without booking',
  BOOKING_ADDED: 'A booking was made at short notice',
  EVENT_NEARBY: 'An event or match nearby',
  WEATHER: 'The weather brought more customers',
  ONLINE_ORDERS: 'More delivery or online orders',
  OTHER: null,
};

/**
 * Turn { reasonCode, note } into the text stored and shown to the user. OTHER, and any code
 * without a fixed message, needs a note. Throws a plain-language Error for the caller to wrap.
 */
export function reasonText(list, code, note) {
  // Own keys only: "constructor" or "toString" are not reason codes
  const entry = Object.hasOwn(list, code) ? list[code] : undefined;
  if (!entry && entry !== null) throw new Error(`Unknown reason code ${code}. Choose one from the list.`);
  const fixed = entry && typeof entry === 'object' ? entry.message : entry;
  if (!fixed && !note) throw new Error('Write a short note explaining the reason');
  return [fixed, note].filter(Boolean).join(' ');
}

export const isFinalReason = (list, code) => !!list[code]?.final;

/** For the dropdowns: [{ code, message, final }] */
export function reasonOptions(list) {
  return Object.entries(list).map(([code, v]) => ({ code, message: (v && typeof v === 'object' ? v.message : v) ?? null, final: !!v?.final }));
}
