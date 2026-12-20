// Food Rescue Partners (2026-12-20): donating restaurants are shown publicly only when they opt in.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from './helpers.js';
import { seed } from '../prisma/seed.js';
import { createApp } from '../src/app.js';

const app = createApp();
const login = async (email) => (await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).body.token;

beforeAll(async () => {
  await resetDb();
  await seed(prisma, { activity: true }); // includes past delivered rescues
});
afterAll(() => prisma.$disconnect());

describe('Partners page', () => {
  it('an NGO cannot be listed as a partner', async () => {
    const ngo = await login('ngo@foodrescue.test');
    expect((await request(app).patch('/api/auth/me').set('Authorization', `Bearer ${ngo}`).send({ organisation: { partnerListed: true } })).status).toBe(400);
  });

  it('lists only businesses that opted in, but counts every donor in the totals', async () => {
    await prisma.organisation.updateMany({ where: { type: { not: 'NGO' } }, data: { partnerListed: false } });
    const before = (await request(app).get('/api/public/partners')).body;
    expect(before.partners).toEqual([]);
    expect(before.totals.donors).toBeGreaterThan(0);
    expect(before.totals.servingsDonated).toBeGreaterThan(0);

    // A restaurant that has donated turns it on in its profile
    const donorId = (await prisma.$queryRaw`SELECT l.organisation_id AS id FROM allocations a JOIN surplus_listings l ON l.id = a.listing_id WHERE a.status = 'DELIVERED' LIMIT 1`)[0].id;
    const account = await prisma.user.findFirst({ where: { organisationId: donorId } });
    const token = await login(account.email);
    const res = await request(app).patch('/api/auth/me').set('Authorization', `Bearer ${token}`).send({ organisation: { partnerListed: true } });
    expect(res.status).toBe(200);

    const after = (await request(app).get('/api/public/partners')).body;
    expect(after.partners).toHaveLength(1);
    const p = after.partners[0];
    expect(p).toMatchObject({ id: donorId, deliveries: expect.any(Number), ngosHelped: expect.any(Number) });
    expect(p.servingsDonated).toBeGreaterThan(0);
    expect(['GOLD', 'SILVER', 'BRONZE', null]).toContain(p.badge);
    // Only positive, public figures: no address, phone, licence or leftovers
    expect(Object.keys(p).sort()).toEqual(['area', 'badge', 'city', 'deliveries', 'id', 'name', 'ngosHelped', 'partnerSince', 'servingsDonated', 'servingsLast30Days', 'type'].sort());
  });

  it('a restaurant on the Partners page does not appear in the NGO directory', async () => {
    const list = (await request(app).get('/api/ngos')).body;
    const names = JSON.stringify(list);
    const partner = (await request(app).get('/api/public/partners')).body.partners[0];
    expect(names).not.toContain(partner.name);
  });
});

describe('live activity ticker', () => {
  it('lists recent deliveries, naming only listed partners and directory NGOs', async () => {
    const res = await request(app).get('/api/public/activity?limit=10');
    expect(res.status).toBe(200);
    expect(res.body.activity.length).toBeGreaterThan(0);
    const row = res.body.activity[0];
    expect(Object.keys(row).sort()).toEqual(['at', 'food', 'from', 'fromArea', 'fromType', 'servings', 'to', 'toArea'].sort());
    // Names appear only for businesses on the Partners page
    const listed = new Set((await prisma.organisation.findMany({ where: { partnerListed: true }, select: { name: true } })).map((o) => o.name));
    for (const r of res.body.activity) if (r.from) expect(listed.has(r.from)).toBe(true);
  });
});
