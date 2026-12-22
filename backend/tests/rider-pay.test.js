// Testing issues 5 and 8 (2026-12-22).
// 5: after the NGO marks a ride paid, the rider answers "I got paid" or "Not paid"; a dispute
//    goes to the NGO and the admins; no answer in 7 days counts as received; an admin can settle.
// 8: a pooled trip is paid as one ride: the route's distance fare plus a bonus for each extra
//    pickup (admin setting TRIP_EXTRA_PICKUP_RS), shared by its stops.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, claimedScenario, prisma, user } from './helpers.js';
import { confirmPickup, confirmDelivery } from '../src/modules/rescue/rescue.service.js';
import { markPaid, answerPayment, myEarnings, ngoPayouts, payDisputes, resolvePayDispute, payState } from '../src/modules/riders/rider.service.js';
import { setConfig as adminSetConfig } from '../src/modules/notifications-admin/admin.service.js';
import { tripFare, fareForKm } from '../src/lib/fares.js';
import { createApp } from '../src/app.js';

const app = createApp();
beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

const rider = () => user('volunteer@foodrescue.test');
const ngo = () => user('ngo@foodrescue.test');
const admin = () => user('admin@foodrescue.test');
const login = async (email) => (await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).body.token;

/** One delivered single ride with a fare, not yet paid. */
async function deliveredRide() {
  const s = await claimedScenario({ quantity: 20 });
  await confirmPickup(await user('restaurant@foodrescue.test'), s.task.id, { code: s.pickupCode, quantity: 20 });
  await confirmDelivery(await rider(), s.task.id, { code: await s.deliveryCode(), quantity: 20 });
  const t = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
  expect(t.fareRs).toBeGreaterThan(0);
  return t;
}
const stateOf = async (taskId) => (await myEarnings(await rider())).rides.find((r) => r.taskId === taskId).payState;

describe('issue 8: pooled trip fare', () => {
  it('route fare plus a bonus for each pickup after the first; shares add up exactly', () => {
    // 7.4 km is in the 5-10 km band (Rs 300); 3 pickups -> Rs 300 + 2 x Rs 100 = Rs 500
    expect(fareForKm(7.4)).toBe(300);
    const shares = [11, 12, 13].map((id) => tripFare(7.4, [13, 11, 12], id, 100).shareRs);
    expect(shares).toEqual([168, 166, 166]); // the first stop takes the rounding remainder
    expect(shares.reduce((a, b) => a + b, 0)).toBe(500);
    expect(tripFare(7.4, [11, 12, 13], 11, 100).totalRs).toBe(500);
    expect(tripFare(3, [1, 2], 2, 100)).toEqual({ totalRs: 300, shareRs: 150 });
    // A trip never pays less than its route as a single ride, even with no bonus
    expect(tripFare(7.4, [1, 2, 3], 1, 0).totalRs).toBe(300);
    expect(tripFare(null, [1, 2], 1, 100)).toBeNull();
  });

  it('the bonus is an admin setting from 0 to 10,000', async () => {
    const a = await admin();
    await expect(adminSetConfig(a, 'TRIP_EXTRA_PICKUP_RS', 20000)).rejects.toMatchObject({ status: 400 });
    await adminSetConfig(a, 'TRIP_EXTRA_PICKUP_RS', 0);
    await adminSetConfig(a, 'TRIP_EXTRA_PICKUP_RS', 100);
  });
});

describe('issue 5: the rider confirms or disputes a payment', () => {
  it('marked paid -> waiting for the rider -> "I got paid" -> confirmed; the NGO is told', async () => {
    const t = await deliveredRide();
    expect(await stateOf(t.id)).toBe('TO_PAY');
    await markPaid(await ngo(), [t.id]);
    const waiting = (await myEarnings(await rider())).rides.find((r) => r.taskId === t.id);
    expect(waiting.payState).toBe('WAITING');
    expect(new Date(waiting.answerBy) - new Date(waiting.paidAt)).toBe(7 * 24 * 3_600_000);
    expect((await answerPayment(await rider(), { taskIds: [t.id], answer: 'CONFIRMED' })).answered).toBe(1);
    expect(await stateOf(t.id)).toBe('CONFIRMED');
    const n = await ngo();
    expect(await prisma.notification.count({ where: { userId: n.id, type: 'RIDER_PAY_CONFIRMED' } })).toBeGreaterThan(0);
    // Confirming twice changes nothing; disputing after confirming is refused
    expect((await answerPayment(await rider(), { taskIds: [t.id], answer: 'CONFIRMED' })).answered).toBe(0);
    await expect(answerPayment(await rider(), { taskIds: [t.id], answer: 'DISPUTED', reason: 'Never came' })).rejects.toMatchObject({ status: 409 });
  });

  it('"Not paid" -> disputed for the NGO and the admin; the NGO pays again; the rider confirms', async () => {
    const t = await deliveredRide();
    await markPaid(await ngo(), [t.id]);
    await answerPayment(await rider(), { taskIds: [t.id], answer: 'DISPUTED', reason: 'Nothing arrived on JazzCash' });
    expect(await stateOf(t.id)).toBe('DISPUTED');
    // The NGO sees it again under "to pay", and it counts as owed
    const owed = await ngoPayouts(await ngo(), { paid: 'false' });
    expect(owed.rides.find((r) => r.taskId === t.id)).toMatchObject({ payState: 'DISPUTED', disputeReason: 'Nothing arrived on JazzCash' });
    expect(owed.unpaidRs).toBeGreaterThanOrEqual(t.fareRs);
    expect((await ngoPayouts(await ngo(), { paid: 'true' })).rides.some((r) => r.taskId === t.id)).toBe(false);
    expect((await payDisputes()).some((r) => r.taskId === t.id)).toBe(true);
    const a = await admin();
    expect(await prisma.notification.count({ where: { userId: a.id, type: 'RIDER_PAY_DISPUTED' } })).toBeGreaterThan(0);
    // The NGO pays again: the dispute is cleared and the rider answers again
    await markPaid(await ngo(), [t.id]);
    expect(await stateOf(t.id)).toBe('WAITING');
    await answerPayment(await rider(), { taskIds: [t.id], answer: 'CONFIRMED' });
    expect(await stateOf(t.id)).toBe('CONFIRMED');
    const history = await prisma.statusHistory.findMany({ where: { entity: 'TASK', entityId: t.id, reason: { contains: 'not paid' } } });
    expect(history.length).toBe(1);
  });

  it('a disputed ride can still be confirmed by the rider (the money came late)', async () => {
    const t = await deliveredRide();
    await markPaid(await ngo(), [t.id]);
    await answerPayment(await rider(), { taskIds: [t.id], answer: 'DISPUTED', reason: 'Not received yet' });
    await answerPayment(await rider(), { taskIds: [t.id], answer: 'CONFIRMED' });
    expect(await stateOf(t.id)).toBe('CONFIRMED');
  });

  it('no answer within 7 days counts as received; a late dispute is refused', async () => {
    const t = await deliveredRide();
    await markPaid(await ngo(), [t.id]);
    await prisma.rescueTask.update({ where: { id: t.id }, data: { farePaidAt: new Date(Date.now() - 8 * 24 * 3_600_000) } });
    expect(await stateOf(t.id)).toBe('AUTO_CONFIRMED');
    await expect(answerPayment(await rider(), { taskIds: [t.id], answer: 'DISPUTED', reason: 'Never paid' })).rejects.toMatchObject({ status: 409 });
    expect(payState({ farePaidAt: null })).toBe('TO_PAY');
  });

  it('only the rider of the ride, only after it is marked paid', async () => {
    const t = await deliveredRide();
    await expect(answerPayment(await rider(), { taskIds: [t.id], answer: 'CONFIRMED' })).rejects.toMatchObject({ status: 409 });
    await markPaid(await ngo(), [t.id]);
    await expect(answerPayment(await user('volunteer2@foodrescue.test'), { taskIds: [t.id], answer: 'CONFIRMED' })).rejects.toMatchObject({ status: 404 });
  });

  it('through the API: a dispute needs a reason in words', async () => {
    const t = await deliveredRide();
    await markPaid(await ngo(), [t.id]);
    const tok = await login('volunteer@foodrescue.test');
    const noReason = await request(app).post('/api/riders/me/earnings/answer').set('Authorization', `Bearer ${tok}`).send({ taskIds: [t.id], answer: 'DISPUTED' });
    expect(noReason.status).toBe(400);
    const ok = await request(app).post('/api/riders/me/earnings/answer').set('Authorization', `Bearer ${tok}`).send({ taskIds: [t.id], answer: 'DISPUTED', reason: 'Cash never handed over' });
    expect(ok.status).toBe(200);
    const ngoTok = await login('ngo@foodrescue.test');
    expect((await request(app).post('/api/riders/me/earnings/answer').set('Authorization', `Bearer ${ngoTok}`).send({ taskIds: [t.id], answer: 'CONFIRMED' })).status).toBe(403);
  });

  it('an admin settles a dispute: NOT_PAID goes back to the NGO, PAID closes it', async () => {
    const a = await admin();
    const t1 = await deliveredRide();
    await markPaid(await ngo(), [t1.id]);
    await answerPayment(await rider(), { taskIds: [t1.id], answer: 'DISPUTED', reason: 'Wrong amount sent' });
    await resolvePayDispute(a, t1.id, { outcome: 'NOT_PAID', note: 'NGO had no receipt' });
    expect(await stateOf(t1.id)).toBe('TO_PAY');
    await expect(resolvePayDispute(a, t1.id, { outcome: 'PAID', note: 'again' })).rejects.toMatchObject({ status: 409 });

    const t2 = await deliveredRide();
    await markPaid(await ngo(), [t2.id]);
    await answerPayment(await rider(), { taskIds: [t2.id], answer: 'DISPUTED', reason: 'Not received' });
    await resolvePayDispute(a, t2.id, { outcome: 'PAID', note: 'JazzCash receipt seen' });
    expect(await stateOf(t2.id)).toBe('CONFIRMED');
    const adminTok = await login('admin@foodrescue.test');
    expect((await request(app).get('/api/admin/rider-pay/disputes').set('Authorization', `Bearer ${adminTok}`)).status).toBe(200);
  });

  it('the database refuses a dispute without a reason, or an answer before payment', async () => {
    const t = await deliveredRide();
    await expect(prisma.rescueTask.update({ where: { id: t.id }, data: { farePayAnswer: 'CONFIRMED', farePayAnsweredAt: new Date() } })).rejects.toThrow(/chk_task_fare_pay_answer/);
    await markPaid(await ngo(), [t.id]);
    await expect(prisma.rescueTask.update({ where: { id: t.id }, data: { farePayAnswer: 'DISPUTED', farePayAnsweredAt: new Date() } })).rejects.toThrow(/chk_task_fare_pay_answer/);
  });
});

