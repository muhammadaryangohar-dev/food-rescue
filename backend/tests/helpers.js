// Test helpers: reset the TEST database, seed it, and build scenarios quickly.
// Tests run against DATABASE_URL from .env.test (a local database), never Neon.
import { prisma } from '../src/lib/prisma.js';
import { seed } from '../prisma/seed.js';
import { USER_INCLUDE } from '../src/middleware/auth.js';
import { invalidateConfigCache } from '../src/lib/config.js';
import { createListing } from '../src/modules/listings/listing.service.js';
import { createRequest } from '../src/modules/matching/request.service.js';
import { createAllocation, acceptAllocation } from '../src/modules/allocations/allocation.service.js';
import { claimTask, arrive, confirmPickup } from '../src/modules/rescue/rescue.service.js';
import { deriveOtp } from '../src/lib/otp.js';

if (!process.env.DATABASE_URL?.includes('localhost')) {
  throw new Error('Refusing to run tests against a non-local database. Check .env.test');
}

const TABLES = [
  'documents', 'rider_vehicles', 'rider_cancellations', 'demand_exceptions', 'route_cache',
  'rider_ratings', 'rider_memberships', 'match_decisions', 'handover_records', 'reports', 'rescue_tasks', 'allocations', 'ngo_requests',
  'surplus_listings', 'event_food_plans', 'events', 'daily_food_records', 'food_items', 'notifications',
  'status_history', 'system_config', 'volunteer_profiles', 'users', 'organisations', 'food_categories',
];

export async function resetDb() {
  await prisma.$executeRawUnsafe(`TRUNCATE ${TABLES.map((t) => `"${t}"`).join(', ')} RESTART IDENTITY CASCADE`);
  await seed(prisma);
  // Most test files are about other rules, so the rider priority window and the active-task
  // limit are switched off here; riders.test.js switches them on to test them.
  await setConfig({ RIDER_PRIORITY_MINUTES: '0', RIDER_MAX_ACTIVE_TASKS: '100' });
}

/** Change system settings in the test database (and drop the cached values). */
export async function setConfig(values) {
  for (const [key, value] of Object.entries(values)) {
    await prisma.systemConfig.upsert({ where: { key }, update: { value }, create: { key, value, description: 'test' } });
  }
  invalidateConfigCache();
}

export const user = (email) => prisma.user.findUniqueOrThrow({ where: { email }, include: USER_INCLUDE });

export const H = 3_600_000;
export const inHours = (h) => new Date(Date.now() + h * H);

/**
 * A listing created through the real rules (prepared 30 min ago, collect within 2 h, safe for
 * 3.25 h more). Tests that need other times (food close to expiry, a short collection window)
 * get them set afterwards, as if time had passed: the API would rightly refuse to create them.
 */
export async function makeListing({ quantity = 50, categoryId = 1, safeHours = 5.25, deadlineHours = 2 } = {}) {
  const donor = await user('restaurant@foodrescue.test');
  const listing = await createListing(donor, {
    categoryId,
    description: 'Test food',
    confirmedQuantity: quantity,
    preparedAt: new Date(Date.now() - 30 * 60_000),
    safeUntil: inHours(5.25),
    collectionDeadline: inHours(2),
    safetyConfirmed: true,
  });
  if (safeHours === 5.25 && deadlineHours === 2) return listing;
  return prisma.surplusListing.update({ where: { id: listing.id }, data: { safeUntil: inHours(safeHours), collectionDeadline: inHours(deadlineHours) } });
}

export async function makeRequest({ quantity = 30, categoryId = 1, email = 'ngo@foodrescue.test', requiredHours = 5 } = {}) {
  const ngo = await user(email);
  return createRequest(ngo, { categoryId, requestedQuantity: quantity, requiredBy: inHours(requiredHours) });
}

/** Listing + request + proposed allocation + accepted (volunteer task OPEN). */
export async function acceptedScenario({ quantity = 20, selfCollect = false } = {}) {
  const listing = await makeListing({ quantity: 40 });
  const request = await makeRequest({ quantity });
  const allocation = await createAllocation({ listingId: listing.id, requestId: request.id, quantity });
  const accepted = await acceptAllocation(await user('ngo@foodrescue.test'), allocation.id, { selfCollect });
  return { listing, request, allocation: accepted, task: accepted.task };
}

/**
 * The collector presses "I have arrived" (stop PICKUP at the restaurant or DROPOFF at the
 * NGO) and the code that is made then is returned (what the collector / the NGO would see).
 */
export async function arriveAndGetCode(collector, taskId, stop = 'PICKUP') {
  await arrive(collector, taskId, { stop });
  const t = await prisma.rescueTask.findUnique({ where: { id: taskId } });
  return stop === 'PICKUP' ? deriveOtp(t.pickupNonce, 'PICKUP') : deriveOtp(t.deliveryNonce, 'DELIVERY');
}

/** acceptedScenario + claimed by volunteer@foodrescue.test, who has arrived at the restaurant. */
export async function claimedScenario(opts) {
  const s = await acceptedScenario(opts);
  const rider = await user('volunteer@foodrescue.test');
  await claimTask(rider, s.task.id);
  const pickupCode = await arriveAndGetCode(rider, s.task.id, 'PICKUP');
  const task = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
  // The delivery code only exists after "I have arrived" at the NGO: deliveryCode() makes it
  return { ...s, task, pickupCode, rider, deliveryCode: () => arriveAndGetCode(rider, s.task.id, 'DROPOFF') };
}

/**
 * The pickup as it really happens: the restaurant / marquee that listed the food enters the
 * code the collector shows (the collector never enters their own code).
 */
export async function giverPickup(taskId, code, quantity, extra = {}) {
  const t = await prisma.rescueTask.findUniqueOrThrow({ where: { id: taskId }, include: { allocation: { include: { listing: true } } } });
  const giver = await prisma.user.findUniqueOrThrow({ where: { id: t.allocation.listing.createdById }, include: USER_INCLUDE });
  return confirmPickup(giver, taskId, { code, quantity, ...extra });
}

export { prisma };
