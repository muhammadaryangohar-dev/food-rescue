// Backup pickup code (2026-12-21). Normal way: the collector presses "I have arrived", SEES the
// pickup code, and the restaurant / marquee ENTERS it. Backup way (collector's screen not
// working): the restaurant makes a backup code, SEES it and reads it out; the collector ENTERS it.
// The person who sees a code never enters it, so nobody can confirm a pickup alone.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, acceptedScenario, arriveAndGetCode, prisma, user } from './helpers.js';
import { confirmPickup, claimTask, getTask, makeBackupPickupCode, unlockTask } from '../src/modules/rescue/rescue.service.js';
import { deriveOtp } from '../src/lib/otp.js';
import { createApp } from '../src/app.js';

beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

const vol = () => user('volunteer@foodrescue.test');
const restaurant = () => user('restaurant@foodrescue.test');
const ngoUser = () => user('ngo@foodrescue.test');
const wrong = (code) => (code === '000000' ? '111111' : '000000');

/** Accepted and claimed by the rider; the rider has NOT pressed "I have arrived". */
async function claimed() {
  const s = await acceptedScenario({ quantity: 20 });
  await claimTask(await vol(), s.task.id);
  return s;
}
/** The backup code the restaurant sees after making it. */
async function makeBackup(taskId) {
  const view = await makeBackupPickupCode(await restaurant(), taskId);
  return view.codes.backupPickupCode;
}

describe('the rider can never confirm a pickup alone', () => {
  it('the rider cannot enter the code shown on their own screen', async () => {
    const s = await claimed();
    const own = await arriveAndGetCode(await vol(), s.task.id, 'PICKUP');
    await expect(confirmPickup(await vol(), s.task.id, { code: own, quantity: 20 })).rejects.toMatchObject({ status: 409, details: { code: 'GIVER_ENTERS_CODE' } });
    expect((await prisma.rescueTask.findUnique({ where: { id: s.task.id } })).status).toBe('CLAIMED');
    // The normal way still works: the restaurant enters the rider's code
    const { task } = await confirmPickup(await restaurant(), s.task.id, { code: own, quantity: 20 });
    expect(task.status).toBe('PICKED_UP');
  });

  it('the restaurant cannot use its own backup code either', async () => {
    const s = await claimed();
    const backup = await makeBackup(s.task.id);
    // The rider has not shown a code, so the restaurant has nothing it may enter
    await expect(confirmPickup(await restaurant(), s.task.id, { code: backup, quantity: 20 })).rejects.toMatchObject({ details: { code: 'NOT_ARRIVED' } });
  });
});

describe('backup way', () => {
  it('only the restaurant sees the backup code; the rider is told and enters it; history says backup', async () => {
    const s = await claimed();
    const backup = await makeBackup(s.task.id);
    expect(backup).toMatch(/^\d{6}$/);
    const row = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
    expect(row.pickupBackupOtpHash).not.toBe(backup); // stored as a hash only
    expect(row.pickupBackupExpiresAt - Date.now()).toBeLessThanOrEqual(5 * 60_000 + 1000);
    expect(row.arrivedAtPickupAt).not.toBeNull();

    const riderView = await getTask(await vol(), s.task.id);
    expect(riderView.codes.backupPickupCode).toBeUndefined();
    expect(riderView.codeStatus.pickupBackup).toBe('ACTIVE');
    expect((await getTask(await ngoUser(), s.task.id)).codes.backupPickupCode).toBeUndefined();
    expect((await getTask(await user('admin@foodrescue.test'), s.task.id)).codes.backupPickupCode).toBeUndefined();
    expect(JSON.stringify(riderView)).not.toContain(row.pickupBackupNonce);
    const rider = await vol();
    expect(await prisma.notification.count({ where: { userId: rider.id, type: 'BACKUP_PICKUP_CODE', message: { contains: `task #${s.task.id}.` } } })).toBe(1);

    const { task } = await confirmPickup(rider, s.task.id, { code: backup, quantity: 20 });
    expect(task.status).toBe('PICKED_UP');
    expect(task.codeStatus.pickupBackup).toBe('USED');
    const history = await prisma.statusHistory.findFirst({ where: { entity: 'TASK', entityId: s.task.id, toStatus: 'PICKED_UP' } });
    expect(history.reason).toMatch(/backup code/);
    // The restaurant then adds its own count, as in the normal way
    await confirmPickup(await restaurant(), s.task.id, { quantity: 20 });
    const h = await prisma.handoverRecord.findFirst({ where: { taskId: s.task.id, type: 'PICKUP' } });
    expect(h).toMatchObject({ giverQuantity: 20, receiverQuantity: 20 });
  });

  it('an expired backup code is refused; a new one replaces the old one', async () => {
    const s = await claimed();
    const first = await makeBackup(s.task.id);
    await prisma.rescueTask.update({ where: { id: s.task.id }, data: { pickupBackupExpiresAt: new Date(Date.now() - 1000) } });
    await expect(confirmPickup(await vol(), s.task.id, { code: first, quantity: 20 })).rejects.toMatchObject({ status: 410 });
    const second = await makeBackup(s.task.id);
    if (second !== first) {
      await expect(confirmPickup(await vol(), s.task.id, { code: first, quantity: 20 })).rejects.toMatchObject({ code: 'WRONG_CODE' });
    }
    const { task } = await confirmPickup(await vol(), s.task.id, { code: second, quantity: 20 });
    expect(task.status).toBe('PICKED_UP');
  });

  it('wrong backup codes count towards the lock; the admin unlock restores it', async () => {
    const s = await claimed();
    const backup = await makeBackup(s.task.id);
    for (let i = 1; i <= 4; i++) {
      await expect(confirmPickup(await vol(), s.task.id, { code: wrong(backup), quantity: 20 })).rejects.toMatchObject({ details: { attemptsLeft: 5 - i } });
    }
    await expect(confirmPickup(await vol(), s.task.id, { code: wrong(backup), quantity: 20 })).rejects.toMatchObject({ status: 423 });
    await expect(makeBackupPickupCode(await restaurant(), s.task.id)).rejects.toMatchObject({ status: 423 });
    await unlockTask(await user('admin@foodrescue.test'), s.task.id);
    const { task } = await confirmPickup(await vol(), s.task.id, { code: backup, quantity: 20 });
    expect(task.status).toBe('PICKED_UP');
  });

  it('a short count by the rider still needs a reason', async () => {
    const s = await claimed();
    const backup = await makeBackup(s.task.id);
    await expect(confirmPickup(await vol(), s.task.id, { code: backup, quantity: 15 })).rejects.toMatchObject({ details: { code: 'REASON_REQUIRED' } });
    const { task } = await confirmPickup(await vol(), s.task.id, { code: backup, quantity: 15, reasonCode: 'RIDER_COULD_NOT_CARRY' });
    expect(task.status).toBe('PICKED_UP');
  });

  it('NGO self-collect: the NGO collector can enter the backup code too', async () => {
    const s = await acceptedScenario({ quantity: 20, selfCollect: true });
    const backup = await makeBackup(s.task.id);
    const { task } = await confirmPickup(await ngoUser(), s.task.id, { code: backup, quantity: 20 });
    expect(task.status).toBe('PICKED_UP');
  });
});

describe('who may make a backup code, and when', () => {
  it('only the restaurant giving the food', async () => {
    const s = await claimed();
    await expect(makeBackupPickupCode(await vol(), s.task.id)).rejects.toMatchObject({ status: 403 });
    await expect(makeBackupPickupCode(await ngoUser(), s.task.id)).rejects.toMatchObject({ status: 403 });
    await expect(makeBackupPickupCode(await user('events@foodrescue.test'), s.task.id)).rejects.toMatchObject({ status: 403 });
  });

  it('not before a collector has the task, and not after the pickup', async () => {
    const s = await acceptedScenario({ quantity: 20 });
    await expect(makeBackupPickupCode(await restaurant(), s.task.id)).rejects.toMatchObject({ status: 409 });
    await claimTask(await vol(), s.task.id);
    const code = await arriveAndGetCode(await vol(), s.task.id, 'PICKUP');
    await confirmPickup(await restaurant(), s.task.id, { code, quantity: 20 });
    await expect(makeBackupPickupCode(await restaurant(), s.task.id)).rejects.toMatchObject({ status: 409 });
  });

  it('not for food past its safe-until time', async () => {
    const s = await claimed();
    await prisma.surplusListing.update({ where: { id: s.listing.id }, data: { safeUntil: new Date(Date.now() - 1000), collectionDeadline: new Date(Date.now() - 2000) } });
    await expect(makeBackupPickupCode(await restaurant(), s.task.id)).rejects.toMatchObject({ status: 410 });
  });

  it('through the API: the restaurant gets the code, a rider is refused', async () => {
    const app = createApp();
    const login = async (email) => (await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).body.token;
    const s = await claimed();
    const res = await request(app).post(`/api/tasks/${s.task.id}/backup-code`).set('Authorization', `Bearer ${await login('restaurant@foodrescue.test')}`);
    expect(res.status).toBe(200);
    const row = await prisma.rescueTask.findUnique({ where: { id: s.task.id } });
    expect(res.body.task.codes.backupPickupCode).toBe(deriveOtp(row.pickupBackupNonce, 'PICKUP_BACKUP'));
    const riderRes = await request(app).post(`/api/tasks/${s.task.id}/backup-code`).set('Authorization', `Bearer ${await login('volunteer@foodrescue.test')}`);
    expect(riderRes.status).toBe(403);
  });
});
