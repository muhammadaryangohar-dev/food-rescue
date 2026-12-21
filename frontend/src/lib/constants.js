// Enumerations and labels. Every value here matches backend/prisma/schema.prisma
// or a backend Zod schema; do not add values the API does not know.

export const ROLE_LABEL = { DONOR: 'Donor', NGO: 'NGO', VOLUNTEER: 'Food Rider', ADMIN: 'Admin' };
export const DONOR_TYPE_LABEL = { RESTAURANT: 'Restaurant', MARQUEE_CATERER: 'Marquee / caterer' };
export const ORG_TYPE_LABEL = { ...DONOR_TYPE_LABEL, NGO: 'NGO' };
export const NGO_TYPE_LABEL = {
  FOOD_KITCHEN: 'Food kitchen',
  ORPHANAGE: 'Orphanage',
  OLD_AGE_HOME: 'Old-age home',
  SHELTER: 'Shelter',
  OTHER: 'Other',
};
// Riders choose motorbike, car or pickup (bicycle and rickshaw were removed on 2026-12-13;
// they stay in the labels so older riders' records still read well)
export const VEHICLE_LABEL = { MOTORBIKE: 'Motorbike', CAR: 'Car', PICKUP: 'Pickup', BICYCLE: 'Bicycle', RICKSHAW: 'Rickshaw' };
export const VEHICLE_CHOICES = ['MOTORBIKE', 'CAR', 'PICKUP'];
export const VEHICLE_CAPACITY = { MOTORBIKE: 40, CAR: 150, PICKUP: 300, BICYCLE: 20, RICKSHAW: 120 };

// Food authority by city (restaurant sign-up)
export const CITY_AUTHORITY = { Islamabad: 'Islamabad Food Authority', Rawalpindi: 'Punjab Food Authority' };
export const cityOfArea = (area) => (/rawalpindi/i.test(area ?? '') || /^bahria town/i.test(area ?? '') ? 'Rawalpindi' : 'Islamabad');

export const DOCUMENT_LABEL = {
  FOOD_CERTIFICATE: 'Food authority certificate',
  OWNER_CNIC: "Owner's CNIC",
  RIDER_CNIC: 'CNIC picture',
  RIDER_FACE: 'Face photo',
  DRIVING_LICENCE: 'Driving licence',
  VEHICLE_DOCUMENT: 'Vehicle registration papers',
};

export const EVENT_TYPE_LABEL = {
  MEHNDI: 'Mehndi / Mayun', BARAAT: 'Baraat', WALIMA: 'Walima', NIKAH: 'Nikah', ENGAGEMENT: 'Engagement (mangni)',
  BIRTHDAY: 'Birthday', AQIQA: 'Aqiqa', CORPORATE: 'Corporate dinner', CONFERENCE: 'Conference / seminar',
  EDUCATIONAL: 'Educational (convocation, school or college)', GOVERNMENT: 'Government function',
  RELIGIOUS: 'Religious gathering (Milad, Iftar, Quran khwani)', CHARITY: 'Charity dinner', OTHER: 'Other event',
};

export const EXCEPTION_KIND_LABEL = {
  SPECIAL_DAY: "Special day (Father's Day, Eid...)",
  GOOD_WEATHER: 'Good weather',
  BAD_WEATHER: 'Bad weather',
  LOCAL_EVENT: 'Local event nearby',
  RAMADAN: 'Ramadan',
  OTHER: 'Other',
};

/**
 * Where a task's food is collected, as a word for sentences: 'marquee' for event leftovers and
 * marquee / caterer accounts, otherwise 'restaurant'. The server sends task.pickupKind.
 */
export function pickupPlace(task) {
  const kind = task?.pickupKind ?? (task?.allocation?.listing?.sourceType === 'EVENT' ? 'MARQUEE' : 'RESTAURANT');
  return kind === 'MARQUEE' ? 'marquee' : 'restaurant';
}
export const capitalise = (word) => word.charAt(0).toUpperCase() + word.slice(1);

/** A handover step for this task, naming the right kind of pickup place. */
export function handoverStepLabel(step, task) {
  const place = pickupPlace(task);
  if (step === 'GOING_TO_RESTAURANT') return `On the way to the ${place}`;
  if (step === 'AT_RESTAURANT') return `At the ${place}`;
  return HANDOVER_STEP_LABEL[step];
}

export const HANDOVER_STEP_LABEL = {
  WAITING_FOR_RIDER: 'Waiting for a rider',
  GOING_TO_RESTAURANT: 'On the way to the restaurant',
  AT_RESTAURANT: 'At the restaurant',
  GOING_TO_NGO: 'On the way to the NGO',
  AT_NGO: 'At the NGO',
  DONE: 'Delivered',
  CANCELLED: 'Cancelled',
};

export const REPORT_TYPE_LABEL = {
  NO_SHOW: 'Someone did not show up',
  QUALITY: 'Food quality',
  QUANTITY_MISMATCH: 'Quantity did not match',
  NOT_DELIVERED: 'Food never arrived',
  SAFETY: 'Safety concern',
  OTHER: 'Something else',
};

/** status -> [label, tone]. Tones: neutral | info | active | good | warn | bad */
export const STATUS = {
  // listings, requests
  OPEN: ['Open', 'info'],
  CLOSED: ['Closed', 'neutral'],
  FULFILLED: ['Fulfilled', 'good'],
  // offers
  PROPOSED: ['Awaiting NGO', 'warn'],
  ACCEPTED: ['Accepted', 'info'],
  PICKED_UP: ['On the way', 'active'],
  DELIVERED: ['Delivered', 'good'],
  REJECTED: ['Rejected', 'bad'],
  EXPIRED: ['Expired', 'neutral'],
  CANCELLED: ['Cancelled', 'neutral'],
  FAILED: ['Failed', 'bad'],
  // tasks
  CLAIMED: ['Claimed', 'info'],
  LOCKED: ['Locked', 'bad'],
  // events
  PLANNED: ['Planned', 'info'],
  COMPLETED: ['Held, leftovers to confirm', 'warn'],
  CONFIRMED: ['Leftovers confirmed', 'good'],
  // verification, memberships
  PENDING: ['Waiting for approval', 'warn'],
  VERIFIED: ['Verified', 'good'],
  APPROVED: ['Approved', 'good'],
  SUSPENDED: ['Suspended', 'bad'],
  REMOVED: ['Removed', 'neutral'],
  LEFT: ['Left', 'neutral'],
  // reports
  UPHELD: ['Upheld', 'good'],
  DISMISSED: ['Dismissed', 'neutral'],
  // reliability
  EXCELLENT: ['Excellent', 'good'],
  GOOD: ['Good', 'good'],
  FAIR: ['Fair', 'warn'],
  POOR: ['Poor', 'bad'],
  NEW: ['New', 'neutral'],
  // rider warnings
  NONE: ['No warnings', 'good'],
  WARNING: ['Warning', 'warn'],
  FINAL_WARNING: ['Final warning', 'bad'],
  BLOCKED: ['Blocked', 'bad'],
  // "Why wasn't I matched?"
  OFFERED: ['Offered', 'good'],
  ELIGIBLE: ['Eligible', 'info'],
  NOT_OFFERED: ['Not offered', 'neutral'],
};

export const SCORE_PARTS = [
  ['freshness', 'Freshness'],
  ['feasibility', 'Feasibility'],
  ['quantityFit', 'Quantity fit'],
  ['proximity', 'Proximity'],
  ['fairness', 'Fairness'],
];

export const ISLAMABAD_CENTRE = [33.6844, 73.0479];

// Marquee leftovers: only from an event that started in the last 24 hours and is not
// confirmed yet (same rule as backend/src/modules/events/event.rules.js)
export const EVENT_LEFTOVER_HOURS = 24;
export const leftoverWindowOpen = (event, now = Date.now()) => {
  const start = new Date(event.date).getTime();
  return event.status !== 'CONFIRMED' && start <= now && now - start <= EVENT_LEFTOVER_HOURS * 3_600_000;
};
