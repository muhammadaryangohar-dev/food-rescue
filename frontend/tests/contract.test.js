// API contract tests. No database and no running server are needed.
//
// 1. Every function in src/api calls a method + path that a backend router declares.
// 2. The request bodies the forms build pass the backend's OWN validators: the real
//    routers are mounted with only authentication and the service layer replaced.
//
// The backend's dependencies must be installed (cd backend && npm install) and its
// Prisma client generated. Nothing connects to a database.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  // A deliberately unreachable database: nothing in this file may connect.
  process.env.NODE_ENV = 'test';
  process.env.DATABASE_URL = 'postgresql://nobody:nothing@127.0.0.1:1/none';
  process.env.DIRECT_URL = process.env.DATABASE_URL;
  process.env.JWT_SECRET = 'contract-test-secret-not-used-anywhere';
});

const seen = vi.hoisted(() => ({ body: null }));
const capture = vi.hoisted(() => () => async (...args) => {
  seen.body = args;
  return {};
});

vi.mock('../../backend/src/middleware/auth.js', () => ({
  authenticate: (req, _res, next) => {
    req.user = { id: 1, role: req.headers['x-role'] ?? 'DONOR', organisationId: 1, volunteerProfile: { id: 1 } };
    next();
  },
  requireRole: () => (_req, _res, next) => next(),
  requireVerified: (_req, _res, next) => next(),
  USER_INCLUDE: {},
  signToken: () => '',
}));
vi.mock('../../backend/src/modules/access/access.service.js', () => ({ register: capture(), login: capture(), me: capture(), updateMe: capture(), changePassword: capture() }));
vi.mock('../../backend/src/modules/listings/listing.service.js', () => ({ createListing: capture(), listListings: capture(), getListing: capture(), updateListing: capture(), withdrawListing: capture(), urgency: () => ({}) }));
vi.mock('../../backend/src/modules/matching/request.service.js', () => ({ createRequest: capture(), listRequests: capture(), getRequest: capture(), getMatchDecisions: capture(), updateRequest: capture(), cancelRequest: capture() }));
vi.mock('../../backend/src/modules/events/event.service.js', () => ({ listEvents: capture(), getEvent: capture(), createEvent: capture(), updateEvent: capture(), completeEvent: capture(), confirmLeftovers: capture() }));
vi.mock('../../backend/src/modules/food-prevention/food.service.js', () => ({ listItems: capture(), createItem: capture(), getForecast: capture(), savePlan: capture(), saveActuals: capture(), listRecords: capture(), summary: capture() }));

import { actualsBody, changedFields, eventBody, leftoversBody, listingBody, registerBody, requestBody } from '../src/lib/payloads.js';
import { riderChanges, riderValues } from '../src/pages/shared/Profile.jsx';
import { resolveNotificationLink } from '../src/lib/routes.js';
import { fromLocalInput, toLocalInput } from '../src/lib/format.js';

const backend = (p) => fileURLToPath(new URL(`../../backend/src/${p}`, import.meta.url));
const require = createRequire(backend('app.js'));

let server;
let base;
beforeAll(async () => {
  const express = require('express');
  const { errorHandler } = await import('../../backend/src/middleware/errorHandler.js');
  const app = express();
  app.use(express.json());
  app.use('/auth', (await import('../../backend/src/modules/access/access.routes.js')).default);
  app.use('/listings', (await import('../../backend/src/modules/listings/listing.routes.js')).default);
  app.use('/requests', (await import('../../backend/src/modules/matching/request.routes.js')).default);
  app.use('/events', (await import('../../backend/src/modules/events/event.routes.js')).default);
  app.use('/food', (await import('../../backend/src/modules/food-prevention/food.routes.js')).default);
  app.use(errorHandler);
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
});
afterAll(() => server?.close());

async function send(method, path, body) {
  const res = await fetch(base + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  return { status: res.status, error: data.error };
}
async function accepts(method, path, body) {
  const result = await send(method, path, body);
  expect(result.error, JSON.stringify(result.error)).toBeUndefined();
  expect(result.status).toBeLessThan(300);
}

const soon = (h) => toLocalInput(Date.now() + h * 3_600_000);
const account = { name: 'Ali Khan', email: 'Ali@Example.com', password: 'Secret123', phone: '' };
const place = { orgName: 'My Kitchen', address: 'Shop 12, Blue Area', area: 'Blue Area', latitude: null, longitude: null, contactPhone: '', contactEmail: '' };

describe('registration bodies match registerSchema', () => {
  it.each(['RESTAURANT', 'MARQUEE_CATERER'])('%s with empty optional fields', async (kind) => {
    await accepts('POST', '/auth/register', registerBody(kind, { ...account, ...place, licenceNumber: 'IFA-123', licenceAuthority: 'Islamabad Food Authority', licenceExpiresOn: '' }));
  });
  it('NGO', async () => {
    await accepts('POST', '/auth/register', registerBody('NGO', { ...account, ...place, latitude: 33.7, longitude: 73.05, ngoType: 'SHELTER', beneficiaries: '100', dailyCapacity: '250', serviceRadiusKm: '7.5', description: '', showInDirectory: true, contactPhone: '051-1234567' }));
  });
  it('NGO capacity rule is enforced by the server too', async () => {
    const r = await send('POST', '/auth/register', registerBody('NGO', { ...account, ...place, ngoType: 'SHELTER', beneficiaries: '10', dailyCapacity: '99', serviceRadiusKm: '5' }));
    expect(r.status).toBe(400);
  });
  it('Food Rider with only the required fields', async () => {
    await accepts('POST', '/auth/register', registerBody('RIDER', { ...account, phone: '0300-1234567', cnic: '12345-1234567-1', vehicleType: 'MOTORBIKE', maxServings: '40', drivingLicenceNumber: 'ISB-123456', emergencyContactName: 'Father', emergencyContactPhone: '0300-7654321', acceptConduct: true, availableFromHour: '', availableToHour: '', workRadiusKm: '', availability: '', serviceArea: '' }));
  });
});

describe('listing, request and event bodies', () => {
  const listing = { categoryId: '2', description: 'Chicken pulao', confirmedQuantity: '40', preparedAt: soon(-1), safeUntil: soon(4), collectionDeadline: soon(3), handlingNotes: '', dietaryInfo: 'Halal', otherLocation: false, address: '', area: '', latitude: null, longitude: null, safetyConfirmed: true };
  it('create listing using the profile address', async () => {
    const body = listingBody(listing);
    expect(body).not.toHaveProperty('address');
    await accepts('POST', '/listings', body);
  });
  it('create event leftover listing with another pickup point', async () => {
    await accepts('POST', '/listings', listingBody({ ...listing, otherLocation: true, address: 'Gate 2', area: 'E-11' }, { eventId: '5' }));
  });
  it('edit listing sends only changed fields (the schema is strict)', async () => {
    const before = { description: 'a', handlingNotes: '' };
    const changes = changedFields(before, { description: 'Better description', handlingNotes: '' });
    expect(Object.keys(changes)).toEqual(['description']);
    await accepts('PATCH', '/listings/1', changes);
  });
  it('withdraw with and without a reason', async () => {
    await accepts('POST', '/listings/1/withdraw', {});
    await accepts('POST', '/listings/1/withdraw', { reason: 'Spilled' });
  });
  it('create and cancel request', async () => {
    await accepts('POST', '/requests', requestBody({ categoryId: '2', requestedQuantity: '30', requiredBy: soon(5), notes: '' }));
    await accepts('POST', '/requests/1/cancel', {});
  });
  const event = { name: 'Walima', date: soon(24), venue: 'Main hall', expectedGuests: '300', servingsPerGuest: '1.1', plans: [{ foodItemId: '3', plannedServings: '200' }, { foodItemId: '', plannedServings: '' }] };
  it('create and update event', async () => {
    await accepts('POST', '/events', eventBody(event));
    await accepts('PATCH', '/events/1', eventBody(event));
  });
  it('leftovers, and "no leftovers"', async () => {
    await accepts('POST', '/events/1/leftovers', leftoversBody([{ categoryId: '2', description: 'Biryani', quantity: '30', safeUntil: '', collectionDeadline: '', handlingNotes: '', dietaryInfo: '' }], true));
    await accepts('POST', '/events/1/leftovers', leftoversBody([], false));
  });
});

describe('prevention bodies', () => {
  it('menu item, plan and actuals', async () => {
    await accepts('POST', '/food/items', { name: 'Daal', categoryId: 10 });
    await accepts('POST', '/food/records/plan', { foodItemId: 1, date: '2026-11-29', planned: 0 });
    await accepts('PATCH', '/food/records/actuals', actualsBody(1, '2026-11-29', { prepared: '50', sold: '', wasted: '', wasteReason: '', soldOut: false }));
  });
});

describe('profile and password bodies', () => {
  it('rider profile changes pass the strict schema', async () => {
    const before = riderValues({ vehicleType: 'CAR', maxServings: 150, emergencyContactName: 'Sara', emergencyContactPhone: '0300-1111111', availableFromHour: 9, availableToHour: 17, workRadiusKm: 10 });
    const cleared = riderChanges(before, { ...before, availableFromHour: '', availableToHour: '', maxServings: '120' });
    expect(cleared).toEqual({ availableFromHour: null, availableToHour: null, maxServings: 120 });
    await accepts('PATCH', '/auth/me', { volunteer: cleared });
  });
  it('organisation and account changes', async () => {
    await accepts('PATCH', '/auth/me', { name: 'New Name', phone: null });
    await accepts('PATCH', '/auth/me', { organisation: { area: 'F-8', contactEmail: null, licenceExpiresOn: null } });
    await accepts('POST', '/auth/change-password', { currentPassword: 'Secret123', newPassword: 'Another456' });
  });
});

// ---------------------------------------------------------------- every endpoint exists

function backendRoutes() {
  const app = readFileSync(backend('app.js'), 'utf8');
  const imports = Object.fromEntries([...app.matchAll(/^import (\w+Routes) from '\.\/(modules\/[^']+)';/gm)].map((m) => [m[1], m[2]]));
  const routes = [];
  for (const [, prefix, name] of app.matchAll(/app\.use\('\/api\/([^']+)', (\w+Routes)\)/g)) {
    const source = readFileSync(backend(imports[name]), 'utf8');
    for (const [, method, path] of source.matchAll(/router\.(get|post|patch|put|delete)\(\s*'([^']*)'/g)) {
      const full = `/${prefix}${path === '/' ? '' : path}`;
      routes.push({ method: method.toUpperCase(), pattern: new RegExp(`^${full.replace(/:\w+/g, '[^/]+')}$`) });
    }
  }
  return routes;
}

describe('every front-end API call has a backend route', () => {
  it('matches method and path', async () => {
    const calls = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = async (url, options) => {
      calls.push({ method: options.method, path: new URL(url).pathname.replace(/^\/api/, '') });
      return { ok: true, status: 200, json: async () => ({}) };
    };
    try {
      const api = await import('../src/api/index.js');
      let functions = 0;
      for (const group of Object.values(api)) {
        for (const fn of Object.values(group)) {
          functions += 1;
          await fn(1, 'MY_KEY', 'x');
        }
      }
      expect(calls).toHaveLength(functions);
    } finally {
      globalThis.fetch = realFetch;
    }
    const routes = backendRoutes();
    // /riders/organisation/:id would also match "rating"; both exist, so matching is enough
    const missing = calls.filter((c) => !routes.some((r) => r.method === c.method && r.pattern.test(c.path)));
    expect(missing).toEqual([]);
    expect(calls.length).toBeGreaterThanOrEqual(88);
  });
});

describe('helpers', () => {
  it('Pakistan time survives a round trip', () => {
    expect(fromLocalInput('2026-11-29T18:30')).toBe('2026-11-29T13:30:00.000Z');
    expect(toLocalInput('2026-11-29T13:30:00.000Z')).toBe('2026-11-29T18:30');
  });

  it('every notification link the back-end sends opens a front-end page', () => {
    const user = (role, donorType) => ({ role, donorType });
    const cases = [
      [user('ADMIN'), '/admin/verifications', '/admin/approvals'],
      [user('ADMIN'), '/admin/tasks/4', '/admin/tasks/4'],
      [user('ADMIN'), '/admin/reports/9', '/admin/reports'],
      [user('NGO'), '/organisation/riders', '/ngo/riders'],
      [user('NGO'), '/ngo/offers/3', '/ngo/offers/3'],
      [user('NGO'), '/ngo/requests/3', '/ngo/requests/3'],
      [user('NGO'), '/ngo/tasks/3', '/ngo/tasks/3'],
      [user('NGO'), '/listings/7', '/ngo/food/7'],
      [user('NGO'), '/tasks/8', '/ngo/tasks/8'],
      [user('DONOR', 'RESTAURANT'), '/donor/listings/2', '/restaurant/listings/2'],
      [user('DONOR', 'MARQUEE_CATERER'), '/allocations/2', '/caterer/offers/2'],
      [user('VOLUNTEER'), '/rider/applications', '/rider/organisations'],
      [user('VOLUNTEER'), '/rider/record', '/rider/record'],
      [user('VOLUNTEER'), '/volunteer/tasks/5', '/rider/tasks/5'],
      [user('VOLUNTEER'), '/volunteer/tasks', '/rider/available'],
      [user('VOLUNTEER'), '/allocations/5', '/rider/tasks'],
    ];
    for (const [who, link, target] of cases) expect(resolveNotificationLink(link, who), link).toBe(target);
  });
});
