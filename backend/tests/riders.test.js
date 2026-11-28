// Food Riders (role VOLUNTEER): sign-up checks, applications to organisations, the
// organisation's decisions, claim rules (duty, capacity, active tasks, priority,
// suspension, admin block), accountability (late unclaim, warnings, expiry) and ratings.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, setConfig, makeRequest, acceptedScenario, prisma, user, inHours } from './helpers.js';
import { createApp } from '../src/app.js';
import { createListing } from '../src/modules/listings/listing.service.js';
import { createAllocation, acceptAllocation } from '../src/modules/allocations/allocation.service.js';
import { claimTask, unclaimTask, confirmPickup, confirmDelivery } from '../src/modules/rescue/rescue.service.js';
import { runSweep } from '../src/modules/allocations/sweep.service.js';
import { deriveOtp } from '../src/lib/otp.js';
import { inWorkingHours } from '../src/lib/riders.js';

const app = createApp();
const login = async (email) => (await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).body.token;
const auth = (token) => ({ Authorization: `Bearer ${token}` });
const notices = (email, type) => prisma.notification.count({ where: { type, user: { email } } });

const signup = (overrides = {}) => ({
  name: 'Test Rider',
  email: `rider${Math.floor(Math.random() * 1e9)}@test.local`,
  password: 'Password123',
  phone: '0300-0099001',
  role: 'VOLUNTEER',
  volunteer: { cnic: '99999-1234567-8', vehicleType: 'MOTORBIKE', emergencyContactName: 'Father of Test Rider', emergencyContactPhone: '0300-0099002', acceptConduct: true, ...overrides },
});

/** Release whatever a rider holds, so a test starts from a clean slate. */
async function releaseAll(email) {
  const rider = await user(email);
  const held = await prisma.rescueTask.findMany({ where: { volunteerId: rider.volunteerProfile.id, status: 'CLAIMED' } });
  for (const t of held) await unclaimTask(rider, t.id);
}

/** An accepted task from a given donor account (food from that restaurant to Rizq). */
async function taskFrom(donorEmail, { quantity = 20, safeHours = 4, ngoEmail = 'ngo@foodrescue.test' } = {}) {
  const listing = await createListing(await user(donorEmail), {
    categoryId: 1, description: 'Test food', confirmedQuantity: quantity + 10,
    preparedAt: new Date(Date.now() - 30 * 60_000), safeUntil: inHours(safeHours), collectionDeadline: inHours(Math.min(3, safeHours - 0.25)), safetyConfirmed: true,
  });
  const r = await makeRequest({ quantity, email: ngoEmail });
  const a = await createAllocation({ listingId: listing.id, requestId: r.id, quantity });
  return (await acceptAllocation(await user(ngoEmail), a.id)).task;
}

beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

describe('sign-up', () => {
  it('needs CNIC, vehicle, emergency contact and the code of conduct', async () => {
    for (const missing of ['cnic', 'vehicleType', 'emergencyContactPhone']) {
      const body = signup();
      delete body.volunteer[missing];
      expect((await request(app).post('/api/auth/register').send(body)).status).toBe(400);
    }
    expect((await request(app).post('/api/auth/register').send(signup({ acceptConduct: false }))).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send(signup({ cnic: '12345' }))).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send(signup({ emergencyContactPhone: '0300-0099001' }))).status).toBe(400); // own phone
  });

  it('stores only a fingerprint of the CNIC, and one CNIC can have only one account', async () => {
    const res = await request(app).post('/api/auth/register').send(signup());
    expect(res.status).toBe(201);
    expect(res.body.user.verified).toBe(false);
    expect(res.body.user.volunteerProfile).toMatchObject({ cnicLast4: '5678', vehicleType: 'MOTORBIKE', maxServings: 40, onDuty: false });
    expect(res.body.user.volunteerProfile.cnicHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('1234567');

    const again = await request(app).post('/api/auth/register').send(signup({ cnic: '9999912345678' })); // same CNIC without dashes
    expect(again.status).toBe(409);
    expect(again.body.error.message).toMatch(/CNIC/);
  });
});

describe('profile edits', () => {
  it('working hours can be cleared back to "any time", but not half set', async () => {
    const tok = await login('muhammad-owais@foodrescue.test'); // 12-18
    expect((await request(app).patch('/api/auth/me').set(auth(tok)).send({ volunteer: { availableFromHour: null } })).status).toBe(400);
    const res = await request(app).patch('/api/auth/me').set(auth(tok)).send({ volunteer: { availableFromHour: null, availableToHour: null } });
    expect(res.status).toBe(200);
    expect(res.body.user.volunteerProfile).toMatchObject({ availableFromHour: null, availableToHour: null });
    await request(app).patch('/api/auth/me').set(auth(tok)).send({ volunteer: { availableFromHour: 12, availableToHour: 18 } });
  });

  it("the emergency contact cannot be the rider's own phone, also when editing the profile", async () => {
    const tok = await login('muhammad-owais@foodrescue.test');
    const me = (await request(app).get('/api/auth/me').set(auth(tok))).body.user;
    expect((await request(app).patch('/api/auth/me').set(auth(tok)).send({ volunteer: { emergencyContactPhone: me.phone } })).status).toBe(400);
    expect((await request(app).patch('/api/auth/me').set(auth(tok)).send({ phone: me.volunteerProfile.emergencyContactPhone })).status).toBe(400);
  });
});

describe('applications and organisation decisions', () => {
  let rider, membershipId;
  beforeAll(async () => {
    const res = await request(app).post('/api/auth/register').send(signup({ cnic: '99999-7654321-0' }));
    rider = res.body.token;
  });

  it('a new rider cannot claim until an organisation approves them', async () => {
    const res = await request(app).get('/api/tasks/available').set(auth(rider));
    expect(res.status).toBe(403);
    expect(res.body.error.message).toMatch(/approval/);
  });

  it('applies to at most 3 verified organisations', async () => {
    const orgs = (await request(app).get('/api/riders/organisations').set(auth(rider))).body.organisations;
    expect(orgs.every((o) => ['NGO', 'RESTAURANT', 'MARQUEE_CATERER'].includes(o.type))).toBe(true);
    const id = (name) => orgs.find((o) => o.name === name).id;
    const pendingOrg = await prisma.organisation.findFirst({ where: { verificationStatus: 'PENDING' } });
    expect((await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: pendingOrg.id })).status).toBe(409);

    const first = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id('Rizq'), note: 'I have a motorbike and live in F-8' });
    expect(first.status).toBe(201);
    membershipId = first.body.application.id;
    expect((await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id('Rizq') })).status).toBe(409); // twice
    for (const name of ['Savour Foods', 'Usmania Restaurant']) {
      expect((await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id(name) })).status).toBe(201);
    }
    const fourth = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id('Kabul Restaurant') });
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.details.code).toBe('TOO_MANY_ORGANISATIONS');
  });

  it('the organisation sees the applicant (emergency contact hidden until approved) and must confirm the CNIC check', async () => {
    const ngo = await login('ngo@foodrescue.test'); // Rizq
    const list = (await request(app).get('/api/riders/organisation?status=PENDING').set(auth(ngo))).body.riders;
    const mine = list.find((m) => m.id === membershipId);
    expect(mine.rider).toMatchObject({ name: 'Test Rider', cnicLast4: '3210', vehicleType: 'MOTORBIKE' }); // CNIC 99999-7654321-0
    expect(mine.rider.emergencyContact).toBeNull();

    // Another organisation cannot decide on Rizq's applicant
    expect((await request(app).patch(`/api/riders/organisation/${membershipId}`).set(auth(await login('ngo2@foodrescue.test'))).send({ action: 'APPROVE', cnicChecked: true })).status).toBe(404);
    expect((await request(app).patch(`/api/riders/organisation/${membershipId}`).set(auth(ngo)).send({ action: 'APPROVE' })).status).toBe(400);

    const ok = await request(app).patch(`/api/riders/organisation/${membershipId}`).set(auth(ngo)).send({ action: 'APPROVE', cnicChecked: true });
    expect(ok.status).toBe(200);
    expect(ok.body.application.status).toBe('APPROVED');
    const me = (await request(app).get('/api/auth/me').set(auth(rider))).body.user;
    expect(me.verified).toBe(true);
    const after = (await request(app).get('/api/riders/organisation?status=APPROVED').set(auth(ngo))).body.riders.find((m) => m.id === membershipId);
    expect(after.rider.emergencyContact).toMatchObject({ phone: '0300-0099002' });
    const history = await prisma.statusHistory.findMany({ where: { entity: 'RIDER_MEMBERSHIP', entityId: membershipId } });
    expect(history.map((h) => h.toStatus)).toEqual(['PENDING', 'APPROVED']);
  });

  it('a rejection has a cooldown before applying again; leaving frees a place', async () => {
    const savour = await login('restaurant@foodrescue.test');
    const app2 = (await request(app).get('/api/riders/organisation?status=PENDING').set(auth(savour))).body.riders.find((m) => m.rider.name === 'Test Rider');
    expect((await request(app).patch(`/api/riders/organisation/${app2.id}`).set(auth(savour)).send({ action: 'REJECT' })).status).toBe(400); // reason needed
    expect((await request(app).patch(`/api/riders/organisation/${app2.id}`).set(auth(savour)).send({ action: 'REJECT', reason: 'We only take car riders' })).status).toBe(200);
    const again = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: (await user('restaurant@foodrescue.test')).organisationId });
    expect(again.status).toBe(409);
    expect(again.body.error.details.code).toBe('REAPPLY_COOLDOWN');

    const mine = (await request(app).get('/api/riders/applications').set(auth(rider))).body.applications;
    const usmania = mine.find((m) => m.organisation.name === 'Usmania Restaurant');
    expect((await request(app).post(`/api/riders/applications/${usmania.id}/leave`).set(auth(rider))).body.application.status).toBe('LEFT');
  });

  it('applications nobody answers expire after 7 days', async () => {
    const pending = await prisma.riderMembership.findFirst({ where: { status: 'PENDING' }, include: { volunteer: { include: { user: true } } } });
    await prisma.riderMembership.update({ where: { id: pending.id }, data: { appliedAt: new Date(Date.now() - 8 * 86_400_000) } });
    const before = await notices(pending.volunteer.user.email, 'RIDER_APPLICATION');
    expect((await runSweep()).expiredRiderApplications).toBeGreaterThanOrEqual(1);
    expect((await prisma.riderMembership.findUnique({ where: { id: pending.id } })).status).toBe('EXPIRED');
    expect(await notices(pending.volunteer.user.email, 'RIDER_APPLICATION')).toBe(before + 1);
  });
});

describe('claim rules', () => {
  it('must be on duty to claim', async () => {
    const task = await taskFrom('restaurant@foodrescue.test');
    const hassan = await login('volunteer@foodrescue.test');
    await request(app).patch('/api/riders/me/duty').set(auth(hassan)).send({ onDuty: false });
    await expect(claimTask(await user('volunteer@foodrescue.test'), task.id)).rejects.toThrow(/on duty/);
    expect((await request(app).patch('/api/riders/me/duty').set(auth(hassan)).send({ onDuty: true })).body.onDuty).toBe(true);
    await claimTask(await user('volunteer@foodrescue.test'), task.id);
    await releaseAll('volunteer@foodrescue.test');
  });

  it('a task bigger than the vehicle is hidden and cannot be claimed', async () => {
    const task = await taskFrom('restaurant@foodrescue.test', { quantity: 30 });
    const zoya = await user('zoya-imran@foodrescue.test'); // bicycle, 20 servings
    const list = (await request(app).get('/api/tasks/available?all=true').set(auth(await login('zoya-imran@foodrescue.test')))).body.tasks;
    expect(list.some((t) => t.id === task.id)).toBe(false);
    await expect(claimTask(zoya, task.id)).rejects.toMatchObject({ status: 409, details: { code: 'OVER_CAPACITY' } });
  });

  it('at most RIDER_MAX_ACTIVE_TASKS tasks at once, and a trip needs no other active task', async () => {
    await setConfig({ RIDER_MAX_ACTIVE_TASKS: '2' });
    const owais = await user('muhammad-owais@foodrescue.test'); // motorbike, 40
    const tasks = [await taskFrom('usmania@foodrescue.test'), await taskFrom('usmania@foodrescue.test'), await taskFrom('usmania@foodrescue.test')];
    await claimTask(owais, tasks[0].id);
    await claimTask(owais, tasks[1].id);
    await expect(claimTask(owais, tasks[2].id)).rejects.toMatchObject({ status: 409, details: { code: 'TOO_MANY_ACTIVE_TASKS' } });
    const trip = await request(app).post(`/api/tasks/trips/${(await user('ngo@foodrescue.test')).organisationId}/claim`).set(auth(await login('muhammad-owais@foodrescue.test'))).send({ taskIds: [tasks[2].id] });
    expect(trip.status).toBe(409);
    await releaseAll('muhammad-owais@foodrescue.test');
    await setConfig({ RIDER_MAX_ACTIVE_TASKS: '100' });
  });

  it('for 15 minutes a new task is reserved for the riders of its donor or NGO (if one is on duty)', async () => {
    await setConfig({ RIDER_PRIORITY_MINUTES: '15' });
    const task = await taskFrom('restaurant@foodrescue.test'); // Savour Foods -> Rizq; Hassan rides for both and is on duty
    const areeba = await user('volunteer2@foodrescue.test');
    const res = await claimTask(areeba, task.id).catch((e) => e);
    expect(res).toMatchObject({ status: 409, details: { code: 'RESERVED_FOR_ORG_RIDERS' } });
    const list = (await request(app).get('/api/tasks/available?all=true').set(auth(await login('volunteer2@foodrescue.test')))).body.tasks;
    expect(list.some((t) => t.id === task.id)).toBe(false);
    const hassanList = (await request(app).get('/api/tasks/available').set(auth(await login('volunteer@foodrescue.test')))).body.tasks;
    expect(hassanList.find((t) => t.id === task.id).fromYourOrganisation).toBe(true);

    // Near-expiry food is never held back
    const urgent = await taskFrom('restaurant@foodrescue.test', { safeHours: 1.5 });
    await claimTask(areeba, urgent.id);
    // After the window, everyone can claim
    await prisma.rescueTask.update({ where: { id: task.id }, data: { createdAt: new Date(Date.now() - 16 * 60_000) } });
    await claimTask(areeba, task.id);
    await releaseAll('volunteer2@foodrescue.test');
    await setConfig({ RIDER_PRIORITY_MINUTES: '0' });
  });

  it('the priority does not hold food for own riders who cannot take it (too small a vehicle, or busy)', async () => {
    await setConfig({ RIDER_PRIORITY_MINUTES: '15' });
    const areeba = await user('volunteer2@foodrescue.test');
    // Usmania -> Akhuwat: their only free rider on duty is Owais (motorbike, 40 servings)
    const small = await taskFrom('usmania@foodrescue.test', { quantity: 30, ngoEmail: 'akhuwat@foodrescue.test' });
    await expect(claimTask(areeba, small.id)).rejects.toMatchObject({ details: { code: 'RESERVED_FOR_ORG_RIDERS' } });
    const big = await taskFrom('usmania@foodrescue.test', { quantity: 60, ngoEmail: 'akhuwat@foodrescue.test' });
    await claimTask(areeba, big.id); // Owais cannot carry 60, so nobody is waited for

    // Busy: Owais already holds as many tasks as allowed, so a new task is not held for him
    await setConfig({ RIDER_MAX_ACTIVE_TASKS: '1' });
    await claimTask(await user('muhammad-owais@foodrescue.test'), small.id);
    const next = await taskFrom('usmania@foodrescue.test', { quantity: 30, ngoEmail: 'akhuwat@foodrescue.test' });
    await releaseAll('volunteer2@foodrescue.test');
    await claimTask(await user('volunteer2@foodrescue.test'), next.id);
    await releaseAll('volunteer2@foodrescue.test');
    await releaseAll('muhammad-owais@foodrescue.test');
    await setConfig({ RIDER_PRIORITY_MINUTES: '0', RIDER_MAX_ACTIVE_TASKS: '100' });
  });

  it("a rider suspended by an organisation cannot take that organisation's food, but can still work for others", async () => {
    const danish = await user('danish-raza@foodrescue.test'); // suspended by Cheema & Chattha, approved by SOS Village
    const task = await taskFrom('cheema-chattha@foodrescue.test');
    await expect(claimTask(danish, task.id)).rejects.toThrow(/suspended you/);
    const other = await taskFrom('usmania@foodrescue.test');
    await claimTask(danish, other.id);
    await releaseAll('danish-raza@foodrescue.test');
  });

  it('an admin block works everywhere, even with an approved organisation', async () => {
    const kiran = await user('kiran-shah@foodrescue.test');
    const task = await taskFrom('restaurant@foodrescue.test');
    await expect(claimTask(kiran, task.id)).rejects.toThrow(/blocked by an administrator/);
  });
});

describe('accountability', () => {
  it('releasing a task in the last 10 minutes counts as a no-show and sends a warning', async () => {
    const hassan = await user('volunteer@foodrescue.test');
    const { task } = await acceptedScenario();
    await claimTask(hassan, task.id);
    await unclaimTask(hassan, task.id); // early: no penalty
    expect((await user('volunteer@foodrescue.test')).volunteerProfile.noShowCount).toBe(0);

    // Fair case: the claim window was short (food due soon) and the rider let go at once: no penalty
    await claimTask(hassan, task.id);
    await prisma.rescueTask.update({ where: { id: task.id }, data: { claimDeadline: new Date(Date.now() + 5 * 60_000) } });
    await unclaimTask(hassan, task.id);
    expect((await user('volunteer@foodrescue.test')).volunteerProfile.noShowCount).toBe(0);

    // Held it for 30 minutes and let go 5 minutes before the end: counted
    await claimTask(hassan, task.id);
    await prisma.rescueTask.update({ where: { id: task.id }, data: { claimDeadline: new Date(Date.now() + 5 * 60_000) } });
    await prisma.statusHistory.updateMany({ where: { entity: 'TASK', entityId: task.id, toStatus: 'CLAIMED' }, data: { time: new Date(Date.now() - 30 * 60_000) } });
    const before = await notices('volunteer@foodrescue.test', 'RIDER_WARNING');
    await unclaimTask(hassan, task.id);
    expect((await user('volunteer@foodrescue.test')).volunteerProfile.noShowCount).toBe(1);
    expect(await notices('volunteer@foodrescue.test', 'RIDER_WARNING')).toBe(before + 1);
    await prisma.volunteerProfile.update({ where: { id: hassan.volunteerProfile.id }, data: { noShowCount: 0 } });
  });

  it('warning steps: 1 = warning, 2 = final warning, 3 = no more claims (organisations told)', async () => {
    const abdullah = await user('abdullah-sheikh@foodrescue.test'); // already 1 no-show
    const record = (await request(app).get('/api/riders/me/record').set(auth(await login('abdullah-sheikh@foodrescue.test')))).body.record;
    expect(record.warning).toBe('WARNING');
    const edhiBefore = await notices('edhi-foundation@foodrescue.test', 'RIDER_SUSPENDED');
    for (let i = 0; i < 2; i++) {
      const { task } = await acceptedScenario();
      await claimTask(await user('abdullah-sheikh@foodrescue.test'), task.id);
      await prisma.rescueTask.update({ where: { id: task.id }, data: { claimDeadline: new Date(Date.now() - 1000) } });
      await runSweep();
    }
    const after = (await request(app).get('/api/riders/me/record').set(auth(await login('abdullah-sheikh@foodrescue.test')))).body.record;
    expect(after).toMatchObject({ noShows: 3, warning: 'SUSPENDED' });
    expect(await notices('edhi-foundation@foodrescue.test', 'RIDER_SUSPENDED')).toBe(edhiBefore + 1);
    const { task } = await acceptedScenario();
    await expect(claimTask(await user('abdullah-sheikh@foodrescue.test'), task.id)).rejects.toThrow(/no-shows/);
    expect(abdullah.volunteerProfile.id).toBeTruthy();
  });

  it('urgent-pickup alerts go only to on-duty riders inside their working hours', () => {
    const noon = new Date('2026-11-28T07:00:00Z'); // 12:00 in Pakistan
    expect(inWorkingHours({ availableFromHour: 12, availableToHour: 18 }, noon)).toBe(true);
    expect(inWorkingHours({ availableFromHour: 22, availableToHour: 6 }, noon)).toBe(false); // night shift
    expect(inWorkingHours({ availableFromHour: 22, availableToHour: 6 }, new Date('2026-11-28T20:00:00Z'))).toBe(true); // 01:00
    expect(inWorkingHours({ availableFromHour: null, availableToHour: null }, noon)).toBe(true);
  });
});

describe('ratings and records', () => {
  let taskId;
  it('after a delivery the donor and NGO rate the rider, and the rider rates both', async () => {
    const hassan = await user('volunteer@foodrescue.test');
    const { task } = await acceptedScenario({ quantity: 20 });
    await claimTask(hassan, task.id);
    const t = await prisma.rescueTask.findUnique({ where: { id: task.id } });
    await confirmPickup(hassan, task.id, { code: deriveOtp(t.otpNonce, 'PICKUP'), quantity: 20 });
    await confirmDelivery(hassan, task.id, { code: deriveOtp(t.otpNonce, 'DELIVERY'), quantity: 20 });
    taskId = task.id;

    const donor = await login('restaurant@foodrescue.test');
    const ngo = await login('ngo@foodrescue.test');
    const rider = await login('volunteer@foodrescue.test');
    expect((await request(app).get(`/api/tasks/${taskId}/rating`).set(auth(donor))).body.rating.canRate).toEqual(['DONOR_TO_RIDER']);
    expect((await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(donor)).send({ stars: 5, comment: 'On time' })).status).toBe(201);
    expect((await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(donor)).send({ stars: 4 })).status).toBe(409); // once
    expect((await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(ngo)).send({ stars: 6 })).status).toBe(400);
    expect((await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(ngo)).send({ stars: 4 })).status).toBe(201);
    expect((await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(rider)).send({ stars: 5 })).status).toBe(400); // must say who
    expect((await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(rider)).send({ stars: 5, target: 'DONOR', comment: 'Food was ready' })).status).toBe(201);
    expect((await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(await login('volunteer2@foodrescue.test'))).send({ stars: 1, target: 'NGO' })).status).toBe(403); // not part of it
  });

  it('only within 48 hours of the delivery', async () => {
    await prisma.handoverRecord.updateMany({ where: { taskId, type: 'DELIVERY' }, data: { recordedAt: new Date(Date.now() - 49 * 3_600_000) } });
    const res = await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(await login('volunteer@foodrescue.test'))).send({ stars: 4, target: 'NGO' });
    expect(res.status).toBe(409);
  });

  it('the average shows only after 5 ratings, and a low average warns the rider and their organisations', async () => {
    const owais = await user('muhammad-owais@foodrescue.test');
    let record = (await request(app).get('/api/riders/me/record').set(auth(await login('muhammad-owais@foodrescue.test')))).body.record;
    expect(record.ratings.average).toBeNull();

    // Four poor ratings already (from earlier deliveries), then one more through the API
    const { task } = await acceptedScenario({ quantity: 20 });
    await claimTask(owais, task.id);
    const t = await prisma.rescueTask.findUnique({ where: { id: task.id } });
    await confirmPickup(owais, task.id, { code: deriveOtp(t.otpNonce, 'PICKUP'), quantity: 20 });
    await confirmDelivery(owais, task.id, { code: deriveOtp(t.otpNonce, 'DELIVERY'), quantity: 20 });
    const donor = await user('restaurant@foodrescue.test');
    const old = await prisma.rescueTask.findMany({ where: { status: { not: 'DELIVERED' } }, take: 4, select: { id: true } });
    await prisma.riderRating.createMany({ data: old.map((o) => ({ taskId: o.id, direction: 'DONOR_TO_RIDER', volunteerId: owais.volunteerProfile.id, organisationId: donor.organisationId, raterUserId: donor.id, stars: 2 })) });

    const before = await notices('muhammad-owais@foodrescue.test', 'RIDER_WARNING');
    const res = await request(app).post(`/api/tasks/${task.id}/rating`).set(auth(await login('restaurant@foodrescue.test'))).send({ stars: 2 });
    expect(res.body.rating.lowRatingWarning).toBe(true);
    expect(await notices('muhammad-owais@foodrescue.test', 'RIDER_WARNING')).toBe(before + 1);
    record = (await request(app).get('/api/riders/me/record').set(auth(await login('muhammad-owais@foodrescue.test')))).body.record;
    expect(record.ratings).toMatchObject({ count: 5, average: 2 });
  });

  it("a rider's record shows deliveries, badges and organisations; only the rider, their organisations and admins see it", async () => {
    const hassan = await user('volunteer@foodrescue.test');
    const own = (await request(app).get('/api/riders/me/record').set(auth(await login('volunteer@foodrescue.test')))).body.record;
    expect(own.deliveries).toBeGreaterThanOrEqual(1);
    expect(own.badges.map((b) => b.code)).toContain('FIRST_RESCUE');
    expect(own.organisations.map((o) => o.name)).toEqual(expect.arrayContaining(['Rizq', 'Savour Foods']));
    expect((await request(app).get(`/api/riders/${hassan.volunteerProfile.id}/record`).set(auth(await login('ngo@foodrescue.test')))).status).toBe(200); // Rizq
    expect((await request(app).get(`/api/riders/${hassan.volunteerProfile.id}/record`).set(auth(await login('ngo2@foodrescue.test')))).status).toBe(403);
    expect((await request(app).get(`/api/riders/${hassan.volunteerProfile.id}/record`).set(auth(await login('admin@foodrescue.test')))).status).toBe(200);

    // Organisations see how riders rate them
    const rating = (await request(app).get('/api/riders/organisation/rating').set(auth(await login('restaurant@foodrescue.test')))).body.rating;
    expect(rating.asDonor.count).toBeGreaterThanOrEqual(1);
  });

  it('admin user lists never include the CNIC fingerprint', async () => {
    const res = await request(app).get('/api/admin/users?role=VOLUNTEER').set(auth(await login('admin@foodrescue.test')));
    expect(res.status).toBe(200);
    expect(res.body.users.length).toBeGreaterThan(20);
    expect(JSON.stringify(res.body)).not.toContain('cnicHash');
  });
});

describe('database rules', () => {
  it('rejects bad stars, bad hours and an approved membership without a CNIC check', async () => {
    const v = await user('volunteer2@foodrescue.test');
    const donor = await user('restaurant@foodrescue.test');
    const task = await prisma.rescueTask.findFirst();
    await expect(prisma.riderRating.create({ data: { taskId: task.id, direction: 'RIDER_TO_NGO', volunteerId: v.volunteerProfile.id, organisationId: donor.organisationId, raterUserId: v.id, stars: 9 } })).rejects.toThrow(/chk_rating_stars/);
    await expect(prisma.volunteerProfile.update({ where: { id: v.volunteerProfile.id }, data: { availableFromHour: 25, availableToHour: 3 } })).rejects.toThrow(/chk_rider_hours/);
    await expect(prisma.riderMembership.create({ data: { volunteerId: v.volunteerProfile.id, organisationId: (await user('edhi-foundation@foodrescue.test')).organisationId, status: 'APPROVED' } })).rejects.toThrow(/chk_membership_cnic_checked/);
  });
});
