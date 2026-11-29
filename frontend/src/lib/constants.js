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
export const VEHICLE_LABEL = { BICYCLE: 'Bicycle', MOTORBIKE: 'Motorbike', RICKSHAW: 'Rickshaw', CAR: 'Car' };
export const VEHICLE_CAPACITY = { BICYCLE: 20, MOTORBIKE: 40, RICKSHAW: 120, CAR: 150 };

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
};

export const SCORE_PARTS = [
  ['freshness', 'Freshness'],
  ['feasibility', 'Feasibility'],
  ['quantityFit', 'Quantity fit'],
  ['proximity', 'Proximity'],
  ['fairness', 'Fairness'],
];

export const ISLAMABAD_CENTRE = [33.6844, 73.0479];
