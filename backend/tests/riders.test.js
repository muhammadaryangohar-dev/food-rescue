// Food Riders (role VOLUNTEER), rules of 2026-12-13: sign-up checks (motorbike, car or pickup),
// the admin's first check, applications to up to 3 NGOs (NGOs only) with the NGO's
// responsibility terms, claim rules (own NGOs only, duty, capacity, active tasks, NGO block,
// admin block), several vehicles, live location, cancellations with reasons (free early,
// warning, block by the NGO), no-show warnings, ratings, records and pay per ride.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, setConfig, makeRequest, acceptedScenario, arriveAndGetCode, prisma, user, inHours } from './helpers.js';
import { createApp } from '../src/app.js';
import { createListing } from '../src/modules/listings/listing.service.js';
import { createAllocation, acceptAllocation } from '../src/modules/allocations/allocation.service.js';
import { claimTask, unclaimTask, confirmPickup, confirmDelivery, getTask } from '../src/modules/rescue/rescue.service.js';
import { runSweep } from '../src/modules/allocations/sweep.service.js';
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
  volunteer: { cnic: '99999-1234567-8', vehicleType: 'MOTORBIKE', drivingLicenceNumber: 'ISB-DL-100001', emergencyContactName: 'Father of Test Rider', emergencyContactPhone: '0300-0099002', acceptConduct: true, ...overrides },
});

/** Give back whatever a rider holds, so a test starts from a clean slate. */
async function releaseAll(email) {
  const rider = await user(email);
  const held = await prisma.rescueTask.findMany({ where: { volunteerId: rider.volunteerProfile.id, status: 'CLAIMED' } });
  for (const t of held) await unclaimTask(rider, t.id, { reasonCode: 'CLAIMED_BY_MISTAKE' });
}

/** An accepted task from a donor account to an NGO account (default Savour Foods -> Rizq). */
async function taskFrom(donorEmail, { quantity = 20, safeHours = 5.25, ngoEmail = 'ngo@foodrescue.test' } = {}) {
  let listing = await createListing(await user(donorEmail), {
    categoryId: 1, description: 'Test food', confirmedQuantity: quantity + 10,
    preparedAt: new Date(Date.now() - 30 * 60_000), safeUntil: inHours(5.25), collectionDeadline: inHours(2), safetyConfirmed: true,
  });
  // Food close to its safe time is made by ageing a valid listing (the API refuses to create it)
  if (safeHours !== 5.25) listing = await prisma.surplusListing.update({ where: { id: listing.id }, data: { safeUntil: inHours(safeHours), collectionDeadline: inHours(Math.min(2, safeHours - 0.5)) } });
  const r = await makeRequest({ quantity, email: ngoEmail });
  const a = await createAllocation({ listingId: listing.id, requestId: r.id, quantity });
  return (await acceptAllocation(await user(ngoEmail), a.id)).task;
}

/** A full delivery by a rider (claim, arrive, pickup, arrive at the NGO, deliver). */
async function deliver(rider, taskId, quantity = 20) {
  await claimTask(rider, taskId);
  await confirmPickup(rider, taskId, { code: await arriveAndGetCode(rider, taskId, 'PICKUP'), quantity });
  await confirmDelivery(rider, taskId, { code: await arriveAndGetCode(rider, taskId, 'DROPOFF'), quantity });
}

beforeAll(resetDb);
afterAll(() => prisma.$disconnect());

describe('sign-up', () => {
  it('needs CNIC, vehicle, emergency contact and the code of conduct; bicycles and rickshaws are gone', async () => {
    for (const missing of ['cnic', 'vehicleType', 'emergencyContactPhone', 'drivingLicenceNumber']) {
      const body = signup();
      delete body.volunteer[missing];
      expect((await request(app).post('/api/auth/register').send(body)).status).toBe(400);
    }
    expect((await request(app).post('/api/auth/register').send(signup({ acceptConduct: false }))).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send(signup({ cnic: '12345' }))).status).toBe(400);
    expect((await request(app).post('/api/auth/register').send(signup({ emergencyContactPhone: '0300-0099001' }))).status).toBe(400); // own phone
    expect((await request(app).post('/api/auth/register').send(signup({ emergencyContactPhone: '+92 300 0099001' }))).status).toBe(400); // own phone, other format
    for (const bad of [{ drivingLicenceNumber: 'abc' }, { drivingLicenceNumber: 'DL-TEST-01' }, { emergencyContactPhone: '12345' }, { emergencyContactPhone: '051-1234567' }, { emergencyContactName: '12345' }, { emergencyContactName: 'Test Rider' }, { vehicleRegistration: '???' }]) {
      expect((await request(app).post('/api/auth/register').send(signup(bad))).status).toBe(400);
    }
    expect((await request(app).post('/api/auth/register').send({ ...signup(), phone: undefined })).status).toBe(400); // riders need a mobile
    expect((await request(app).post('/api/auth/register').send({ ...signup(), name: '1234' })).status).toBe(400);
    for (const vehicleType of ['BICYCLE', 'RICKSHAW']) expect((await request(app).post('/api/auth/register').send(signup({ vehicleType }))).status).toBe(400);
  });

  it('stores only a fingerprint of the CNIC, one CNIC = one account, and the vehicle becomes the active vehicle', async () => {
    const res = await request(app).post('/api/auth/register').send(signup({ vehicleType: 'PICKUP', vehicleRegistration: 'RIC-123', drivingLicenceNumber: 'ISB-DL-100002' }));
    expect(res.status).toBe(201);
    expect(res.body.user.verified).toBe(false);
    expect(res.body.user.volunteerProfile).toMatchObject({ cnicLast4: '5678', vehicleType: 'PICKUP', maxServings: 300, onDuty: false, adminCheckStatus: 'PENDING' });
    expect(res.body.user.volunteerProfile.cnicHash).toBeUndefined();
    expect(JSON.stringify(res.body)).not.toContain('1234567');
    const vehicles = await prisma.riderVehicle.findMany({ where: { volunteerId: res.body.user.volunteerProfile.id } });
    expect(vehicles).toHaveLength(1);
    expect(vehicles[0]).toMatchObject({ type: 'PICKUP', registrationNumber: 'RIC-123', isActive: true });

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

describe('full CNIC: encrypted, shown in full only to the admin and NGOs, re-entry by the same person', () => {
  it('a rider re-enters the CNIC: same person only, never shown to the rider in other answers', async () => {
    const res = await request(app).post('/api/auth/register').send(signup({ cnic: '99999-1111222-3' }));
    const tok = res.body.token;
    expect(JSON.stringify(res.body)).not.toContain('1111222');
    const row = await prisma.volunteerProfile.findUnique({ where: { id: res.body.user.volunteerProfile.id }, omit: { cnicEncrypted: false } });
    expect(row.cnicEncrypted).toMatch(/^v1:/);
    expect(row.cnicEncrypted).not.toContain('1111222');
    expect((await request(app).patch('/api/auth/me').set(auth(tok)).send({ volunteer: { cnic: '99999-4444555-3' } })).status).toBe(400); // another person
    expect((await request(app).patch('/api/auth/me').set(auth(tok)).send({ volunteer: { cnic: '99999-1111222-3' } })).status).toBe(200);
  });
});

describe('admin check first, then up to 3 NGOs', () => {
  let rider, riderId, membershipId;
  beforeAll(async () => {
    const res = await request(app).post('/api/auth/register').send(signup({ cnic: '99999-7654321-0' }));
    rider = res.body.token;
    riderId = res.body.user.volunteerProfile.id;
  });

  it('before the admin check the rider can neither apply nor see tasks; the status page says what is missing', async () => {
    expect((await request(app).get('/api/tasks/available').set(auth(rider))).status).toBe(403);
    const rizq = await prisma.organisation.findFirst({ where: { name: 'Rizq' } });
    const early = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: rizq.id });
    expect(early.status).toBe(403);
    expect(early.body.error.message).toMatch(/administrator first checks/);
    const status = (await request(app).get('/api/riders/me/status').set(auth(rider))).body.status;
    expect(status.adminCheck.status).toBe('PENDING');
    expect(status.canApply).toBe(false);
    expect(status.missingDocuments).toEqual(expect.arrayContaining(['RIDER_CNIC', 'RIDER_FACE']));
  });

  it('the admin approves once, only with every document; a reason code is needed to reject', async () => {
    const admin = await login('admin@foodrescue.test');
    const early = await request(app).patch(`/api/admin/volunteers/${riderId}/verification`).set(auth(admin)).send({ status: 'VERIFIED' });
    expect(early.status).toBe(400);
    expect(early.body.error.details).toMatchObject({ code: 'DOCUMENTS_MISSING' });
    expect(early.body.error.message).toMatch(/CNIC picture/);
    await request(app).patch('/api/auth/me').set(auth(rider)).send({ volunteer: { drivingLicenceNumber: 'ISB-DL-770077' } });
    // Pictures the admin and the NGOs look at
    const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    for (const kind of ['RIDER_CNIC', 'RIDER_FACE', 'DRIVING_LICENCE']) {
      expect((await request(app).post('/api/documents').set(auth(rider)).send({ kind, mimeType: 'image/png', dataBase64: PNG })).status).toBe(201);
    }
    const vehicle = await prisma.riderVehicle.findFirst({ where: { volunteerId: riderId } });
    expect((await request(app).post('/api/documents').set(auth(rider)).send({ kind: 'VEHICLE_DOCUMENT', vehicleId: vehicle.id, mimeType: 'image/png', dataBase64: PNG })).status).toBe(201);
    const queue = (await request(app).get('/api/admin/verifications').set(auth(admin))).body.volunteers;
    const queued = queue.find((v) => v.id === riderId);
    expect(queued.documents.map((d) => d.kind)).toEqual(expect.arrayContaining(['RIDER_CNIC', 'RIDER_FACE']));
    expect(queued).toMatchObject({ cnic: '99999-7654321-0', cnicFull: true, missing: [] }); // the admin sees the full CNIC
    expect(queued.cnicEncrypted).toBeUndefined();
    expect((await request(app).patch(`/api/admin/volunteers/${riderId}/verification`).set(auth(admin)).send({ status: 'VERIFIED' })).status).toBe(200);
    const me = (await request(app).get('/api/auth/me').set(auth(rider))).body.user;
    expect(me.volunteerProfile.adminCheckStatus).toBe('VERIFIED');
    expect(me.verified).toBe(false); // still needs an NGO
  });

  it('applies to NGOs only, at most 3, and "Already applied" when applying twice', async () => {
    const orgs = (await request(app).get('/api/riders/organisations').set(auth(rider))).body.organisations;
    expect(orgs.every((o) => o.type === 'NGO')).toBe(true);
    const id = (name) => orgs.find((o) => o.name === name).id;
    const restaurant = await user('restaurant@foodrescue.test');
    expect((await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: restaurant.organisationId })).status).toBe(400);
    const pendingNgo = await prisma.organisation.findFirst({ where: { type: 'NGO', verificationStatus: 'PENDING' } });
    expect((await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: pendingNgo.id })).status).toBe(409);

    const first = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id('Rizq'), note: 'I have a motorbike and live in F-8' });
    expect(first.status).toBe(201);
    membershipId = first.body.application.id;
    const twice = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id('Rizq') });
    expect(twice.status).toBe(409);
    expect(twice.body.error).toMatchObject({ details: { code: 'ALREADY_APPLIED' } });
    expect(twice.body.error.message).toMatch(/Already applied/);
    for (const name of ['Edhi Foundation Islamabad', 'Saylani Welfare Trust Islamabad']) {
      expect((await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id(name) })).status).toBe(201);
    }
    const fourth = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: id('Robin Hood Army Islamabad') });
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.details.code).toBe('TOO_MANY_ORGANISATIONS');
  });

  it('the NGO sees the documents, must check the CNIC and accept responsibility; one approval is enough', async () => {
    const ngo = await login('ngo@foodrescue.test'); // Rizq
    const list = (await request(app).get('/api/riders/organisation?status=PENDING').set(auth(ngo))).body.riders;
    const mine = list.find((m) => m.id === membershipId);
    expect(mine.rider).toMatchObject({ name: 'Test Rider', cnicLast4: '3210', cnic: '99999-7654321-0', vehicleType: 'MOTORBIKE', drivingLicenceNumber: 'ISB-DL-770077' });
    expect(mine.rider.documents.map((d) => d.kind)).toEqual(expect.arrayContaining(['RIDER_FACE', 'RIDER_CNIC']));
    expect(mine.rider.emergencyContact).toBeNull();
    // The NGO can open the rider's face photo
    const face = mine.rider.documents.find((d) => d.kind === 'RIDER_FACE');
    expect((await request(app).get(`/api/documents/${face.id}/file`).set(auth(ngo))).status).toBe(200);
    expect((await request(app).get(`/api/documents/${face.id}/file`).set(auth(await login('ngo2@foodrescue.test')))).status).toBe(403);

    expect((await request(app).patch(`/api/riders/organisation/${membershipId}`).set(auth(await login('ngo2@foodrescue.test'))).send({ action: 'APPROVE', cnicChecked: true, termsAccepted: true })).status).toBe(404);
    expect((await request(app).patch(`/api/riders/organisation/${membershipId}`).set(auth(ngo)).send({ action: 'APPROVE', termsAccepted: true })).status).toBe(400);
    const noTerms = await request(app).patch(`/api/riders/organisation/${membershipId}`).set(auth(ngo)).send({ action: 'APPROVE', cnicChecked: true });
    expect(noTerms.status).toBe(400);
    expect(noTerms.body.error.message).toMatch(/responsibility/);

    const ok = await request(app).patch(`/api/riders/organisation/${membershipId}`).set(auth(ngo)).send({ action: 'APPROVE', cnicChecked: true, termsAccepted: true });
    expect(ok.status).toBe(200);
    expect(ok.body.application.status).toBe('APPROVED');
    expect((await prisma.riderMembership.findUnique({ where: { id: membershipId } })).termsAcceptedAt).not.toBeNull();
    const me = (await request(app).get('/api/auth/me').set(auth(rider))).body.user;
    expect(me.verified).toBe(true);
    const status = (await request(app).get('/api/riders/me/status').set(auth(rider))).body.status;
    expect(status.approvedNgos.map((n) => n.name)).toEqual(['Rizq']);
    expect(status.places).toMatchObject({ used: 3, left: 0 });
  });

  it('restaurants no longer approve or list riders', async () => {
    expect((await request(app).get('/api/riders/organisation').set(auth(await login('restaurant@foodrescue.test')))).status).toBe(403);
  });

  it('a rejection needs a reason (code from the list) and has a cooldown; leaving frees a place', async () => {
    const edhi = await login('edhi-foundation@foodrescue.test');
    const app2 = (await request(app).get('/api/riders/organisation?status=PENDING').set(auth(edhi))).body.riders.find((m) => m.rider.name === 'Test Rider');
    expect((await request(app).patch(`/api/riders/organisation/${app2.id}`).set(auth(edhi)).send({ action: 'REJECT' })).status).toBe(400);
    const rej = await request(app).patch(`/api/riders/organisation/${app2.id}`).set(auth(edhi)).send({ action: 'REJECT', reasonCode: 'VEHICLE_DOCUMENTS_MISSING' });
    expect(rej.status).toBe(200);
    expect(rej.body.application.decisionReason).toMatch(/vehicle documents/);
    const again = await request(app).post('/api/riders/applications').set(auth(rider)).send({ organisationId: (await user('edhi-foundation@foodrescue.test')).organisationId });
    expect(again.status).toBe(409);
    expect(again.body.error.details.code).toBe('REAPPLY_COOLDOWN');

    const mine = (await request(app).get('/api/riders/applications').set(auth(rider))).body.applications;
    const saylani = mine.find((m) => m.organisation.name === 'Saylani Welfare Trust Islamabad');
    expect((await request(app).post(`/api/riders/applications/${saylani.id}/leave`).set(auth(rider))).body.application.status).toBe('LEFT');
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
  it("riders see and claim only their own NGOs' tasks", async () => {
    const robin = await taskFrom('restaurant@foodrescue.test', { ngoEmail: 'ngo2@foodrescue.test' }); // Robin Hood Army: not Hassan's NGO
    const hassan = await user('volunteer@foodrescue.test');
    await expect(claimTask(hassan, robin.id)).rejects.toMatchObject({ status: 403, details: { code: 'NOT_YOUR_NGO' } });
    const list = (await request(app).get('/api/tasks/available?all=true').set(auth(await login('volunteer@foodrescue.test')))).body.tasks;
    expect(list.some((t) => t.id === robin.id)).toBe(false);
    const areeba = await user('volunteer2@foodrescue.test'); // rides for Robin Hood Army
    await claimTask(areeba, robin.id);
    await releaseAll('volunteer2@foodrescue.test');
  });

  it('must be on duty to claim', async () => {
    const task = await taskFrom('restaurant@foodrescue.test');
    const hassan = await login('volunteer@foodrescue.test');
    await request(app).patch('/api/riders/me/duty').set(auth(hassan)).send({ onDuty: false });
    await expect(claimTask(await user('volunteer@foodrescue.test'), task.id)).rejects.toThrow(/on duty/);
    expect((await request(app).patch('/api/riders/me/duty').set(auth(hassan)).send({ onDuty: true })).body.onDuty).toBe(true);
    await claimTask(await user('volunteer@foodrescue.test'), task.id);
    await releaseAll('volunteer@foodrescue.test');
  });

  it('a task bigger than the vehicle is shown (marked) but cannot be claimed', async () => {
    const task = await taskFrom('jahangir-melody@foodrescue.test', { quantity: 30, ngoEmail: 'thali@foodrescue.test' });
    const zoya = await user('zoya-imran@foodrescue.test'); // motorbike, 20 servings; rides for Thali
    const list = (await request(app).get('/api/tasks/available?all=true').set(auth(await login('zoya-imran@foodrescue.test')))).body.tasks;
    expect(list.find((t) => t.id === task.id).fitsYourVehicle).toBe(false);
    await expect(claimTask(zoya, task.id)).rejects.toMatchObject({ status: 409, details: { code: 'OVER_CAPACITY' } });
  });

  it('at most RIDER_MAX_ACTIVE_TASKS tasks at once, and a trip needs no other active task', async () => {
    await setConfig({ RIDER_MAX_ACTIVE_TASKS: '2' });
    const owais = await user('muhammad-owais@foodrescue.test'); // motorbike, 40; rides for Saylani
    const opts = { ngoEmail: 'saylani@foodrescue.test' };
    const tasks = [await taskFrom('usmania@foodrescue.test', opts), await taskFrom('usmania@foodrescue.test', opts), await taskFrom('usmania@foodrescue.test', opts)];
    await claimTask(owais, tasks[0].id);
    await claimTask(owais, tasks[1].id);
    await expect(claimTask(owais, tasks[2].id)).rejects.toMatchObject({ status: 409, details: { code: 'TOO_MANY_ACTIVE_TASKS' } });
    const trip = await request(app).post(`/api/tasks/trips/${(await user('saylani@foodrescue.test')).organisationId}/claim`).set(auth(await login('muhammad-owais@foodrescue.test'))).send({ taskIds: [tasks[2].id] });
    expect(trip.status).toBe(409);
    await releaseAll('muhammad-owais@foodrescue.test');
    await setConfig({ RIDER_MAX_ACTIVE_TASKS: '100' });
  });

  it("a rider blocked by an NGO cannot take that NGO's tasks, but can still work for another", async () => {
    const danish = await user('danish-raza@foodrescue.test'); // suspended by Noor Shelter Home, approved by SOS Village
    const task = await taskFrom('usmania@foodrescue.test', { ngoEmail: 'noor-shelter@foodrescue.test' });
    await expect(claimTask(danish, task.id)).rejects.toThrow(/blocked you/);
    const other = await taskFrom('usmania@foodrescue.test', { ngoEmail: 'sos-village@foodrescue.test' });
    await claimTask(danish, other.id);
    await releaseAll('danish-raza@foodrescue.test');
  });

  it('an admin block works everywhere, even with an approved NGO', async () => {
    const kiran = await user('kiran-shah@foodrescue.test');
    const task = await taskFrom('restaurant@foodrescue.test', { ngoEmail: 'saylani@foodrescue.test' });
    await expect(claimTask(kiran, task.id)).rejects.toThrow(/blocked by an administrator/);
  });
});

describe('vehicles and live location', () => {
  it('a rider can add a pickup and switch to it; capacity follows the active vehicle', async () => {
    const tok = await login('eman-rizwan@foodrescue.test'); // car, 150
    expect((await request(app).post('/api/riders/me/vehicles').set(auth(tok)).send({ type: 'BICYCLE' })).status).toBe(400);
    const added = await request(app).post('/api/riders/me/vehicles').set(auth(tok)).send({ type: 'PICKUP', registrationNumber: 'LEB-4411' });
    expect(added.status).toBe(201);
    expect(added.body.vehicle).toMatchObject({ type: 'PICKUP', maxServings: 300, isActive: false });
    const active = (await request(app).get('/api/riders/me/vehicles').set(auth(tok))).body.vehicles.find((v) => v.isActive);
    expect((await request(app).delete(`/api/riders/me/vehicles/${active.id}`).set(auth(tok))).status).toBe(409); // cannot remove the active one
    expect((await request(app).post(`/api/riders/me/vehicles/${added.body.vehicle.id}/activate`).set(auth(tok))).status).toBe(200);
    const me = (await request(app).get('/api/auth/me').set(auth(tok))).body.user.volunteerProfile;
    expect(me).toMatchObject({ vehicleType: 'PICKUP', maxServings: 300 });
  });

  it("the rider's live location is shown to the restaurant and the NGO only during the task", async () => {
    const hassan = await user('volunteer@foodrescue.test');
    const { task } = await acceptedScenario();
    const tok = await login('volunteer@foodrescue.test');
    expect((await request(app).patch('/api/riders/me/location').set(auth(tok)).send({ latitude: 33.7, longitude: 73.05 })).status).toBe(200);
    expect((await getTask(await user('restaurant@foodrescue.test'), task.id)).riderLocation).toBeNull(); // not claimed yet
    await claimTask(await user('volunteer@foodrescue.test'), task.id);
    expect((await getTask(await user('restaurant@foodrescue.test'), task.id)).riderLocation).toMatchObject({ latitude: 33.7, longitude: 73.05 });
    expect((await getTask(await user('ngo@foodrescue.test'), task.id)).riderLocation).toBeTruthy();
    await releaseAll('volunteer@foodrescue.test');
    expect(hassan).toBeTruthy();
  });
});

describe('cancellations (giving a task back)', () => {
  const ibrahim = () => user('ibrahim-malik@foodrescue.test'); // rides for Rizq and MESO

  it('needs a reason; within 5 minutes and before arriving it is free', async () => {
    const { task } = await acceptedScenario();
    await claimTask(await ibrahim(), task.id);
    await expect(unclaimTask(await ibrahim(), task.id, {})).rejects.toMatchObject({ status: 400 });
    const res = await unclaimTask(await ibrahim(), task.id, { reasonCode: 'CLAIMED_BY_MISTAKE' });
    expect(res.cancellation).toMatchObject({ late: false });
    expect(res.status).toBe('OPEN');
  });

  it('late cancellations: 2 in 30 days = warning, 3 = blocked by that NGO until it lifts the block', async () => {
    const before = await notices('ibrahim-malik@foodrescue.test', 'RIDER_WARNING');
    for (let i = 1; i <= 3; i++) {
      const { task } = await acceptedScenario();
      await claimTask(await ibrahim(), task.id);
      await arriveAndGetCode(await ibrahim(), task.id, 'PICKUP'); // arrived: no longer free
      const res = await unclaimTask(await ibrahim(), task.id, { reasonCode: 'VEHICLE_PROBLEM' });
      expect(res.cancellation.late).toBe(true);
      if (i === 2) expect(await notices('ibrahim-malik@foodrescue.test', 'RIDER_WARNING')).toBe(before + 1);
    }
    const rizq = await user('ngo@foodrescue.test');
    const m = await prisma.riderMembership.findFirst({ where: { volunteerId: (await ibrahim()).volunteerProfile.id, organisationId: rizq.organisationId } });
    expect(m.status).toBe('SUSPENDED');
    const { task } = await acceptedScenario();
    await expect(claimTask(await ibrahim(), task.id)).rejects.toThrow(/blocked you/);

    // Only Rizq lifts it
    const ok = await request(app).patch(`/api/riders/organisation/${m.id}`).set(auth(await login('ngo@foodrescue.test'))).send({ action: 'REINSTATE' });
    expect(ok.body.application.status).toBe('APPROVED');
    const record = (await request(app).get('/api/riders/me/record').set(auth(await login('ibrahim-malik@foodrescue.test')))).body.record;
    expect(record.cancellations).toMatchObject({ lateInWindow: 3, level: 'BLOCKED' });
  });
});

describe('no-shows', () => {
  it('warning steps: 1 = warning, 2 = final warning, 3 = no more claims (their NGOs told)', async () => {
    const record = (await request(app).get('/api/riders/me/record').set(auth(await login('abdullah-sheikh@foodrescue.test')))).body.record; // Edhi rider, 1 no-show
    expect(record.warning).toBe('WARNING');
    const edhiBefore = await notices('edhi-foundation@foodrescue.test', 'RIDER_SUSPENDED');
    for (let i = 0; i < 2; i++) {
      const task = await taskFrom('restaurant@foodrescue.test', { ngoEmail: 'edhi-foundation@foodrescue.test' });
      await claimTask(await user('abdullah-sheikh@foodrescue.test'), task.id);
      await prisma.rescueTask.update({ where: { id: task.id }, data: { claimDeadline: new Date(Date.now() - 1000) } });
      await runSweep();
    }
    const after = (await request(app).get('/api/riders/me/record').set(auth(await login('abdullah-sheikh@foodrescue.test')))).body.record;
    expect(after).toMatchObject({ noShows: 3, warning: 'SUSPENDED' });
    expect(await notices('edhi-foundation@foodrescue.test', 'RIDER_SUSPENDED')).toBe(edhiBefore + 1);
    const task = await taskFrom('restaurant@foodrescue.test', { ngoEmail: 'edhi-foundation@foodrescue.test' });
    await expect(claimTask(await user('abdullah-sheikh@foodrescue.test'), task.id)).rejects.toThrow(/no-shows/);
  });

  it('task alerts go only to on-duty riders inside their working hours', () => {
    const noon = new Date('2026-11-28T07:00:00Z'); // 12:00 in Pakistan
    expect(inWorkingHours({ availableFromHour: 12, availableToHour: 18 }, noon)).toBe(true);
    expect(inWorkingHours({ availableFromHour: 22, availableToHour: 6 }, noon)).toBe(false); // night shift
    expect(inWorkingHours({ availableFromHour: 22, availableToHour: 6 }, new Date('2026-11-28T20:00:00Z'))).toBe(true); // 01:00
    expect(inWorkingHours({ availableFromHour: null, availableToHour: null }, noon)).toBe(true);
  });
});

describe('ratings, records and pay per ride', () => {
  let taskId;
  it('after a delivery the donor and NGO rate the rider, and the rider rates both', async () => {
    const hassan = await user('volunteer@foodrescue.test');
    const { task } = await acceptedScenario({ quantity: 20 });
    await deliver(hassan, task.id);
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

  it('the NGO pays per completed ride by distance; the rider sees what is owed', async () => {
    const earnings = (await request(app).get('/api/riders/me/earnings').set(auth(await login('volunteer@foodrescue.test')))).body.earnings;
    const ride = earnings.rides.find((r) => r.taskId === taskId);
    expect(ride.fareRs).toBeGreaterThanOrEqual(200);
    expect(ride.paid).toBe(false);
    const ngo = await login('ngo@foodrescue.test');
    const owed = (await request(app).get('/api/riders/organisation/payouts?paid=false').set(auth(ngo))).body;
    expect(owed.rides.some((r) => r.taskId === taskId)).toBe(true);
    const paid = await request(app).post('/api/riders/organisation/payouts/pay').set(auth(ngo)).send({ taskIds: [taskId] });
    expect(paid.body).toMatchObject({ paid: 1, totalRs: ride.fareRs });
    expect((await request(app).post('/api/riders/organisation/payouts/pay').set(auth(await login('ngo2@foodrescue.test'))).send({ taskIds: [taskId] })).status).toBe(404); // not their ride
    expect((await request(app).get('/api/public/fares')).body.fares[0]).toMatchObject({ fromKm: 0, toKm: 5, rs: 200 });
  });

  it('only within 48 hours of the delivery', async () => {
    await prisma.handoverRecord.updateMany({ where: { taskId, type: 'DELIVERY' }, data: { recordedAt: new Date(Date.now() - 49 * 3_600_000) } });
    const res = await request(app).post(`/api/tasks/${taskId}/rating`).set(auth(await login('volunteer@foodrescue.test'))).send({ stars: 4, target: 'NGO' });
    expect(res.status).toBe(409);
  });

  it('the average shows only after 5 ratings, and a low average warns the rider and their NGOs', async () => {
    const owais = await user('muhammad-owais@foodrescue.test');
    let record = (await request(app).get('/api/riders/me/record').set(auth(await login('muhammad-owais@foodrescue.test')))).body.record;
    expect(record.ratings.average).toBeNull();

    // Four poor ratings already (from earlier deliveries), then one more through the API
    const task = await taskFrom('restaurant@foodrescue.test', { ngoEmail: 'saylani@foodrescue.test' });
    await deliver(owais, task.id);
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

  it("a rider's record shows deliveries, badges and NGOs; only the rider, their NGOs and admins see it", async () => {
    const hassan = await user('volunteer@foodrescue.test');
    const own = (await request(app).get('/api/riders/me/record').set(auth(await login('volunteer@foodrescue.test')))).body.record;
    expect(own.deliveries).toBeGreaterThanOrEqual(1);
    expect(own.badges.map((b) => b.code)).toContain('FIRST_RESCUE');
    expect(own.organisations.map((o) => o.name)).toEqual(expect.arrayContaining(['Rizq', 'Edhi Foundation Islamabad']));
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
  it('rejects bad stars, bad hours, an approved membership without a CNIC check, and two active vehicles', async () => {
    const v = await user('volunteer2@foodrescue.test');
    const donor = await user('restaurant@foodrescue.test');
    const task = await prisma.rescueTask.findFirst();
    await expect(prisma.riderRating.create({ data: { taskId: task.id, direction: 'RIDER_TO_NGO', volunteerId: v.volunteerProfile.id, organisationId: donor.organisationId, raterUserId: v.id, stars: 9 } })).rejects.toThrow(/chk_rating_stars/);
    await expect(prisma.volunteerProfile.update({ where: { id: v.volunteerProfile.id }, data: { availableFromHour: 25, availableToHour: 3 } })).rejects.toThrow(/chk_rider_hours/);
    await expect(prisma.riderMembership.create({ data: { volunteerId: v.volunteerProfile.id, organisationId: (await user('edhi-foundation@foodrescue.test')).organisationId, status: 'APPROVED' } })).rejects.toThrow(/chk_membership_cnic_checked/);
    await expect(prisma.riderVehicle.create({ data: { volunteerId: v.volunteerProfile.id, type: 'CAR', maxServings: 100, isActive: true } })).rejects.toThrow(/Unique constraint/);
  });
});
