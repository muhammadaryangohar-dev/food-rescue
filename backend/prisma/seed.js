// FoodRescue seed: realistic Islamabad demo data.
//
//   npm run seed                 base data + demo activity (activity only if the DB has no listings yet)
//   npm run seed -- --base-only  only categories, config, organisations and accounts
//   npm run demo:reset -- --yes  wipe everything, then full seed
//
// ACADEMIC DEMO DATA: organisation names are real Islamabad businesses/NGOs used
// only for a university project demo; they are not affiliated with FoodRescue and all
// activity is simulated. All people, licence numbers and phone numbers are fictional.
// See prisma/seed-data/islamabad.js.
//
// Donors are licensed businesses only (restaurants, marquees / caterers / venues).
// Households do not donate; they use the public NGO directory (GET /api/ngos).
//
// Every account uses the password: Password123
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { CONFIG_DEFAULTS } from '../src/config/defaults.js';
import { findArea } from '../src/lib/areas.js';
import { newNonce, deriveOtp, hashOtp } from '../src/lib/otp.js';
import { cnicFingerprint, encryptCnic } from '../src/lib/riders.js';
import { cityOfArea, AUTHORITY_FOR_CITY } from '../src/lib/access.js';
import { haversineKm } from '../src/lib/haversine.js';
import { fareForKm } from '../src/lib/fares.js';
import { weekdayForecast } from '../src/modules/food-prevention/forecast.js';
import { RESTAURANTS, EXPIRED_LICENCE, MARQUEES_CATERERS, NGOS, MANAGER_NAMES, RIDERS, MENUS, DEMO_LOGINS } from './seed-data/islamabad.js';

const prisma = new PrismaClient();
const PASSWORD = 'Password123';
const DOMAIN = 'foodrescue.test';
const HOUR = 3_600_000;
const MIN = 60_000;

// Order matters: ids 1..14 on a fresh database (tests use id 1 = Cooked meals).
// Add new categories at the END so existing ids never change.
// Restaurant categories (scope RESTAURANT), then since 2026-12-13 the marquee / event
// categories (scope EVENT). Equivalent dishes share a matchGroup so they fill the same requests.
const R = 'RESTAURANT';
const E = 'EVENT';
const CATEGORIES = [
  { name: 'Cooked meals', defaultSafeHours: 6, scope: R, matchGroup: 'CURRY' },
  { name: 'Rice and biryani', defaultSafeHours: 6, scope: R, matchGroup: 'RICE' },
  { name: 'Bread and bakery', defaultSafeHours: 24, scope: R, matchGroup: 'BREAD' },
  { name: 'Dairy', defaultSafeHours: 12, scope: R, matchGroup: null },
  { name: 'Fruit and vegetables', defaultSafeHours: 48, scope: R, matchGroup: null },
  { name: 'Sweets and desserts', defaultSafeHours: 24, scope: R, matchGroup: 'SWEETS' },
  { name: 'Packaged food', defaultSafeHours: 72, scope: R, matchGroup: null },
  { name: 'Fast food', defaultSafeHours: 6, scope: R, matchGroup: null },
  { name: 'Barbecue and kababs', defaultSafeHours: 6, scope: R, matchGroup: 'BBQ' },
  { name: 'Lentils and vegetable dishes', defaultSafeHours: 6, scope: R, matchGroup: null },
  { name: 'Nihari and haleem', defaultSafeHours: 6, scope: R, matchGroup: null }, // was "Pizza and pasta" (id 11); restaurants are desi now
  { name: 'Salads and raita', defaultSafeHours: 4, scope: R, matchGroup: 'SALAD' },
  { name: 'Breakfast items', defaultSafeHours: 6, scope: R, matchGroup: null },
  { name: 'Drinks and juices', defaultSafeHours: 24, scope: R, matchGroup: 'DRINKS' },
  // ---- marquee / event food (ids 15..23)
  { name: 'Qorma and salan', defaultSafeHours: 6, scope: E, matchGroup: 'CURRY' },
  { name: 'Biryani and pulao', defaultSafeHours: 6, scope: E, matchGroup: 'RICE' },
  { name: 'Chinese food', defaultSafeHours: 6, scope: E, matchGroup: 'CHINESE' },
  { name: 'Starters and snacks', defaultSafeHours: 4, scope: E, matchGroup: 'STARTERS' },
  { name: 'Tikka and kababs', defaultSafeHours: 6, scope: E, matchGroup: 'BBQ' },
  { name: 'Naan and roti', defaultSafeHours: 12, scope: E, matchGroup: 'BREAD' },
  { name: 'Mithai and desserts', defaultSafeHours: 24, scope: E, matchGroup: 'SWEETS' },
  { name: 'Raita and salad', defaultSafeHours: 4, scope: E, matchGroup: 'SALAD' },
  { name: 'Beverages', defaultSafeHours: 24, scope: E, matchGroup: 'DRINKS' },
];

// ---------------------------------------------------------------- helpers

/** Deterministic pseudo-random numbers, so every seed run produces the same data. */
function rng(seedText) {
  let h = 2166136261;
  for (const c of String(seedText)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const phone = (n) => `0300-00${String(n).padStart(5, '0')}`; // reserved-looking fake range

/** Area centre plus a small fixed offset per organisation, so map pins do not stack. */
function locate(area, key) {
  const a = findArea(area);
  if (!a) throw new Error(`Unknown area in seed data: ${area}`);
  const r = rng(key);
  return { area: a.name, latitude: +(a.latitude + (r() - 0.5) * 0.004).toFixed(6), longitude: +(a.longitude + (r() - 0.5) * 0.004).toFixed(6) };
}

/**
 * Fictional food licence: valid for a year, or expired 20 days ago for EXPIRED_LICENCE.
 * Islamabad businesses hold an Islamabad Food Authority licence (IFA-DEMO-...), Rawalpindi
 * ones (incl. Bahria Town) a Punjab Food Authority licence (PFA-DEMO-...). Restaurants are
 * ...R001, marquees / caterers ...M001, in list order, so numbers never collide.
 */
function licenceFor(slug, prefix, n, area) {
  const expires = new Date();
  expires.setUTCHours(0, 0, 0, 0);
  expires.setUTCDate(expires.getUTCDate() + (EXPIRED_LICENCE.includes(slug) ? -20 : 365));
  const city = cityOfArea(area);
  const code = city === 'Rawalpindi' ? 'PFA' : 'IFA';
  return { city, licenceNumber: `${code}-DEMO-${prefix}${String(n).padStart(3, '0')}`, licenceAuthority: AUTHORITY_FOR_CITY[city], licenceExpiresOn: expires };
}

/** Fictional owner of a donor business (the manager), with a fake CNIC's last 4 digits. */
const ownerFor = (n) => ({ ownerName: MANAGER_NAMES[n % MANAGER_NAMES.length], ownerCnicLast4: String(1000 + n).slice(-4) });

function emailFor(key) {
  const alias = Object.entries(DEMO_LOGINS).find(([, target]) => target === key)?.[0];
  return `${alias || slugify(key)}@${DOMAIN}`;
}

// ---------------------------------------------------------------- base data

async function upsertOrg(client, data) {
  const existing = await client.organisation.findFirst({ where: { name: data.name } });
  if (existing) return client.organisation.update({ where: { id: existing.id }, data });
  return client.organisation.create({ data });
}

async function upsertUser(client, { email, ...data }) {
  return client.user.upsert({ where: { email }, update: { name: data.name, phone: data.phone, role: data.role, donorType: data.donorType ?? null, organisationId: data.organisationId ?? null }, create: { email, ...data } });
}

// Renamed categories: [old name, new name]. Renamed in place so the id (and every listing,
// request and menu item that uses it) stays the same on a database seeded before.
const RENAMED_CATEGORIES = [['Pizza and pasta', 'Nihari and haleem']];

async function seedBase(client, passwordHash) {
  for (const [from, to] of RENAMED_CATEGORIES) {
    const old = await client.foodCategory.findUnique({ where: { name: from } });
    if (old && !(await client.foodCategory.findUnique({ where: { name: to } }))) await client.foodCategory.update({ where: { id: old.id }, data: { name: to } });
  }
  for (const c of CATEGORIES) await client.foodCategory.upsert({ where: { name: c.name }, update: { defaultSafeHours: c.defaultSafeHours, scope: c.scope, matchGroup: c.matchGroup }, create: c });
  for (const [key, { value, description }] of Object.entries(CONFIG_DEFAULTS)) {
    await client.systemConfig.upsert({ where: { key }, update: { description }, create: { key, value, description } });
  }

  await upsertUser(client, { email: `admin@${DOMAIN}`, name: 'Platform Admin', role: 'ADMIN', passwordHash, phone: phone(1) });

  const orgs = {}; // slug -> organisation (with type)
  let n = 0;
  const managerFor = async (slug, org, role, donorType) => {
    const name = MANAGER_NAMES[n % MANAGER_NAMES.length];
    n++;
    const user = await upsertUser(client, { email: emailFor(slug), name, role, donorType, organisationId: org.id, passwordHash, phone: phone(100 + n) });
    orgs[slug] = { ...org, managerId: user.id };
  };

  let restaurantNo = 0;
  let marqueeNo = 0;
  const contact = (slug) => ({ contactPhone: phone(200 + n), contactEmail: emailFor(slug) });
  for (const [slug, name, area, address, status, menu] of RESTAURANTS) {
    const org = await upsertOrg(client, { name, type: 'RESTAURANT', address, ...locate(area, slug), ...licenceFor(slug, 'R', ++restaurantNo, area), ...ownerFor(n), ...contact(slug), locationSource: 'AREA', verificationStatus: status, dailyCapacity: null, serviceRadiusKm: null });
    await managerFor(slug, { ...org, menu }, 'DONOR', 'RESTAURANT');
  }
  for (const [slug, name, area, address, status] of MARQUEES_CATERERS) {
    const org = await upsertOrg(client, { name, type: 'MARQUEE_CATERER', address, ...locate(area, slug), ...licenceFor(slug, 'M', ++marqueeNo, area), ...ownerFor(n), ...contact(slug), locationSource: 'AREA', verificationStatus: status, dailyCapacity: null, serviceRadiusKm: null });
    await managerFor(slug, { ...org, menu: 'marquee' }, 'DONOR', 'MARQUEE_CATERER');
  }
  for (const [slug, name, area, address, status, capacity, radius, ngoType, beneficiaries, showInDirectory] of NGOS) {
    const description = `Collects surplus cooked food from licensed restaurants and caterers and serves meals to people in need around ${findArea(area).name} (up to about ${radius} km).`;
    const org = await upsertOrg(client, { name, type: 'NGO', ngoType, beneficiaries, showInDirectory, address, ...locate(area, slug), ...contact(slug), locationSource: 'AREA', description, verificationStatus: status, dailyCapacity: capacity, serviceRadiusKm: radius });
    await managerFor(slug, org, 'NGO', null);
  }

  const volunteers = [];
  // Food Riders: profile (fake CNIC fingerprint), and memberships with their status history
  const DAY_MS = 24 * 3_600_000;
  const RELATION = ['Father', 'Mother', 'Brother', 'Sister'];
  for (const [i, rider] of RIDERS.entries()) {
    const user = await upsertUser(client, { email: emailFor(rider.name), name: rider.name, role: 'VOLUNTEER', passwordHash, phone: phone(500 + i) });
    const cnic = `99999${String(i + 1).padStart(7, '0')}1`; // FICTIONAL: 99999 is not a real district code
    const approved = rider.orgs.some(([, status]) => status === 'APPROVED');
    const profile = {
      availability: rider.availability,
      serviceArea: rider.area ? findArea(rider.area).name : null,
      approvalStatus: rider.blocked ? 'REJECTED' : approved ? 'VERIFIED' : 'PENDING',
      // The admin's first check (CNIC, name, driving licence, vehicle papers)
      adminCheckStatus: rider.blocked ? 'REJECTED' : rider.adminPending ? 'PENDING' : 'VERIFIED',
      adminCheckedAt: rider.adminPending ? null : new Date(Date.now() - 31 * DAY_MS),
      adminRejectionCode: rider.blocked ? 'BAD_CUSTOMER_EXPERIENCE' : null,
      adminRejectionNote: rider.blocked ? 'Repeated complaints about this rider. Three no-shows.' : null,
      drivingLicenceNumber: `DL-DEMO-${String(i + 1).padStart(4, '0')}`, // FICTIONAL
      noShowCount: rider.noShows,
      cnicHash: cnicFingerprint(cnic),
      cnicLast4: cnic.slice(-4),
      cnicEncrypted: encryptCnic(cnic), // fictional number, stored encrypted like a real one
      vehicleType: rider.vehicle,
      maxServings: rider.capacity,
      emergencyContactName: `${RELATION[i % 4]} of ${rider.name}`,
      emergencyContactPhone: phone(700 + i),
      onDuty: rider.onDuty,
      conductAcceptedAt: new Date(Date.now() - 30 * DAY_MS),
      availableFromHour: rider.hours?.[0] ?? null,
      availableToHour: rider.hours?.[1] ?? null,
    };
    const v = await client.volunteerProfile.upsert({ where: { userId: user.id }, update: profile, create: { userId: user.id, ...profile } });
    volunteers.push({ ...v, name: rider.name });
    // The rider's vehicle (active); FICTIONAL registration number
    await client.riderVehicle.deleteMany({ where: { volunteerId: v.id } });
    await client.riderVehicle.create({ data: { volunteerId: v.id, type: rider.vehicle, maxServings: rider.capacity, registrationNumber: `DEMO-${100 + i}`, isActive: true } });

    for (const [k, [slug, status, reason]] of rider.orgs.entries()) {
      const org = orgs[slug];
      // Pending applications are recent (they expire after 7 days); decided ones are older
      const appliedAt = new Date(Date.now() - (status === 'PENDING' ? 2 : status === 'REJECTED' ? 3 : 25 - k) * DAY_MS);
      const decidedAt = status === 'PENDING' ? null : new Date(appliedAt.getTime() + DAY_MS);
      const suspendedAt = new Date(Date.now() - 2 * DAY_MS);
      const accepted = status === 'APPROVED' || status === 'SUSPENDED';
      const data = {
        status,
        decisionReason: reason ?? null,
        cnicCheckedAt: accepted ? decidedAt : null,
        termsAcceptedAt: accepted ? decidedAt : null,
        decidedById: decidedAt ? org.managerId : null,
        appliedAt,
        decidedAt: status === 'SUSPENDED' ? suspendedAt : decidedAt,
        cooldownUntil: status === 'REJECTED' ? new Date(decidedAt.getTime() + 7 * DAY_MS) : null,
      };
      const m = await client.riderMembership.upsert({
        where: { volunteerId_organisationId: { volunteerId: v.id, organisationId: org.id } },
        update: data,
        create: { volunteerId: v.id, organisationId: org.id, ...data },
      });
      const h = [{ entity: 'RIDER_MEMBERSHIP', entityId: m.id, toStatus: 'PENDING', reason: 'Rider applied', actorUserId: user.id, time: appliedAt }];
      if (accepted) h.push({ entity: 'RIDER_MEMBERSHIP', entityId: m.id, fromStatus: 'PENDING', toStatus: 'APPROVED', reason: `approved (CNIC ending ${cnic.slice(-4)} checked)`, actorUserId: org.managerId, time: decidedAt });
      if (status === 'SUSPENDED') h.push({ entity: 'RIDER_MEMBERSHIP', entityId: m.id, fromStatus: 'APPROVED', toStatus: 'SUSPENDED', reason: `suspended: ${reason}`, actorUserId: org.managerId, time: suspendedAt });
      if (status === 'REJECTED') h.push({ entity: 'RIDER_MEMBERSHIP', entityId: m.id, fromStatus: 'PENDING', toStatus: 'REJECTED', reason: `rejected: ${reason}`, actorUserId: org.managerId, time: decidedAt });
      await client.statusHistory.createMany({ data: h });
    }
  }

  return { orgs, volunteers };
}

// ---------------------------------------------------------------- demo activity

const WEEKDAY_FACTOR = [1.2, 0.85, 0.9, 0.95, 1.0, 1.25, 1.3]; // Sun..Sat (Fri/Sat busiest)
// Restaurant records go back HISTORY_DAYS; the last FORECAST_DAYS also store the forecast that
// was shown (needs 2+ weeks of history), so the impact chart's 30 days all have a Prevented value
const HISTORY_DAYS = 44;
const FORECAST_DAYS = 30;

async function seedFoodRecords(client, orgs, categoryByName) {
  let records = 0;
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  for (const org of Object.values(orgs)) {
    if (!org.menu || org.verificationStatus !== 'VERIFIED') continue;
    for (const [itemName, catName, base] of MENUS[org.menu]) {
      const item = await client.foodItem.upsert({
        where: { organisationId_name: { organisationId: org.id, name: itemName } },
        update: {},
        create: { organisationId: org.id, name: itemName, categoryId: categoryByName[catName].id },
      });
      if (org.type !== 'RESTAURANT') continue; // events plan per event, no daily records
      const r = rng(`${org.name}:${itemName}`);
      const rows = [];
      for (let d = HISTORY_DAYS; d >= 1; d--) {
        const date = new Date(today.getTime() - d * 24 * HOUR);
        let sold = Math.round(base * WEEKDAY_FACTOR[date.getUTCDay()] * (0.88 + r() * 0.24));
        const planned = Math.round(sold * (1.08 + r() * 0.14));
        // The forecast the restaurant saw when it saved this plan: Member 2's own formula over
        // the records seeded before this day (only for the last FORECAST_DAYS, which have
        // at least two weeks of history behind them)
        const forecastShown = d <= FORECAST_DAYS ? weekdayForecast(date, rows).forecast : null;
        // Before forecasts existed, kitchens trimmed their plan a little by feel. With a forecast,
        // a restaurant cooks what it planned UNLESS it gets a HIGH surplus warning (plan 20%+
        // above the forecast) and follows it (7 times in 10), cooking close to the forecast.
        // So Prevented only counts food saved because of a warning, never random trimming.
        let prepared = forecastShown ? planned : planned - Math.round(r() * 0.06 * planned);
        if (forecastShown && planned >= forecastShown * 1.2 && r() < 0.7) {
          prepared = Math.round(forecastShown * (1 + r() * 0.05));
        }
        const soldOut = r() < 0.07;
        if (soldOut || sold > prepared) sold = prepared;
        const wasted = Math.max(0, prepared - sold);
        rows.push({ foodItemId: item.id, date, planned, forecastShown, prepared, sold, wasted, soldOut, wasteReason: wasted > prepared * 0.1 ? 'Over-prepared for expected demand' : null });
      }
      const { count } = await client.dailyFoodRecord.createMany({ data: rows, skipDuplicates: true });
      records += count;
    }
  }
  return records;
}

async function seedEvents(client, orgs) {
  const plan = async (org, data, servings) => {
    const items = await client.foodItem.findMany({ where: { organisationId: org.id } });
    const event = await client.event.create({ data: { organisationId: org.id, ...data } });
    await client.eventFoodPlan.createMany({ data: items.map((it, i) => ({ eventId: event.id, foodItemId: it.id, plannedServings: servings[i % servings.length] })) });
    await client.statusHistory.create({ data: { entity: 'EVENT', entityId: event.id, toStatus: data.status, reason: 'Seed data', time: data.date } });
    return event;
  };
  const now = Date.now();
  const past = await plan(orgs['serena-hotel'], { eventType: 'CORPORATE', name: 'Corporate Annual Dinner', date: new Date(now - 3 * 24 * HOUR), venue: 'Serena Hotel Islamabad, Grand Ballroom', expectedGuests: 450, servingsPerGuest: 1.2, status: 'CONFIRMED' }, [300, 220, 400]);
  const today = await plan(orgs['islamabad-club'], { eventType: 'WALIMA', name: 'Wedding Reception (Walima)', date: new Date(now - 5 * HOUR), venue: 'Islamabad Club Lawn', expectedGuests: 600, servingsPerGuest: 1.1, status: 'COMPLETED' }, [400, 300, 500]);
  const upcoming = await plan(orgs['marriott-islamabad'], { eventType: 'CONFERENCE', name: 'Tech Conference Lunch', date: new Date(now + 5 * 24 * HOUR), venue: 'Islamabad Marriott Hotel, Margalla Hall', expectedGuests: 300, servingsPerGuest: 1.0, status: 'PLANNED' }, [200, 150, 250]);
  const marquee = await plan(orgs['park-road-banquet'], { eventType: 'BARAAT', name: 'Wedding Baraat Dinner', date: new Date(now + 2 * 24 * HOUR), venue: 'Park Road Banquet Hall, Hall A', expectedGuests: 800, servingsPerGuest: 1.1, status: 'PLANNED' }, [500, 400, 600]);
  const e11 = await plan(orgs['monal-marquee'], { eventType: 'MEHNDI', name: 'Mehndi Night', date: new Date(now + 3 * 24 * HOUR), venue: 'Monal Marquee, E-11', expectedGuests: 500, servingsPerGuest: 1.0, status: 'PLANNED' }, [350, 250, 400]);
  // More events across E-11, the Expressway, Bahria Town, DHA and Shakarparian.
  // [organisation slug, event type, event name, offset from now, venue, guests, servings per guest, status]
  const DAY = 24 * HOUR;
  const more = [
    ['zarrar-banquet', 'WALIMA', 'Wedding Walima', -6 * HOUR, 'Zarrar Banquet Hall, DHA Phase 2', 500, 1.1, 'COMPLETED'],
    ['capital-banquet', 'CORPORATE', 'Corporate Dinner', -4 * HOUR, 'Capital Banquet & Marquee, DHA Phase 2', 300, 1.0, 'COMPLETED'],
    ['bahria-grand-hall', 'EDUCATIONAL', 'School Annual Dinner', -1 * DAY, 'Bahria Grand Hall, Bahria Town Phase 7', 350, 1.0, 'COMPLETED'],
    ['margalla-grande', 'WALIMA', 'Wedding Walima', -3 * HOUR, 'Margalla Grande, E-11', 450, 1.0, 'COMPLETED'],
    ['monal-marquee', 'BARAAT', 'Wedding Baraat', -2 * HOUR, 'Monal Marquee, E-11', 400, 1.0, 'COMPLETED'],
    ['aura-grande', 'ENGAGEMENT', 'Engagement Ceremony (Mangni)', -2 * DAY, 'Aura Grande Complex, E-11', 400, 1.0, 'COMPLETED'],
    ['rubaish-marquee', 'MEHNDI', 'Wedding Mehndi', 1 * DAY, 'Rubaish Marquee, Bahria Town Phase 7', 450, 1.0, 'PLANNED'],
    ['fortress-marquee', 'BARAAT', 'Wedding Baraat', 4 * DAY, 'Fortress Marquee, Islamabad Expressway', 700, 1.1, 'PLANNED'],
    ['empire-marquee', 'BIRTHDAY', 'Birthday Banquet', 6 * DAY, 'Empire Marquee, Islamabad Expressway', 200, 1.0, 'PLANNED'],
    ['pak-china-centre', 'GOVERNMENT', 'Food Festival Lunch', 7 * DAY, 'Pak-China Friendship Centre, Shakarparian', 600, 1.0, 'PLANNED'],
    ['taj-marquee', 'WALIMA', 'Valima Reception', 9 * DAY, 'Taj Marquee, E-11', 550, 1.1, 'PLANNED'],
  ];
  const extra = {};
  for (const [slug, eventType, name, offset, venue, guests, perGuest, status] of more) {
    const servings = [0.9, 0.6, 0.7].map((f) => Math.round(guests * f));
    extra[slug] = await plan(orgs[slug], { eventType, name, date: new Date(now + offset), venue, expectedGuests: guests, servingsPerGuest: perGuest, status }, servings);
  }
  return { past, today, upcoming, marquee, e11, ...extra };
}

/** One completed (or failed / expired) rescue in the past, with its full audit trail. */
async function pastRescue(client, ctx, { daysAgo, donor, ngo, volunteer, category, qty, outcome = 'DELIVERED', partial = 0, selfCollect = false, eventId = null, r }) {
  const t0 = new Date(Date.now() - daysAgo * 24 * HOUR - (2 + r() * 4) * HOUR); // evening-ish, days ago
  const at = (m) => new Date(t0.getTime() + m * MIN);
  const safeUntil = at(category.defaultSafeHours * 60);
  const source = { sourceType: eventId ? 'EVENT' : 'RESTAURANT', organisationId: donor.org.id, eventId };
  const loc = donor.org;

  const request = await client.nGORequest.create({
    data: { ngoId: ngo.id, createdById: ngo.managerId, categoryId: category.id, requestedQuantity: qty, requiredBy: at(300), status: outcome === 'DELIVERED' ? 'FULFILLED' : 'EXPIRED', createdAt: at(-60) },
  });
  const listing = await client.surplusListing.create({
    data: {
      ...source, createdById: donor.userId, categoryId: category.id, description: donor.dish, confirmedQuantity: qty,
      preparedAt: t0, safeUntil, collectionDeadline: new Date(safeUntil.getTime() - 60 * MIN), address: loc.address, area: loc.area,
      latitude: loc.latitude, longitude: loc.longitude, safetyConfirmed: true, status: outcome === 'EXPIRED' ? 'EXPIRED' : 'CLOSED', createdAt: at(5),
    },
  });

  const score = Math.round((62 + r() * 33) * 10) / 10;
  const parts = [0.3, 0.25, 0.2, 0.15, 0.1].map((w) => Math.round(score * w * (0.9 + r() * 0.2) * 10) / 10);
  const scoreBreakdown = { freshness: parts[0], feasibility: parts[1], quantityFit: parts[2], proximity: parts[3], fairness: parts[4] };
  const delivered = qty - partial;
  const status = outcome === 'DELIVERED' ? 'DELIVERED' : outcome === 'FAILED' ? 'FAILED' : 'EXPIRED';
  const allocation = await client.allocation.create({
    data: {
      listingId: listing.id, requestId: request.id, quantity: qty, status, score, scoreBreakdown,
      lostQuantity: outcome === 'DELIVERED' ? partial : outcome === 'FAILED' ? qty : 0,
      explanation: `Best match for ${ngo.name}: fresh food ${Math.round(category.defaultSafeHours)}h safe window, within service radius.`,
      proposedAt: at(15), responseDeadline: at(45), pickupDeadline: outcome === 'EXPIRED' ? null : at(135),
      decisionReason: outcome === 'FAILED' ? 'Not delivered before safe-until time' : outcome === 'EXPIRED' ? 'NGO did not respond before the response deadline' : null,
    },
  });

  const h = [
    ['LISTING', listing.id, null, 'OPEN', 'Listing created', 5, donor.userId],
    ['REQUEST', request.id, null, 'OPEN', 'Request created', -60, ngo.managerId],
    ['ALLOCATION', allocation.id, null, 'PROPOSED', allocation.explanation, 15, null],
  ];

  if (outcome === 'EXPIRED') {
    h.push(['ALLOCATION', allocation.id, 'PROPOSED', 'EXPIRED', 'NGO did not respond before the response deadline', 46, null]);
    h.push(['LISTING', listing.id, 'OPEN', 'EXPIRED', 'Collection deadline passed', category.defaultSafeHours * 60 - 59, null]);
    h.push(['REQUEST', request.id, 'OPEN', 'EXPIRED', 'Required-by time passed', 301, null]);
  } else {
    const nonce = newNonce();
    const task = await client.rescueTask.create({
      data: {
        allocationId: allocation.id, collectorType: selfCollect ? 'NGO' : 'VOLUNTEER', volunteerId: selfCollect ? null : volunteer.id,
        otpNonce: nonce, pickupOtpHash: hashOtp(deriveOtp(nonce, 'PICKUP')), deliveryOtpHash: hashOtp(deriveOtp(nonce, 'DELIVERY')),
        otpExpiresAt: safeUntil, claimDeadline: at(80), status: outcome === 'DELIVERED' ? 'DELIVERED' : 'CANCELLED', createdAt: at(30),
        claimedAt: selfCollect ? at(30) : at(40),
        // Rider fare for a completed ride (straight-line estimate in the seed); older rides already paid
        ...(outcome === 'DELIVERED' && !selfCollect
          ? (() => {
              const km = Math.round(haversineKm(loc.latitude, loc.longitude, ngo.latitude, ngo.longitude) * 10) / 10;
              return { rideDistanceKm: km, fareRs: fareForKm(km), farePaidAt: daysAgo > 3 ? at(24 * 60) : null };
            })()
          : {}),
      },
    });
    const collectorUserId = selfCollect ? ngo.managerId : volunteer.userId;
    await client.handoverRecord.create({ data: { taskId: task.id, type: 'PICKUP', quantity: qty, giverQuantity: qty, receiverQuantity: qty, recordedById: collectorUserId, recordedAt: at(70) } });
    h.push(
      ['ALLOCATION', allocation.id, 'PROPOSED', 'ACCEPTED', selfCollect ? 'Accepted (NGO will self-collect)' : 'Accepted', 30, ngo.managerId],
      ['TASK', task.id, null, selfCollect ? 'CLAIMED' : 'OPEN', selfCollect ? 'NGO self-collect' : 'Waiting for a volunteer', 30, ngo.managerId],
    );
    if (!selfCollect) h.push(['TASK', task.id, 'OPEN', 'CLAIMED', `Claimed by volunteer ${volunteer.name}`, 40, volunteer.userId]);
    h.push(
      ['TASK', task.id, 'CLAIMED', 'PICKED_UP', 'Pickup verified by code', 70, collectorUserId],
      ['ALLOCATION', allocation.id, 'ACCEPTED', 'PICKED_UP', `Picked up ${qty} servings`, 70, collectorUserId],
    );
    if (outcome === 'DELIVERED') {
      await client.handoverRecord.create({ data: { taskId: task.id, type: 'DELIVERY', quantity: delivered, giverQuantity: delivered, receiverQuantity: delivered, recordedById: collectorUserId, recordedAt: at(105) } });
      const lostNote = partial ? ` (${partial} servings lost on the way)` : '';
      h.push(
        ['TASK', task.id, 'PICKED_UP', 'DELIVERED', `Delivery verified by code${lostNote}`, 105, collectorUserId],
        ['ALLOCATION', allocation.id, 'PICKED_UP', 'DELIVERED', `Delivered ${delivered} servings${lostNote}`, 105, collectorUserId],
        ['REQUEST', request.id, 'OPEN', 'FULFILLED', 'All requested food delivered', 105, collectorUserId],
        ['LISTING', listing.id, 'OPEN', 'CLOSED', 'All food allocated and handled', 105, collectorUserId],
      );
    } else {
      h.push(
        ['ALLOCATION', allocation.id, 'PICKED_UP', 'FAILED', 'Late delivery: food passed its safe-until time', category.defaultSafeHours * 60 + 1, null],
        ['TASK', task.id, 'PICKED_UP', 'CANCELLED', 'Late delivery', category.defaultSafeHours * 60 + 1, null],
        ['LISTING', listing.id, 'OPEN', 'CLOSED', 'All food allocated and handled', category.defaultSafeHours * 60 + 1, null],
        ['REQUEST', request.id, 'OPEN', 'EXPIRED', 'Required-by time passed', 301, null],
      );
    }
  }

  await client.statusHistory.createMany({
    data: h.map(([entity, entityId, fromStatus, toStatus, reason, minutes, actorUserId]) => ({ entity, entityId, fromStatus, toStatus, reason, actorUserId, time: at(minutes) })),
  });
  ctx.counts[outcome]++;
}

async function seedPastRescues(client, { orgs, volunteers, events }, categoryByName) {
  const r = rng('past-rescues');
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const ngos = Object.values(orgs).filter((o) => o.type === 'NGO' && o.verificationStatus === 'VERIFIED');
  const restaurants = Object.values(orgs).filter((o) => o.type === 'RESTAURANT' && o.verificationStatus === 'VERIFIED');
  const vols = volunteers.filter((v) => v.approvalStatus === 'VERIFIED');
  const ctx = { counts: { DELIVERED: 0, FAILED: 0, EXPIRED: 0 } };

  for (let i = 0; i < 34; i++) {
    const daysAgo = 1 + Math.floor((i / 34) * 14);
    const org = pick(restaurants);
    const [dish, catName] = pick(MENUS[org.menu]);
    const category = categoryByName[catName];
    const donor = { org, userId: org.managerId, dish: `${dish} (end-of-day surplus)` };
    const qty = 15 + Math.floor(r() * 50);
    const outcome = i % 11 === 7 ? 'FAILED' : i % 13 === 9 ? 'EXPIRED' : 'DELIVERED';
    await pastRescue(client, ctx, {
      daysAgo, donor, category, qty, outcome, r,
      ngo: pick(ngos), volunteer: pick(vols.filter((v) => (v.maxServings ?? qty) >= qty)), selfCollect: i % 5 === 2,
      partial: outcome === 'DELIVERED' && i % 7 === 3 ? Math.min(3, qty - 1) : 0,
    });
  }

  // The past event's leftovers (Serena Corporate Dinner) were rescued by Edhi Foundation
  const serena = orgs['serena-hotel'];
  await pastRescue(client, ctx, {
    daysAgo: 3, r, eventId: events.past.id, outcome: 'DELIVERED',
    donor: { org: serena, userId: serena.managerId, dish: 'Corporate dinner leftovers: chicken qorma, pulao and naan' },
    ngo: orgs['edhi-foundation'], volunteer: vols[0], category: categoryByName['Qorma and salan'], qty: 120,
  });
  return ctx.counts;
}

/**
 * Ratings for the past rider deliveries: donor and NGO rate the rider, the rider rates both.
 * Riders with no-shows get lower stars, so their records look different.
 */
async function seedRatings(client) {
  const r = rng('ratings');
  const PRAISE = ['On time and polite', 'Food kept covered and clean', 'Very quick handover', 'Called ahead, great communication'];
  const FOR_ORGS = ['Food was packed and ready', 'Code given quickly', 'Had to wait 15 minutes', 'Friendly staff'];
  const tasks = await client.rescueTask.findMany({
    where: { status: 'DELIVERED', collectorType: 'VOLUNTEER', volunteerId: { not: null } },
    include: { allocation: { include: { listing: true, request: true } }, handovers: true, volunteer: { select: { userId: true, noShowCount: true } } },
  });
  const data = [];
  for (const t of tasks) {
    const at = t.handovers.find((h) => h.type === 'DELIVERY')?.recordedAt ?? new Date();
    const base = t.volunteer.noShowCount >= 2 ? 2 : t.volunteer.noShowCount === 1 ? 3 : 4;
    const stars = (b) => Math.max(1, Math.min(5, b + Math.round(r() * 1.4 - 0.2)));
    const words = (list) => (r() < 0.35 ? list[Math.floor(r() * list.length)] : null);
    const { listing, request } = t.allocation;
    const time = new Date(at.getTime() + 30 * 60_000);
    data.push(
      { taskId: t.id, direction: 'DONOR_TO_RIDER', volunteerId: t.volunteerId, organisationId: listing.organisationId, raterUserId: listing.createdById, stars: stars(base), comment: words(PRAISE), createdAt: time },
      { taskId: t.id, direction: 'NGO_TO_RIDER', volunteerId: t.volunteerId, organisationId: request.ngoId, raterUserId: request.createdById, stars: stars(base), comment: words(PRAISE), createdAt: time },
      { taskId: t.id, direction: 'RIDER_TO_DONOR', volunteerId: t.volunteerId, organisationId: listing.organisationId, raterUserId: t.volunteer.userId, stars: stars(4), comment: words(FOR_ORGS), createdAt: time },
      { taskId: t.id, direction: 'RIDER_TO_NGO', volunteerId: t.volunteerId, organisationId: request.ngoId, raterUserId: t.volunteer.userId, stars: stars(4), comment: words(FOR_ORGS), createdAt: time },
    );
  }
  const { count } = await client.riderRating.createMany({ data, skipDuplicates: true });
  return count;
}

/** Live data: open listings (one near expiry) and open NGO requests, relative to now. */
async function seedCurrent(client, { orgs, events }, categoryByName) {
  const now = Date.now();
  const listingSpecs = [
    ['savour-foods', 'Chicken pulao and shami kabab (lunch surplus)', 'Rice and biryani', 60, 1.0],
    ['kabul-restaurant', 'Kabuli pulao and chapli kabab', 'Rice and biryani', 45, 1.5],
    ['usmania', 'Chicken karahi and roghni naan', 'Cooked meals', 35, 0.5],
    ['tehzeeb-bakers', 'Chicken patties and sandwich bread', 'Bread and bakery', 80, 3],
    ['kitchen-cuisine', 'Assorted pastries and buns', 'Sweets and desserts', 50, 2],
    ['student-biryani', 'Chicken biryani (lunch degh surplus)', 'Rice and biryani', 30, 1],
    ['karachi-naseeb-biryani', 'Chicken biryani and raita', 'Rice and biryani', 40, 2],
    ['dilli-darwaza', 'Beef nihari and khamiri roti', 'Nihari and haleem', 25, 4.5], // near expiry: < 2 h left
    ['rahat-bakers', 'Bread loaves and rusks', 'Bread and bakery', 70, 5],
    ['des-pardes', 'Daal chawal and chicken qorma', 'Cooked meals', 30, 1],
    ['kfc-f7', 'Zinger burgers (unsold, boxed)', 'Fast food', 20, 2],
    ['butt-karahi-f8', 'Chicken karahi and naan', 'Cooked meals', 25, 1.5],
    ['bbq-tonight-bahria', 'Seekh kabab and chicken boti', 'Barbecue and kababs', 30, 1],
    ['bundu-khan', 'Chicken tikka and naan', 'Cooked meals', 35, 2],
    ['savour-foods-pindi', 'Pulao kabab (lunch surplus)', 'Rice and biryani', 40, 1.5],
    ['kala-khan-nihari', 'Beef nihari (morning surplus)', 'Nihari and haleem', 30, 1],
    ['habibi-i8', 'Chicken tikka and seekh kabab', 'Barbecue and kababs', 35, 1],
    ['tandoori', 'Naan and roghni naan', 'Bread and bakery', 60, 1],
  ];
  let listings = 0;
  const listingBySlug = {};
  for (const [slug, description, catName, qty, hoursAgo] of listingSpecs) {
    const org = orgs[slug];
    const cat = categoryByName[catName];
    const preparedAt = new Date(now - hoursAgo * HOUR);
    const safeUntil = new Date(preparedAt.getTime() + cat.defaultSafeHours * HOUR);
    const collectionDeadline = new Date(safeUntil.getTime() - 30 * MIN);
    const l = await client.surplusListing.create({
      data: { sourceType: 'RESTAURANT', organisationId: org.id, createdById: org.managerId, categoryId: cat.id, description, confirmedQuantity: qty, preparedAt, safeUntil, collectionDeadline, address: org.address, area: org.area, latitude: org.latitude, longitude: org.longitude, handlingNotes: 'Packed in foil trays', dietaryInfo: 'Halal', safetyConfirmed: true },
    });
    await client.statusHistory.create({ data: { entity: 'LISTING', entityId: l.id, toStatus: 'OPEN', reason: 'Listing created', actorUserId: org.managerId } });
    listingBySlug[slug] = l;
    listings++;
  }

  // Leftovers from events that finished today: two in DHA, two weddings in E-11 (event listings)
  const eventListingSpecs = [
    ['zarrar-banquet', 'Walima leftovers: chicken qorma and naan', 'Qorma and salan', 40, 3],
    ['capital-banquet', 'Corporate dinner leftovers: mutton qorma and rice', 'Qorma and salan', 35, 2],
    ['margalla-grande', 'Walima leftovers: chicken biryani', 'Biryani and pulao', 110, 2],
    ['monal-marquee', 'Baraat leftovers: mutton pulao', 'Biryani and pulao', 80, 1.5],
  ];
  for (const [slug, description, catName, qty, hoursAgo] of eventListingSpecs) {
    const org = orgs[slug];
    const cat = categoryByName[catName];
    const preparedAt = new Date(now - hoursAgo * HOUR);
    const safeUntil = new Date(preparedAt.getTime() + cat.defaultSafeHours * HOUR);
    const l = await client.surplusListing.create({
      data: { sourceType: 'EVENT', organisationId: org.id, eventId: events[slug].id, createdById: org.managerId, categoryId: cat.id, description, confirmedQuantity: qty, preparedAt, safeUntil, collectionDeadline: new Date(safeUntil.getTime() - 30 * MIN), address: org.address, area: org.area, latitude: org.latitude, longitude: org.longitude, handlingNotes: 'Packed in degs and foil trays', dietaryInfo: 'Halal', safetyConfirmed: true },
    });
    await client.statusHistory.create({ data: { entity: 'LISTING', entityId: l.id, toStatus: 'OPEN', reason: 'Event leftovers listed', actorUserId: org.managerId } });
    listingBySlug['event:' + slug] = l;
    listings++;
  }

  const requestSpecs = [
    ['rizq', 'Rice and biryani', 80, 6, 'Evening distribution at F-8 community point'],
    ['robin-hood-army', 'Cooked meals', 60, 5, 'Weekly drive, F-6 and G-6 katchi abadis'],
    ['edhi-foundation', 'Cooked meals', 120, 8, 'Edhi home dinner'],
    ['saylani', 'Rice and biryani', 150, 7, 'Dastarkhwan, I-8'],
    ['sos-village', 'Bread and bakery', 60, 12, "Children's breakfast tomorrow"],
    ['bait-ul-mal', 'Sweets and desserts', 40, 10, 'Sweet Home evening tea'],
    ['akhuwat', 'Rice and biryani', 30, 4, 'Volunteer iftar-style evening meal'],
    ['bahria-community-kitchen', 'Cooked meals', 70, 6, 'Evening meal, Bahria Town Phase 7'],
    ['dha-welfare-dastarkhwan', 'Cooked meals', 50, 6, 'Dastarkhwan, DHA Phase 2'],
    ['margalla-old-age-home', 'Bread and bakery', 40, 12, 'Breakfast for residents'],
    ['thali', 'Lentils and vegetable dishes', 60, 6, 'Daal and sabzi for the evening meal'],
    ['chhipa', 'Barbecue and kababs', 50, 6, 'Evening meal, I-9 shelter'],
    // Chhipa also asks for rice and naan: with the kababs above, one full-meal trip
    ['chhipa', 'Rice and biryani', 40, 6, 'Evening meal rice, I-9 shelter', 'chhipa:rice'],
    ['chhipa', 'Bread and bakery', 40, 6, 'Naan for the evening meal, I-9 shelter', 'chhipa:naan'],
  ];
  let requests = 0;
  const requestBySlug = {};
  for (const [slug, catName, qty, hours, notes, key = slug] of requestSpecs) {
    const ngo = orgs[slug];
    const r = await client.nGORequest.create({ data: { ngoId: ngo.id, createdById: ngo.managerId, categoryId: categoryByName[catName].id, requestedQuantity: qty, requiredBy: new Date(now + hours * HOUR), notes } });
    await client.statusHistory.create({ data: { entity: 'REQUEST', entityId: r.id, toStatus: 'OPEN', reason: 'Request created', actorUserId: ngo.managerId } });
    requestBySlug[key] = r;
    requests++;
  }

  // READY-TO-CLAIM POOLED TRIPS: each NGO request is filled by 2 or 3 donors, every offer
  // already accepted, so a volunteer sees one trip per request (GET /api/tasks/trips).
  // Categories match, every listing keeps some food left, and the pickups in one trip are
  // different dishes from different kitchens (variety for the NGO). Marquees pool too. [request slug, [[listing, servings], ...]]
  const pools = [
    ['rizq', [['savour-foods', 30], ['kabul-restaurant', 25], ['student-biryani', 25]]], // pulao, Kabuli pulao, biryani
    ['edhi-foundation', [['usmania', 30], ['bundu-khan', 30], ['des-pardes', 25]]], // karahi, tikka, daal chawal and qorma
    ['sos-village', [['tehzeeb-bakers', 40], ['rahat-bakers', 20]]], // patties, bread and rusks
    ['akhuwat', [['karachi-naseeb-biryani', 15], ['savour-foods-pindi', 15]]], // biryani (Islamabad), pulao kabab (Rawalpindi)
    ['dha-welfare-dastarkhwan', [['event:zarrar-banquet', 30], ['event:capital-banquet', 20]]], // marquee pool, DHA
    ['saylani', [['event:margalla-grande', 90], ['event:monal-marquee', 60]]], // marquee pool, two E-11 weddings tonight
    // FULL-MEAL TRIP: three Chhipa requests (rice, kababs, naan) filled by three kitchens; the
    // trip list groups by NGO, so one volunteer collects the whole meal in one run
    ['chhipa:rice', [['karachi-naseeb-biryani', 20]], 'full meal'], // G-9
    ['chhipa', [['habibi-i8', 25]], 'full meal'], // I-8
    ['chhipa:naan', [['tandoori', 40]], 'full meal'], // Blue Area
  ];
  let pooledTripTasks = 0;
  for (const [requestKey, parts, kind] of pools) {
    const request = requestBySlug[requestKey];
    const ngoSlug = requestKey.split(':')[0];
    const ngo = orgs[ngoSlug];
    for (const [listingKey, qty] of parts) {
      const listing = listingBySlug[listingKey];
      if (!listing || !request) throw new Error('Seed pool data is wrong: ' + ngoSlug + ' / ' + listingKey);
      // Accepted 20 minutes ago (each NGO's own riders see the trip at once)
      const proposedAt = new Date(now - 30 * MIN);
      const acceptedAt = new Date(now - 20 * MIN);
      const others = parts.length - 1;
      const allocation = await client.allocation.create({
        data: {
          listingId: listing.id, requestId: request.id, quantity: qty, status: 'ACCEPTED', proposedAt,
          responseDeadline: new Date(proposedAt.getTime() + 30 * MIN), pickupDeadline: new Date(Math.min(now + 100 * MIN, listing.collectionDeadline.getTime())),
          score: 75 + parts.length * 3, explanation: kind === 'full meal' ? 'Part of a full meal for ' + ngo.name + ': rice, kababs and naan from three nearby kitchens, collected in one trip' : 'Pooled with ' + others + ' other nearby donor' + (others > 1 ? 's' : '') + ' to fill one larger request',
        },
      });
      // New-style task: no codes until the rider presses "I have arrived"
      const task = await client.rescueTask.create({
        data: { allocationId: allocation.id, collectorType: 'VOLUNTEER', status: 'OPEN', otpNonce: newNonce(), createdAt: acceptedAt, otpExpiresAt: listing.safeUntil },
      });
      await client.statusHistory.createMany({
        data: [
          { entity: 'ALLOCATION', entityId: allocation.id, toStatus: 'PROPOSED', reason: allocation.explanation, time: proposedAt },
          { entity: 'ALLOCATION', entityId: allocation.id, fromStatus: 'PROPOSED', toStatus: 'ACCEPTED', reason: 'Accepted', actorUserId: ngo.managerId, time: acceptedAt },
          { entity: 'TASK', entityId: task.id, toStatus: 'OPEN', reason: 'Waiting for a Food Rider', actorUserId: ngo.managerId, time: acceptedAt },
        ],
      });
      pooledTripTasks++;
    }
  }
  // Trips are grouped by NGO, so count NGOs, not pool entries
  return { listings, requests, pooledTrips: new Set(pools.map(([key]) => key.split(':')[0])).size, pooledTripTasks };
}

// ---------------------------------------------------------------- entry point

export async function seed(client = prisma, { activity = false, log = () => {} } = {}) {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  log('Seeding categories, config, organisations and accounts...');
  const base = await seedBase(client, passwordHash);
  const summary = {
    categories: CATEGORIES.length,
    restaurants: RESTAURANTS.length,
    marqueesCaterers: MARQUEES_CATERERS.length,
    ngos: NGOS.length,
    riders: RIDERS.length,
  };
  if (!activity) return summary;

  if ((await client.surplusListing.count()) > 0) {
    log('Listings already exist, so demo activity was skipped (use npm run demo:reset -- --yes for a fresh demo).');
    return summary;
  }
  const categoryByName = Object.fromEntries((await client.foodCategory.findMany()).map((c) => [c.name, c]));
  log('Seeding 4 weeks of restaurant food records...');
  summary.dailyFoodRecords = await seedFoodRecords(client, base.orgs, categoryByName);
  log('Seeding events...');
  const events = await seedEvents(client, base.orgs);
  summary.events = Object.keys(events).length;
  log('Seeding two weeks of past rescues (this takes a minute on a remote database)...');
  summary.pastRescues = await seedPastRescues(client, { ...base, events }, categoryByName);
  summary.ratings = await seedRatings(client);
  log('Seeding current open listings and requests...');
  Object.assign(summary, await seedCurrent(client, { ...base, events }, categoryByName));
  return summary;
}

// Run directly: `npm run seed`
if (process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('prisma/seed.js')) {
  seed(prisma, { activity: !process.argv.includes('--base-only'), log: (m) => console.log(m) })
    .then((r) => console.log('Seed complete:', r, `\nEvery account's password: ${PASSWORD}`))
    .catch((e) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => prisma.$disconnect());
}
