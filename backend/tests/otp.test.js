// Handover codes (2026-12-13 rules): no code until the collector presses "I have arrived";
// pickup code shown to the collector (5 min), delivery code shown to the NGO (10 min);
// both sides confirm quantities with reasons; shortfalls flagged; rider fare recorded;
// lock after repeated wrong attempts; idempotent handovers; old-style tasks still work.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetDb, claimedScenario, acceptedScenario, arriveAndGetCode, prisma, user } from './helpers.js';
import { confirmPickup, confirmDelivery, unlockTask, rejectForQuality, getTask, arrive } from '../src/modules/rescue/rescue.service.js';
import { claimTask } from '../src/modules/rescue/rescue.service.js';
import { newNonce, deriveOtp, hashOtp } from '../src/lib/otp.js';
import { requestQuantity } from '../src/lib/quantities.js';
import { fareForKm } from '../src/lib/fares.js';

beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

const vol = () => user('volunteer@foodrescue.test');
const restaurant = () => user('restaurant@foodrescue.test');
const ngoUser = () => user('ngo@foodrescue.test');
const wrong = (code) => (code === '000000' ? '111111' : '000000');

describe('"I have arrived" and the codes', () => {
  it('no code exists until the collector arrives; then the COLLECTOR sees the pickup code, not the restaurant', async () => {
    const s = await acceptedScenario();
    await claimTask(await vol(), s.task.id);
    const before = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
    expect(before.pickupOtpHash).toBeNull();
    await expect(confirmPickup(await restaurant(), s.task.id, { code: '123456', quantity: 20 })).rejects.toMatchObject({ details: { code: 'NOT_ARRIVED' } });

    const code = await arriveAndGetCode(await vol(), s.task.id, 'PICKUP');
    expect((await getTask(await vol(), s.task.id)).codes.pickupCode).toBe(code);
    expect((await getTask(await restaurant(), s.task.id)).codes.pickupCode).toBeUndefined();
    expect((await getTask(await ngoUser(), s.task.id)).codes).toEqual({});
    expect((await getTask(await user('admin@foodrescue.test'), s.task.id)).codes).toEqual({});
  });

  it('the pickup code lasts 5 minutes; pressing "I have arrived" again makes a new one', async () => {
    const s = await claimedScenario();
    await prisma.rescueTask.update({ where: { id: s.task.id }, data: { pickupCodeExpiresAt: new Date(Date.now() - 1000) } });
    await expect(confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 })).rejects.toMatchObject({ status: 410 });
    const fresh = await arriveAndGetCode(await vol(), s.task.id, 'PICKUP');
    const t = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
    expect(t.pickupCodeExpiresAt - Date.now()).toBeLessThanOrEqual(5 * 60_000 + 1000);
    const { task } = await confirmPickup(await restaurant(), s.task.id, { code: fresh, quantity: 20 });
    expect(task.status).toBe('PICKED_UP');
  });

  it('the delivery code is made at the NGO, shown to the NGO only, and lasts 10 minutes', async () => {
    const s = await claimedScenario();
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    await expect(confirmDelivery(await vol(), s.task.id, { code: '123456', quantity: 20 })).rejects.toMatchObject({ details: { code: 'NOT_ARRIVED' } });
    const code = await s.deliveryCode();
    expect((await getTask(await ngoUser(), s.task.id)).codes.deliveryCode).toBe(code);
    expect((await getTask(await vol(), s.task.id)).codes.deliveryCode).toBeUndefined();
    const t = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
    expect(t.deliveryCodeExpiresAt - Date.now()).toBeLessThanOrEqual(10 * 60_000 + 1000);
    expect(t.deliveryCodeExpiresAt - Date.now()).toBeGreaterThan(5 * 60_000);
  });

  it('arriving at the NGO before the pickup is refused', async () => {
    const s = await claimedScenario();
    await expect(arrive(await vol(), s.task.id, { stop: 'DROPOFF' })).rejects.toMatchObject({ status: 409 });
  });
});

describe('handover with counts from both sides', () => {
  it('full rescue: restaurant enters the code, rider counts, NGO counts → DELIVERED, FULFILLED, fare recorded', async () => {
    const s = await claimedScenario({ quantity: 20 });
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    await confirmPickup(await vol(), s.task.id, { quantity: 20 }); // rider's count, no code needed now
    const { task } = await confirmDelivery(await vol(), s.task.id, { code: await s.deliveryCode(), quantity: 20 });
    expect(task.status).toBe('DELIVERED');
    await confirmDelivery(await ngoUser(), s.task.id, { quantity: 20 });
    expect((await prisma.nGORequest.findUnique({ where: { id: s.request.id } })).status).toBe('FULFILLED');
    const h = await prisma.handoverRecord.findMany({ where: { taskId: s.task.id }, orderBy: { type: 'asc' } });
    expect(h.map((x) => [x.type, x.giverQuantity, x.receiverQuantity])).toEqual([['PICKUP', 20, 20], ['DELIVERY', 20, 20]]); // enum order, not alphabetical
    const t = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
    expect(t.fareRs).toBe(fareForKm(t.rideDistanceKm));
    expect(t.fareRs).toBeGreaterThan(0);
  });

  it('fewer servings than offered needs a reason; a different count from the other side needs one too', async () => {
    const s = await claimedScenario({ quantity: 20 });
    await expect(confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 15 })).rejects.toMatchObject({ details: { code: 'REASON_REQUIRED' } });
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 15, reasonCode: 'LESS_FOOD_THAN_LISTED' });
    await expect(confirmPickup(await vol(), s.task.id, { quantity: 14 })).rejects.toMatchObject({ details: { code: 'REASON_REQUIRED' } });
    await confirmPickup(await vol(), s.task.id, { quantity: 14, reasonCode: 'COUNTING_ERROR' });
    const h = await prisma.handoverRecord.findFirst({ where: { taskId: s.task.id, type: 'PICKUP' } });
    expect(h).toMatchObject({ giverQuantity: 15, receiverQuantity: 14, quantity: 14 });
    expect(h.giverReason).toContain('less food');
    expect((await prisma.allocation.findUnique({ where: { id: s.allocation.id } })).lostQuantity).toBe(6);
  });

  it('less food arriving than was picked up is flagged to the admin and the NGO and shows on the rider record', async () => {
    const s = await claimedScenario({ quantity: 20 });
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    await confirmDelivery(await vol(), s.task.id, { code: await s.deliveryCode(), quantity: 20 });
    await expect(confirmDelivery(await ngoUser(), s.task.id, { quantity: 17 })).rejects.toMatchObject({ details: { code: 'REASON_REQUIRED' } });
    await confirmDelivery(await ngoUser(), s.task.id, { quantity: 17, reasonCode: 'DAMAGED_ON_THE_WAY' });
    const h = await prisma.handoverRecord.findFirst({ where: { taskId: s.task.id, type: 'DELIVERY' } });
    expect(h.flaggedAt).not.toBeNull();
    const admin = await user('admin@foodrescue.test');
    expect(await prisma.notification.count({ where: { userId: admin.id, type: 'DELIVERY_SHORTFALL' } })).toBeGreaterThan(0);
    expect((await prisma.allocation.findUnique({ where: { id: s.allocation.id } })).lostQuantity).toBe(3);
  });

  it('the NGO cannot complete the delivery itself; the collector enters the code first', async () => {
    const s = await claimedScenario();
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    await s.deliveryCode();
    await expect(confirmDelivery(await ngoUser(), s.task.id, { quantity: 20 })).rejects.toMatchObject({ status: 409 });
  });

  it('pickup code cannot be used for delivery and vice versa', async () => {
    const s = await claimedScenario();
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    const deliveryCode = await s.deliveryCode();
    await expect(confirmDelivery(await vol(), s.task.id, { code: s.pickupCode === deliveryCode ? wrong(deliveryCode) : s.pickupCode, quantity: 20 })).rejects.toMatchObject({ code: 'WRONG_CODE' });
  });

  it('wrong codes are counted and lock the task after 5; admin unlock restores it', async () => {
    const s = await claimedScenario();
    for (let i = 1; i <= 4; i++) {
      await expect(confirmPickup(await restaurant(), s.task.id, { code: wrong(s.pickupCode), quantity: 20 })).rejects.toMatchObject({ details: { attemptsLeft: 5 - i } });
    }
    await expect(confirmPickup(await restaurant(), s.task.id, { code: wrong(s.pickupCode), quantity: 20 })).rejects.toMatchObject({ status: 423 });
    expect((await prisma.rescueTask.findUnique({ where: { id: s.task.id } })).status).toBe('LOCKED');
    await expect(confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 })).rejects.toMatchObject({ status: 423 });

    const unlocked = await unlockTask(await user('admin@foodrescue.test'), s.task.id);
    expect(unlocked.status).toBe('CLAIMED');
    const { task } = await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    expect(task.status).toBe('PICKED_UP');
  });

  it('codes stop working at the food safe-until time', async () => {
    const s = await claimedScenario();
    await prisma.rescueTask.update({ where: { id: s.task.id }, data: { otpExpiresAt: new Date(Date.now() - 1000) } });
    await expect(confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 })).rejects.toMatchObject({ status: 410 });
  });

  it('handover is idempotent (unique per task and type)', async () => {
    const s = await claimedScenario();
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    const again = await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    expect(again.alreadyRecorded).toBe(true);
    expect(await prisma.handoverRecord.count({ where: { taskId: s.task.id, type: 'PICKUP' } })).toBe(1);
  });

  it('partial pickup and delivery record the lost quantity; need reopens', async () => {
    const s = await claimedScenario({ quantity: 20 });
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 15, reasonCode: 'RIDER_COULD_NOT_CARRY' });
    await confirmDelivery(await vol(), s.task.id, { code: await s.deliveryCode(), quantity: 12, reasonCode: 'DAMAGED_ON_THE_WAY' });
    const a = await prisma.allocation.findUnique({ where: { id: s.allocation.id } });
    expect(a.lostQuantity).toBe(8);
    const q = await requestQuantity(prisma, { id: s.request.id, requestedQuantity: 20 });
    expect(q.delivered).toBe(12);
    expect(q.remainingNeed).toBe(8);
  });

  it('only the collector or the restaurant can confirm the pickup', async () => {
    const s = await claimedScenario();
    await expect(confirmPickup(await user('volunteer2@foodrescue.test'), s.task.id, { code: s.pickupCode, quantity: 20 })).rejects.toMatchObject({ status: 403 });
    await expect(confirmPickup(await ngoUser(), s.task.id, { code: s.pickupCode, quantity: 20 })).rejects.toMatchObject({ status: 403 });
  });

  it('NGO self-collect: the NGO arrives and shows the pickup code, the restaurant enters it; the NGO confirms the delivery', async () => {
    const s = await acceptedScenario({ selfCollect: true });
    const ngo = await ngoUser();
    const pickup = await arriveAndGetCode(ngo, s.task.id, 'PICKUP');
    await expect(confirmPickup(ngo, s.task.id, { code: pickup, quantity: 20 })).rejects.toMatchObject({ details: { code: 'GIVER_ENTERS_CODE' } });
    await confirmPickup(await restaurant(), s.task.id, { code: pickup, quantity: 20 });
    const delivery = await arriveAndGetCode(ngo, s.task.id, 'DROPOFF');
    const { task: done } = await confirmDelivery(ngo, s.task.id, { code: delivery, quantity: 20 });
    expect(done.status).toBe('DELIVERED');
    expect(done.fare).not.toHaveProperty('rs'); // no rider, no fare
  });

  it('an old-style task (codes made at acceptance) still works with its old codes', async () => {
    const s = await acceptedScenario();
    const nonce = newNonce();
    await prisma.rescueTask.update({ where: { id: s.task.id }, data: { otpNonce: nonce, pickupOtpHash: hashOtp(deriveOtp(nonce, 'PICKUP')), deliveryOtpHash: hashOtp(deriveOtp(nonce, 'DELIVERY')) } });
    await claimTask(await vol(), s.task.id);
    expect((await getTask(await restaurant(), s.task.id)).codes.pickupCode).toBe(deriveOtp(nonce, 'PICKUP'));
    await confirmPickup(await vol(), s.task.id, { code: deriveOtp(nonce, 'PICKUP'), quantity: 20 });
    const { task } = await confirmDelivery(await vol(), s.task.id, { code: deriveOtp(nonce, 'DELIVERY'), quantity: 20 });
    expect(task.status).toBe('DELIVERED');
  });

  it('quality rejection on arrival fails the allocation and loses all of it', async () => {
    const s = await claimedScenario();
    await confirmPickup(await restaurant(), s.task.id, { code: s.pickupCode, quantity: 20 });
    await rejectForQuality(await ngoUser(), s.task.id, { reason: 'Food smelled off' });
    const a = await prisma.allocation.findUnique({ where: { id: s.allocation.id } });
    expect(a.status).toBe('FAILED');
    expect(a.lostQuantity).toBe(20);
  });
});
