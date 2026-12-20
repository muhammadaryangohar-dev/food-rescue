// Prevention track: what happens when the number of customers changes (2026-12-20).
// Growth, sold-out days, surprise rush days, plans too low, extra batches on the day,
// bookings, new dishes, Ramadan and the cap on special-day increases.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { resetDb, prisma } from './helpers.js';
import { seed } from '../prisma/seed.js';
import { createApp } from '../src/app.js';
import { pkToday } from '../src/lib/time.js';
import { predictDemand, exceptionIndex, shortageWarning, builtInSpecialDays } from '../src/modules/food-prevention/demand.js';
import { surplusWarning } from '../src/modules/food-prevention/forecast.js';
import { planWarnings, bookedServings } from '../src/modules/food-prevention/food.service.js';

const D = 24 * 3_600_000;
const MONDAY = new Date('2026-12-21T00:00:00Z');
const history = (fn, days = 56) => Array.from({ length: days }, (_, i) => {
  const date = new Date(MONDAY - (days - i) * D);
  return { date, soldOut: false, ...fn(i, date) };
});
const none = exceptionIndex([], [2026]);
const predict = (h, opts, ex = none) => predictDemand(MONDAY, h, ex, 'Rice and biryani', opts);

describe('forecast when customers change (pure)', () => {
  it('steady sales stay as they are', () => {
    const f = predict(history(() => ({ sold: 100 })));
    expect(f.forecast).toBe(100);
    expect(f.factors.trendFactor).toBe(1);
    expect(f.unusualDays).toEqual([]);
  });

  it('a growing business: the trend catches up (real demand ~214, old forecast 178)', () => {
    const f = predict(history((i) => ({ sold: Math.round(100 * 1.1 ** (i / 7)) })));
    expect(f.factors.trendFactor).toBeGreaterThan(1.15);
    expect(f.forecast).toBeGreaterThanOrEqual(205);
    expect(f.forecast).toBeLessThanOrEqual(225);
  });

  it('the trend is limited to 0.7..1.5', () => {
    const f = predict(history((i) => ({ sold: Math.round(100 * 1.5 ** (i / 7)) })));
    expect(f.factors.trendFactor).toBe(1.5);
  });

  it('sold-out days: turned-away customers count as demand; without a count an estimate is added', () => {
    expect(predict(history(() => ({ sold: 100, soldOut: true, missedDemand: 40 }))).forecast).toBe(140);
    const f = predict(history(() => ({ sold: 100, soldOut: true })));
    expect(f.forecast).toBe(115);
    expect(f.stockouts).toMatchObject({ count: 4, of: 4, recordedMissed: false });
    expect(f.note).toMatch(/Sold out on 4 of the last 4 Mondays/);
  });

  it('a waste warning is softened when the dish keeps selling out without a turned-away count', () => {
    const f = predict(history(() => ({ sold: 100, soldOut: true })));
    expect(surplusWarning(140, f.forecast).level).toBe('HIGH');
    expect(planWarnings(140, f).warning.level).toBe('LOW');
  });

  it('one surprise rush day is left out and listed, not copied into next week', () => {
    const f = predict(history((i, date) => ({ sold: date.getTime() === MONDAY - 7 * D ? 200 : 100 })));
    expect(f.forecast).toBe(100);
    expect(f.unusualDays).toEqual([{ date: '2026-12-14', sold: 200, typical: 100 }]);
  });

  it('warns when the plan is well below the forecast (running out)', () => {
    expect(shortageWarning(60, 100)).toMatchObject({ level: 'HIGH', shortBy: 40 });
    expect(shortageWarning(85, 100)).toMatchObject({ level: 'LOW' });
    expect(shortageWarning(95, 100)).toBeNull(); // a little below is fine (less waste)
    expect(shortageWarning(120, 100)).toBeNull();
  });

  it('bookings are added on top, and a past booking does not count as walk-in demand', () => {
    expect(predict(history(() => ({ sold: 100 })), { booked: 40 })).toMatchObject({ forecast: 140, walkIn: 100, booked: 40 });
    const f = predict(history((i, date) => (date.getTime() === MONDAY - 7 * D ? { sold: 140, booked: 40 } : { sold: 100 })));
    expect(f.forecast).toBe(100);
  });

  it('several special days together are capped at +100%', () => {
    const ex = exceptionIndex([
      { date: MONDAY, kind: 'SPECIAL_DAY', label: 'A', upliftPercent: 80 },
      { date: MONDAY, kind: 'LOCAL_EVENT', label: 'B', upliftPercent: 80 },
    ], [2026]);
    const f = predict(history(() => ({ sold: 100 })), {}, ex);
    expect(f.forecast).toBe(200);
    expect(f.factors.upliftLimited).toBe(true);
  });

  it('Ramadan is built in, and its effect is learned from the days so far', () => {
    expect(builtInSpecialDays(2026).filter((d) => d.kind === 'RAMADAN')).toHaveLength(29);
    const day = new Date('2026-03-02T00:00:00Z');
    const ex = exceptionIndex([], [2026]);
    const h = Array.from({ length: 90 }, (_, i) => {
      const date = new Date(day - (90 - i) * D);
      const ramadan = (ex.get(date.toISOString().slice(0, 10)) ?? []).some((e) => e.kind === 'RAMADAN');
      return { date, sold: ramadan ? 70 : 100, soldOut: false };
    });
    const f = predictDemand(day, h, ex, 'Rice and biryani');
    expect(f.forecast).toBe(70);
    expect(f.factors.exceptions[0]).toMatchObject({ kind: 'RAMADAN', upliftPercent: -30 });
  });

  it('booked servings: listed dishes exactly, otherwise guests spread by usual sales', () => {
    const shares = new Map([[1, 0.75], [2, 0.25]]);
    expect(bookedServings({ guests: 40, items: [] }, 1, shares)).toBe(30);
    expect(bookedServings({ guests: 40, items: [{ foodItemId: 2, servings: 25 }] }, 2, shares)).toBe(25);
    expect(bookedServings({ guests: 40, items: [{ foodItemId: 2, servings: 25 }] }, 1, shares)).toBe(0);
  });
});

// ---------------------------------------------------------------- API

const app = createApp();
const login = async (email) => (await request(app).post('/api/auth/login').send({ email, password: 'Password123' })).body.token;
const auth = (t) => ({ Authorization: `Bearer ${t}` });
const day = (offset = 0) => new Date(pkToday().getTime() + offset * D).toISOString().slice(0, 10);

let restaurant;
let forecastToday;
const used = new Set(); // dishes already planned today by an earlier test
beforeAll(async () => {
  await resetDb();
  await seed(prisma, { activity: true });
  restaurant = await login('restaurant@foodrescue.test');
  forecastToday = (await request(app).get('/api/food/forecast').set(auth(restaurant))).body;
});
afterAll(() => prisma.$disconnect());

describe('more customers on the day (/api/food)', () => {
  it('the forecast lists walk-in, booked, estimate flag, unusual days and stock-outs', () => {
    const item = forecastToday.items.find((i) => i.forecast !== null);
    expect(item).toMatchObject({ booked: 0, estimated: false });
    expect(item.walkIn).toBe(item.forecast);
    expect(Array.isArray(item.unusualDays)).toBe(true);
    expect(Array.isArray(forecastToday.bookings)).toBe(true);
  });

  it('a plan below the forecast gets a shortage warning; an extra batch is recorded with a reason, the plan stays', async () => {
    const item = forecastToday.items.find((i) => !i.record && i.forecast >= 20);
    used.add(item.foodItem.id);
    const plan = await request(app).post('/api/food/records/plan').set(auth(restaurant)).send({ foodItemId: item.foodItem.id, date: day(0), planned: Math.round(item.forecast / 2) });
    expect(plan.status).toBe(201);
    expect(plan.body.shortageWarning.level).toBe('HIGH');
    expect(plan.body.record.shortageWarning.level).toBe('HIGH');

    const noReason = await request(app).post('/api/food/records/extra').set(auth(restaurant)).send({ foodItemId: item.foodItem.id, date: day(0), servings: 20, reasonCode: 'OTHER' });
    expect(noReason.status).toBe(400); // OTHER needs a note
    const extra = await request(app).post('/api/food/records/extra').set(auth(restaurant)).send({ foodItemId: item.foodItem.id, date: day(0), servings: 20, reasonCode: 'RUSH' });
    expect(extra.status).toBe(201);
    expect(extra.body.record).toMatchObject({ planned: Math.round(item.forecast / 2), extraServings: 20, plannedWithExtra: Math.round(item.forecast / 2) + 20 });
    expect(extra.body.reason).toMatch(/walk-in customers/);
    const tomorrow = await request(app).post('/api/food/records/extra').set(auth(restaurant)).send({ foodItemId: item.foodItem.id, date: day(1), servings: 5, reasonCode: 'RUSH' });
    expect(tomorrow.status).toBe(400);
  });

  it('"customers turned away" only with a sold-out day', async () => {
    const other = forecastToday.items.find((i) => !i.record && i.forecast !== null && !used.has(i.foodItem.id));
    used.add(other.foodItem.id);
    await request(app).post('/api/food/records/plan').set(auth(restaurant)).send({ foodItemId: other.foodItem.id, date: day(0), planned: 30 });
    const bad = await request(app).patch('/api/food/records/actuals').set(auth(restaurant)).send({ foodItemId: other.foodItem.id, date: day(0), prepared: 30, sold: 20, missedDemand: 10 });
    expect(bad.status).toBe(400);
    const ok = await request(app).patch('/api/food/records/actuals').set(auth(restaurant)).send({ foodItemId: other.foodItem.id, date: day(0), prepared: 30, sold: 30, wasted: 0, soldOut: true, missedDemand: 12 });
    expect(ok.status).toBe(200);
    expect(ok.body.record.missedDemand).toBe(12);
  });

  it('a booking raises the forecast of that day; past bookings cannot be added', async () => {
    const before = (await request(app).get(`/api/food/forecast?date=${day(2)}`).set(auth(restaurant))).body;
    const first = before.items.find((i) => i.forecast !== null);
    const add = await request(app).post('/api/food/bookings').set(auth(restaurant)).send({ date: day(2), guests: 40, label: 'Office lunch', items: [{ foodItemId: first.foodItem.id, servings: 35 }] });
    expect(add.status).toBe(201);
    const after = (await request(app).get(`/api/food/forecast?date=${day(2)}`).set(auth(restaurant))).body;
    const same = after.items.find((i) => i.foodItem.id === first.foodItem.id);
    expect(same.booked).toBe(35);
    expect(same.forecast).toBe(first.forecast + 35);
    expect(after.bookings).toHaveLength(1);

    expect((await request(app).post('/api/food/bookings').set(auth(restaurant)).send({ date: day(-1), guests: 10, label: 'Late entry' })).status).toBe(400);
    const list = await request(app).get('/api/food/bookings').set(auth(restaurant));
    expect(list.body.bookings.some((b) => b.label === 'Office lunch')).toBe(true);
    expect((await request(app).delete(`/api/food/bookings/${add.body.booking.id}`).set(auth(restaurant))).status).toBe(200);
  });

  it('a new dish gets an estimate from similar dishes, and its plan earns no prevention credit', async () => {
    const peer = forecastToday.items.find((i) => i.forecast !== null);
    const category = await prisma.foodItem.findUnique({ where: { id: peer.foodItem.id }, select: { categoryId: true } });
    const created = await request(app).post('/api/food/items').set(auth(restaurant)).send({ name: 'Brand new special', categoryId: category.categoryId });
    expect(created.status).toBe(201);
    const f = (await request(app).get(`/api/food/forecast?date=${day(1)}`).set(auth(restaurant))).body.items.find((i) => i.foodItem.id === created.body.item.id);
    expect(f.estimated).toBe(true);
    expect(f.factors.method).toBe('NEW_ITEM');
    expect(f.forecast).toBeGreaterThan(0);

    const plan = await request(app).post('/api/food/records/plan').set(auth(restaurant)).send({ foodItemId: created.body.item.id, date: day(0), planned: f.forecast + 40 });
    expect(plan.body.record.forecastEstimated).toBe(true);
    const actual = await request(app).patch('/api/food/records/actuals').set(auth(restaurant)).send({ foodItemId: created.body.item.id, date: day(0), prepared: 5, sold: 5 });
    expect(actual.body.record.prevented).toBe(0);
  });

  it('Ramadan can be recorded as an exception kind, and the reasons list has the extra-batch reasons', async () => {
    const ex = await request(app).post('/api/food/exceptions').set(auth(restaurant)).send({ date: day(3), kind: 'RAMADAN', label: 'Ramadan (local start)' });
    expect(ex.status).toBe(201);
    const reasons = await request(app).get('/api/public/reasons');
    expect(reasons.body.reasons?.extraBatch ?? reasons.body.extraBatch).toBeTruthy();
  });
});
