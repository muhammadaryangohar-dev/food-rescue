// Validation sweep of 2026-12-20: bad input gets a plain 400/409 answer, never a server error
// or a silently wrong record.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, prisma, acceptedScenario, user, arriveAndGetCode } from './helpers.js';
import { createApp } from '../src/app.js';
import { claimTask, confirmPickup } from '../src/modules/rescue/rescue.service.js';

const app = createApp();
const login = async (email) => (await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).body.token;
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const H = 3_600_000;

let admin, restaurant, ngo, marquee, rider;
beforeAll(async () => {
  await resetDb();
  [admin, restaurant, ngo, marquee, rider] = await Promise.all(['admin@foodrescue.test', 'restaurant@foodrescue.test', 'ngo@foodrescue.test', 'events@foodrescue.test', 'volunteer@foodrescue.test'].map(login));
});
afterAll(() => prisma.$disconnect());

describe('dates, filters and settings', () => {
  it('impossible calendar dates and reversed ranges are refused', async () => {
    expect((await request(app).get('/api/food/forecast?date=2026-02-31').set(auth(restaurant))).status).toBe(400);
    expect((await request(app).get('/api/food/forecast?date=2026-13-45').set(auth(restaurant))).status).toBe(400);
    expect((await request(app).get('/api/food/exceptions?from=2026-12-31&to=2026-01-01').set(auth(restaurant))).status).toBe(400);
    expect((await request(app).get('/api/food/exceptions?from=0001-01-01&to=9999-12-31').set(auth(restaurant))).status).toBe(400);
  });

  it('an unknown status filter is a 400, not a server error', async () => {
    expect((await request(app).get('/api/allocations?status=FOO').set(auth(admin))).status).toBe(400);
    expect((await request(app).get('/api/tasks/mine?status=NOPE').set(auth(rider))).status).toBe(400);
    expect((await request(app).get('/api/allocations?status=PROPOSED,ACCEPTED').set(auth(admin))).status).toBe(200);
  });

  it('settings: whole numbers in range, known keys only', async () => {
    const set = (key, value) => request(app).put(`/api/admin/config/${key}`).set(auth(admin)).send({ value });
    const route = await set('AVERAGE_SPEED_KMH', '0');
    expect(route.status).toBe(400);
    expect((await set('WEIGHT_FRESHNESS', '150')).status).toBe(400);
    expect((await set('OTP_MAX_ATTEMPTS', '1.5')).status).toBe(400);
    expect((await set('NOT_A_SETTING', '5')).status).toBe(400);
  });
});

describe('requests, events and listings', () => {
  it('a request needs at least 30 minutes and at most 14 days', async () => {
    const send = (ms) => request(app).post('/api/requests').set(auth(ngo)).send({ categoryId: 1, requestedQuantity: 10, requiredBy: new Date(Date.now() + ms).toISOString() });
    expect((await send(10 * 60_000)).status).toBe(400);
    expect((await send(30 * 24 * H)).status).toBe(400);
  });

  it('an event cannot be planned in the past or with a null date; names need letters', async () => {
    const send = (body) => request(app).post('/api/events').set(auth(marquee)).send({ name: 'Walima Dinner', venue: 'Hall A', expectedGuests: 100, date: new Date(Date.now() + 3 * 24 * H).toISOString(), ...body });
    expect((await send({ date: new Date(Date.now() - 3 * 24 * H).toISOString() })).status).toBe(400);
    expect((await send({ date: null })).status).toBe(400);
    expect((await send({ name: '1234' })).status).toBe(400);
    expect((await send({})).status).toBe(201);
  });

  it('a map point outside Islamabad and Rawalpindi, or half a point, is refused', async () => {
    const base = { categoryId: 1, description: 'Chicken pulao', confirmedQuantity: 20, preparedAt: new Date(Date.now() - 30 * 60_000).toISOString(), safeUntil: new Date(Date.now() + 4 * H).toISOString(), collectionDeadline: new Date(Date.now() + 3 * H).toISOString(), safetyConfirmed: true };
    expect((await request(app).post('/api/listings').set(auth(restaurant)).send({ ...base, latitude: 24.86, longitude: 67.0 })).status).toBe(400); // Karachi
    expect((await request(app).post('/api/listings').set(auth(restaurant)).send({ ...base, latitude: 33.7 })).status).toBe(400);
  });
});

describe('handover, documents and reasons', () => {
  it('a pickup of nothing is not a pickup', async () => {
    const s = await acceptedScenario();
    const hassan = await user('volunteer@foodrescue.test');
    await claimTask(hassan, s.task.id);
    const code = await arriveAndGetCode(hassan, s.task.id, 'PICKUP');
    await expect(confirmPickup(await user('restaurant@foodrescue.test'), s.task.id, { code, quantity: 0, reasonCode: 'OTHER', note: 'nothing' })).rejects.toMatchObject({ status: 400 });
    await prisma.rescueTask.update({ where: { id: s.task.id }, data: { status: 'CANCELLED' } });
  });

  it('a file must really be the picture type it claims', async () => {
    const fake = Buffer.from('this is not a picture at all').toString('base64');
    const res = await request(app).post('/api/documents').set(auth(rider)).send({ kind: 'RIDER_FACE', mimeType: 'image/png', dataBase64: fake });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/not a real/);
  });

  it('reason codes are only the listed ones ("constructor" is not a reason)', async () => {
    const res = await request(app).post('/api/food/records/extra').set(auth(restaurant)).send({ foodItemId: 1, date: new Date().toISOString().slice(0, 10), servings: 5, reasonCode: 'constructor' });
    expect(res.status).toBe(400);
  });

  it('one number plate, one vehicle; a motorbike carries at most 80 servings', async () => {
    expect((await request(app).post('/api/riders/me/vehicles').set(auth(rider)).send({ type: 'CAR', registrationNumber: 'DEMO-100' })).status).toBe(409);
    expect((await request(app).post('/api/riders/me/vehicles').set(auth(rider)).send({ type: 'MOTORBIKE', maxServings: 300 })).status).toBe(400);
  });
});

describe('review fixes (2026-12-20)', () => {
  it('a planned event can still be corrected the day after (unchanged date), but not moved into the past', async () => {
    const created = await request(app).post('/api/events').set(auth(marquee)).send({ name: 'Mehndi Night', venue: 'Hall B', expectedGuests: 120, date: new Date(Date.now() + 2 * 24 * H).toISOString() });
    const id = created.body.event.id;
    const yesterday = new Date(Date.now() - 20 * H);
    await prisma.event.update({ where: { id }, data: { date: yesterday } });
    expect((await request(app).patch(`/api/events/${id}`).set(auth(marquee)).send({ expectedGuests: 150, date: yesterday.toISOString() })).status).toBe(200);
    expect((await request(app).patch(`/api/events/${id}`).set(auth(marquee)).send({ date: new Date(Date.now() - 5 * 24 * H).toISOString() })).status).toBe(400);
  });

  it('an approved rider\'s no-shows can be reset even without uploaded documents', async () => {
    const owais = await prisma.user.findFirst({ where: { name: 'Muhammad Owais' }, include: { volunteerProfile: true } });
    await prisma.volunteerProfile.update({ where: { id: owais.volunteerProfile.id }, data: { noShowCount: 2 } });
    const res = await request(app).patch(`/api/admin/volunteers/${owais.volunteerProfile.id}/verification`).set(auth(admin)).send({ status: 'VERIFIED', resetNoShows: true });
    expect(res.status).toBe(200);
    expect((await prisma.volunteerProfile.findUnique({ where: { id: owais.volunteerProfile.id } })).noShowCount).toBe(0);
  });
});

describe('listing times: 2 hours to collect, 3 hours to serve (option A, 2026-12-20)', () => {
  const at = (h) => new Date(Date.now() + h * H).toISOString();
  const post = (body) => request(app).post('/api/listings').set(auth(restaurant)).send({ categoryId: 1, description: 'Chicken karahi', confirmedQuantity: 20, safetyConfirmed: true, preparedAt: at(-0.5), ...body });
  it('refuses a collect window under 2 hours and less than 3 hours to serve; accepts a valid listing', async () => {
    const short = await post({ collectionDeadline: at(1), safeUntil: at(5) }); // only 1.5 h to collect
    expect(short.status).toBe(400);
    expect(short.body.error.details.code).toBe('COLLECT_WINDOW');
    const tight = await post({ collectionDeadline: at(3), safeUntil: at(5) }); // only 2 h to serve
    expect(tight.status).toBe(400);
    expect(tight.body.error.details.code).toBe('SERVE_WINDOW');
    expect((await post({ collectionDeadline: at(2), safeUntil: at(5.25) })).status).toBe(201);
  });
  it('4-hour foods (salads) use a scaled window: 1 hour to collect, 2 hours to serve', async () => {
    const salad = await prisma.foodCategory.findUnique({ where: { name: 'Salads and raita' } });
    const res = await post({ categoryId: salad.id, preparedAt: at(-0.25), collectionDeadline: at(1), safeUntil: at(3.5) });
    expect(res.status).toBe(201);
    expect((await post({ categoryId: salad.id, preparedAt: at(-0.25), collectionDeadline: at(2), safeUntil: at(3.5) })).body.error.details.code).toBe('SERVE_WINDOW');
  });
});
