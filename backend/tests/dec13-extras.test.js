// Suggested extras of 2026-12-13: code-key fingerprint, rider face photo for the
// restaurant, blocked riders cannot collect, trips split by distance and paid once,
// rider-check reminders, live location kept only while needed, code status.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, makeRequest, acceptedScenario, arriveAndGetCode, prisma, user, inHours, giverPickup } from './helpers.js';
import { createApp } from '../src/app.js';
import { createListing } from '../src/modules/listings/listing.service.js';
import { createAllocation, acceptAllocation } from '../src/modules/allocations/allocation.service.js';
import { claimTask, confirmPickup, confirmDelivery, getTask, arrive } from '../src/modules/rescue/rescue.service.js';
import { setVolunteerApproval } from '../src/modules/notifications-admin/admin.service.js';
import { runSweep } from '../src/modules/allocations/sweep.service.js';
import { fareForKm } from '../src/lib/fares.js';
import { deriveOtp } from '../src/lib/otp.js';

const app = createApp();
const login = async (email) => (await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).body.token;
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const listingFor = async (email, quantity = 30) =>
  createListing(await user(email), {
    categoryId: 1, description: 'Test food', confirmedQuantity: quantity,
    preparedAt: new Date(Date.now() - 30 * 60_000), safeUntil: inHours(5.25), collectionDeadline: inHours(2), safetyConfirmed: true,
  });

/** Two accepted tasks for Rizq from two donors. */
async function twoTasks(donorA, donorB) {
  const r = await makeRequest({ quantity: 40, requiredHours: 4 });
  const ngo = await user('ngo@foodrescue.test');
  const ids = [];
  for (const email of [donorA, donorB]) {
    const a = await createAllocation({ listingId: (await listingFor(email)).id, requestId: r.id, quantity: 20 });
    ids.push((await acceptAllocation(ngo, a.id)).task.id);
  }
  return ids;
}

// Hassan may hold only 2 tasks, and a pooled trip needs none: finished tests free theirs
const release = (ids) => prisma.rescueTask.updateMany({ where: { id: { in: ids } }, data: { status: 'CANCELLED' } });

beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

describe('1. shared code key', () => {
  it('the health check shows a short fingerprint of the code key, never the key', async () => {
    const res = await request(app).get('/api/health');
    expect(res.body.codeKey).toMatch(/^[0-9a-f]{8}$/);
    expect(JSON.stringify(res.body)).not.toContain(process.env.JWT_SECRET);
  });
});

describe('3 and 10. the restaurant sees who is collecting, and whether the code is still valid', () => {
  it("shows the rider's face photo to the restaurant of an active task only", async () => {
    const hassanTok = await login('volunteer@foodrescue.test');
    const up = await request(app).post('/api/documents').set(auth(hassanTok)).send({ kind: 'RIDER_FACE', mimeType: 'image/png', dataBase64: PNG });
    expect(up.status).toBe(201);
    const s = await acceptedScenario();
    await claimTask(await user('volunteer@foodrescue.test'), s.task.id);
    const view = await getTask(await user('restaurant@foodrescue.test'), s.task.id);
    expect(view.collectorFace).toEqual({ documentId: up.body.document.id });
    expect((await request(app).get(`/api/documents/${up.body.document.id}/file`).set(auth(await login('restaurant@foodrescue.test')))).status).toBe(200);
    expect((await request(app).get(`/api/documents/${up.body.document.id}/file`).set(auth(await login('usmania@foodrescue.test')))).status).toBe(403);
    await release([s.task.id]);
  });

  it('code status: NONE before arriving, ACTIVE after, EXPIRED when it ran out', async () => {
    const s = await acceptedScenario();
    const hassan = await user('volunteer@foodrescue.test');
    await claimTask(hassan, s.task.id);
    const restaurant = await user('restaurant@foodrescue.test');
    expect((await getTask(restaurant, s.task.id)).codeStatus.pickup).toBe('NONE');
    await arriveAndGetCode(hassan, s.task.id, 'PICKUP');
    expect((await getTask(restaurant, s.task.id)).codeStatus.pickup).toBe('ACTIVE');
    await prisma.rescueTask.update({ where: { id: s.task.id }, data: { pickupCodeExpiresAt: new Date(Date.now() - 1000) } });
    const view = await getTask(restaurant, s.task.id);
    expect(view.codeStatus.pickup).toBe('EXPIRED');
    expect(view.codes.pickupCode).toBeUndefined(); // the restaurant never sees the code itself
    await release([s.task.id]);
  });
});

describe('4. a blocked rider cannot collect', () => {
  it('blocking releases claimed tasks and refuses arrival', async () => {
    const owais = await user('muhammad-owais@foodrescue.test'); // Saylani rider
    const listing = await listingFor('usmania@foodrescue.test');
    const r = await makeRequest({ quantity: 20, email: 'saylani@foodrescue.test' });
    const a = await createAllocation({ listingId: listing.id, requestId: r.id, quantity: 20 });
    const task = (await acceptAllocation(await user('saylani@foodrescue.test'), a.id)).task;
    await claimTask(owais, task.id);
    await setVolunteerApproval(owais.volunteerProfile.id, 'REJECTED', { reasonCode: 'BAD_CUSTOMER_EXPERIENCE' });
    const fresh = await prisma.rescueTask.findUnique({ where: { id: task.id } });
    expect(fresh).toMatchObject({ status: 'OPEN', volunteerId: null });
    await expect(arrive(await user('muhammad-owais@foodrescue.test'), task.id, { stop: 'PICKUP' })).rejects.toThrow();
  });
});

describe('6 and 7. pooled trips: split by distance, paid once', () => {
  it('pickups far apart (F-7 and Saddar, Rawalpindi) do not form one trip', async () => {
    const ids = await twoTasks('kabul-restaurant@foodrescue.test', 'butt-karahi-saddar@foodrescue.test');
    const trips = (await request(app).get('/api/tasks/trips?all=true').set(auth(await login('volunteer@foodrescue.test')))).body.trips;
    expect(trips.some((t) => ids.every((id) => t.taskIds.includes(id)))).toBe(false);
    await release(ids);
  });

  it('a trip of nearby pickups is paid once by its route plus a bonus per extra pickup, shared by its stops', async () => {
    const ids = await twoTasks('restaurant@foodrescue.test', 'kabul-restaurant@foodrescue.test'); // Blue Area + F-7
    const tok = await login('volunteer@foodrescue.test');
    const rizqId = (await user('ngo@foodrescue.test')).organisationId;
    const claim = await request(app).post(`/api/tasks/trips/${rizqId}/claim`).set(auth(tok)).send({ taskIds: ids });
    expect(claim.status).toBe(200);
    const hassan = await user('volunteer@foodrescue.test');
    for (const id of ids) await giverPickup(id, await arriveAndGetCode(hassan, id, 'PICKUP'), 20);
    // One arrival at the NGO makes one code for the whole trip (testing issue 7)
    const code = await arriveAndGetCode(hassan, ids[0], 'DROPOFF');
    const res = await request(app).post('/api/tasks/trips/deliver').set(auth(tok)).send({ code, items: ids.map((taskId) => ({ taskId, quantity: 20 })) });
    expect(res.status).toBe(200);
    const tasks = await prisma.rescueTask.findMany({ where: { id: { in: ids } } });
    expect(tasks.every((t) => t.status === 'DELIVERED')).toBe(true);
    expect(new Set(tasks.map((t) => t.tripKey)).size).toBe(1);
    // 2026-12-22 (testing issue 8): route fare + Rs 100 for the second pickup, shared equally
    const total = fareForKm(tasks[0].tripKm) + 100;
    expect(tasks.map((t) => t.fareRs).reduce((x, y) => x + y, 0)).toBe(total);
    expect(tasks.map((t) => t.fareRs)).toEqual([total / 2, total / 2]);
  });
});

describe('testing issue 7: one delivery code per pooled trip', () => {
  const tripOfTwo = async () => {
    const ids = await twoTasks('restaurant@foodrescue.test', 'kabul-restaurant@foodrescue.test'); // Blue Area + F-7
    const tok = await login('volunteer@foodrescue.test');
    const rizqId = (await user('ngo@foodrescue.test')).organisationId;
    expect((await request(app).post(`/api/tasks/trips/${rizqId}/claim`).set(auth(tok)).send({ taskIds: ids })).status).toBe(200);
    return { ids, tok, hassan: await user('volunteer@foodrescue.test') };
  };

  it('the NGO step waits until every stop is collected, then all stops share one code', async () => {
    const { ids, hassan } = await tripOfTwo();
    await giverPickup(ids[0], await arriveAndGetCode(hassan, ids[0], 'PICKUP'), 20);
    await expect(arrive(hassan, ids[0], { stop: 'DROPOFF' })).rejects.toThrow(/Collect every stop/);
    await giverPickup(ids[1], await arriveAndGetCode(hassan, ids[1], 'PICKUP'), 20);
    await arrive(hassan, ids[1], { stop: 'DROPOFF' });
    const tasks = await prisma.rescueTask.findMany({ where: { id: { in: ids } } });
    expect(new Set(tasks.map((t) => t.deliveryOtpHash)).size).toBe(1);
    expect(tasks.every((t) => t.arrivedAtDropoffAt)).toBe(true);
    // The NGO is told once about the whole trip
    const ngoUser = await user('ngo@foodrescue.test');
    const note = await prisma.notification.findFirst({ where: { userId: ngoUser.id, message: { contains: 'pooled trip has arrived' } }, orderBy: { id: 'desc' } });
    expect(note.message).toContain(`#${ids[0]}`);
    // The code still works stop by stop too (older screens)
    await confirmDelivery(hassan, ids[0], { code: deriveOtp(tasks[0].deliveryNonce, 'DELIVERY'), quantity: 20 });
    expect((await prisma.rescueTask.findUnique({ where: { id: ids[0] } })).status).toBe('DELIVERED');
    await release([ids[1]]);
  });

  it('a wrong code delivers nothing; a short count needs a reason and is flagged per stop', async () => {
    const { ids, tok, hassan } = await tripOfTwo();
    for (const id of ids) await giverPickup(id, await arriveAndGetCode(hassan, id, 'PICKUP'), 20);
    const code = await arriveAndGetCode(hassan, ids[0], 'DROPOFF');
    const wrong = code === '000000' ? '111111' : '000000';
    const bad = await request(app).post('/api/tasks/trips/deliver').set(auth(tok)).send({ code: wrong, items: ids.map((taskId) => ({ taskId, quantity: 20 })) });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('WRONG_CODE');
    expect((await prisma.rescueTask.findMany({ where: { id: { in: ids }, status: 'DELIVERED' } })).length).toBe(0);

    const noReason = await request(app).post('/api/tasks/trips/deliver').set(auth(tok)).send({ code, items: [{ taskId: ids[0], quantity: 20 }, { taskId: ids[1], quantity: 15 }] });
    expect(noReason.status).toBe(400);
    expect(noReason.body.error.details.taskId).toBe(ids[1]);
    expect((await prisma.rescueTask.findMany({ where: { id: { in: ids }, status: 'DELIVERED' } })).length).toBe(0); // all or nothing

    const ok = await request(app).post('/api/tasks/trips/deliver').set(auth(tok))
      .send({ code, items: [{ taskId: ids[0], quantity: 20 }, { taskId: ids[1], quantity: 15, reasonCode: 'DAMAGED_ON_THE_WAY' }] });
    expect(ok.status).toBe(200);
    const short = await prisma.handoverRecord.findFirst({ where: { taskId: ids[1], type: 'DELIVERY' } });
    expect(short.giverQuantity).toBe(15);
    expect(short.flaggedAt).not.toBeNull();
  });

  it('another rider cannot deliver the trip', async () => {
    const { ids, hassan } = await tripOfTwo();
    for (const id of ids) await giverPickup(id, await arriveAndGetCode(hassan, id, 'PICKUP'), 20);
    const code = await arriveAndGetCode(hassan, ids[0], 'DROPOFF');
    const other = await request(app).post('/api/tasks/trips/deliver').set(auth(await login('volunteer2@foodrescue.test'))).send({ code, items: ids.map((taskId) => ({ taskId, quantity: 20 })) });
    expect(other.status).toBe(403);
    await release(ids);
  });
});

describe('8. riders waiting too long for the admin check', () => {
  it('admins are reminded once after RIDER_CHECK_HOURS', async () => {
    const res = await request(app).post('/api/auth/register').send({
      name: 'Waiting Rider', email: 'waiting@test.local', password: 'Password123', phone: '0300-0011223', role: 'VOLUNTEER',
      volunteer: { cnic: '99999-5555555-5', vehicleType: 'CAR', drivingLicenceNumber: 'RWP-DL-55555', emergencyContactName: 'Ahmed Khan', emergencyContactPhone: '0300-0011224', acceptConduct: true },
    });
    expect(res.status).toBe(201);
    await prisma.user.update({ where: { email: 'waiting@test.local' }, data: { createdAt: new Date(Date.now() - 25 * 3_600_000) } });
    const admin = await user('admin@foodrescue.test');
    const before = await prisma.notification.count({ where: { userId: admin.id, message: { contains: 'waited more than' } } });
    expect((await runSweep()).riderCheckReminders).toBeGreaterThanOrEqual(1);
    expect(await prisma.notification.count({ where: { userId: admin.id, message: { contains: 'waited more than' } } })).toBe(before + 1);
    expect((await runSweep()).riderCheckReminders).toBe(0); // only once
  });
});

describe('9. live location is kept only while needed', () => {
  it('going off duty clears it, and an old position is cleared by the sweep', async () => {
    const tok = await login('volunteer2@foodrescue.test');
    await request(app).patch('/api/riders/me/location').set(auth(tok)).send({ latitude: 33.72, longitude: 73.05 });
    await request(app).patch('/api/riders/me/duty').set(auth(tok)).send({ onDuty: false });
    expect((await user('volunteer2@foodrescue.test')).volunteerProfile.liveLatitude).toBeNull();
    await request(app).patch('/api/riders/me/duty').set(auth(tok)).send({ onDuty: true });

    await request(app).patch('/api/riders/me/location').set(auth(tok)).send({ latitude: 33.72, longitude: 73.05 });
    const v = await user('volunteer2@foodrescue.test');
    await prisma.volunteerProfile.update({ where: { id: v.volunteerProfile.id }, data: { liveLocationAt: new Date(Date.now() - 60 * 60_000) } });
    await runSweep();
    expect((await user('volunteer2@foodrescue.test')).volunteerProfile.liveLatitude).toBeNull();
  });
});

describe('5. map warm-up', () => {
  it('admin can start it; with maps off (tests) it finishes using straight lines', async () => {
    const admin = await login('admin@foodrescue.test');
    const start = await request(app).post('/api/admin/maps/warm').set(auth(admin)).send({});
    expect(start.status).toBe(202);
    expect(start.body.maps.mapsEnabled).toBe(false);
    expect((await request(app).post('/api/admin/maps/warm').set(auth(await login('ngo@foodrescue.test'))).send({})).status).toBe(403);
  });
});

describe('map line: road path and the rider on the way', () => {
  it('involved people get the path and the rider\'s minutes to the next stop; others are refused', async () => {
    const s = await acceptedScenario();
    const hassan = await user('volunteer@foodrescue.test');
    await claimTask(hassan, s.task.id);
    const riderTok = await login('volunteer@foodrescue.test');
    await request(app).patch('/api/riders/me/location').set(auth(riderTok)).send({ latitude: 33.70, longitude: 73.05 });

    const res = await request(app).get(`/api/tasks/${s.task.id}/route`).set(auth(await login('restaurant@foodrescue.test')));
    expect(res.status).toBe(200);
    const { route } = res.body;
    expect(route.available).toBe(true);
    expect(route.stops.line.length).toBeGreaterThanOrEqual(2);
    expect(route.stops.source).toBe('STRAIGHT'); // maps are off in tests
    expect(route.stops.minutes).toBeGreaterThan(0);
    expect(route.approach).toMatchObject({ to: 'PICKUP' });
    expect(route.approach.minutes).toBeGreaterThan(0);

    expect((await request(app).get(`/api/tasks/${s.task.id}/route`).set(auth(riderTok))).body.route.approach.to).toBe('PICKUP');
    expect((await request(app).get(`/api/tasks/${s.task.id}/route`).set(auth(await login('usmania@foodrescue.test')))).status).toBe(403);
    await release([s.task.id]);
  });
});
