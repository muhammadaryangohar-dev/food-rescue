// Track A, Prevention routes (M2, Member 2), mounted at /api/food.
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, requireVerified } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './food.service.js';
import { EXTRA_BATCH_REASONS } from '../../lib/reasons.js';

import { calendarDate, rangeCheck } from '../../lib/validators.js';

const dateStr = calendarDate;
const id = z.coerce.number().int().positive();
const servings = z.number().int().min(0).max(100000);

// Dish names: words, single spaces (so "Chicken  Karahi" and "chicken karahi" are one dish)
const itemSchema = z.object({
  name: z.string().trim().min(2, 'Give the dish a name').max(80).transform((t) => t.replace(/\s+/g, ' ')).refine((t) => (t.match(/\p{L}/gu) ?? []).length >= 2, 'The dish name must contain letters'),
  categoryId: z.number().int().positive(),
});
const planSchema = z.object({ foodItemId: z.number().int().positive(), date: dateStr, planned: servings });
const actualsSchema = z
  .object({
    foodItemId: z.number().int().positive(),
    date: dateStr,
    prepared: servings.optional(),
    sold: servings.optional(),
    wasted: servings.optional(),
    wasteReason: z.string().trim().max(200).optional(),
    soldOut: z.boolean().optional(),
    // Customers turned away after selling out (null clears it)
    missedDemand: servings.nullable().optional(),
  })
  .strict();
const extraSchema = z
  .object({
    foodItemId: z.number().int().positive(),
    date: dateStr,
    servings: z.number().int().min(1, 'At least 1 serving').max(100000),
    reasonCode: z.enum(Object.keys(EXTRA_BATCH_REASONS), { errorMap: () => ({ message: 'Choose why you cooked more' }) }),
    note: z.string().trim().max(300).optional(),
  })
  .strict();
const bookingSchema = z
  .object({
    date: dateStr,
    guests: z.number().int().min(1, 'At least 1 guest').max(5000, 'At most 5000 guests'),
    label: z.string().trim().min(2, 'Name the booking, e.g. Office lunch').max(80).refine((t) => /\p{L}/u.test(t), 'Name the booking in words, e.g. Office lunch'),
    items: z.array(z.object({ foodItemId: z.number().int().positive(), servings: z.number().int().min(1).max(100000) }).strict()).max(50).optional(),
  })
  .strict();
const orgQuery = { organisationId: id.optional() };

const router = Router();
router.use(authenticate, requireRole('DONOR', 'ADMIN'), requireVerified);

// Menu items (restaurants and marquees / caterers; marquees use them in event food plans)
router.get('/items', validate({ query: z.object(orgQuery) }), async (req, res) => {
  res.json({ items: await service.listItems(req.user, req.q) });
});
router.post('/items', requireRole('DONOR'), validate({ body: itemSchema }), async (req, res) => {
  res.status(201).json({ item: await service.createItem(req.user, req.body) });
});

// Forecast for each menu item on a day (default today), with that day's record and warning
router.get('/forecast', validate({ query: z.object({ date: dateStr.optional(), ...orgQuery }) }), async (req, res) => {
  res.json(await service.getForecast(req.user, req.q));
});

// Daily records: plan first (locks plan + forecast shown), then actual figures
router.post('/records/plan', requireRole('DONOR'), validate({ body: planSchema }), async (req, res) => {
  res.status(201).json(await service.savePlan(req.user, req.body));
});
router.patch('/records/actuals', requireRole('DONOR'), validate({ body: actualsSchema }), async (req, res) => {
  res.json({ record: await service.saveActuals(req.user, req.body) });
});
// More customers on the day: cook an extra batch (the plan stays locked), with a reason
router.post('/records/extra', requireRole('DONOR'), validate({ body: extraSchema }), async (req, res) => {
  res.status(201).json(await service.addExtraBatch(req.user, req.body));
});
router.get(
  '/records',
  validate({ query: z.object({ from: dateStr.optional(), to: dateStr.optional(), foodItemId: id.optional(), ...orgQuery }).superRefine(rangeCheck(90)) }),
  async (req, res) => {
    res.json({ records: await service.listRecords(req.user, req.q) });
  },
);

// Totals: prepared, sold, wasted, waste ratio, prevented (per item and per week)
router.get('/summary', validate({ query: z.object({ days: z.coerce.number().int().min(1).max(90).default(28), ...orgQuery }) }), async (req, res) => {
  res.json(await service.summary(req.user, req.q));
});

// Exception days (Father's Day, Eid, good weather...): recorded days with unusual demand
router.get(
  '/exceptions',
  validate({ query: z.object({ from: dateStr.optional(), to: dateStr.optional(), ...orgQuery }).superRefine(rangeCheck(366)) }),
  async (req, res) => {
    res.json(await service.listExceptions(req.user, req.q));
  },
);
router.post(
  '/exceptions',
  validate({
    body: z
      .object({
        date: dateStr,
        kind: z.enum(['SPECIAL_DAY', 'GOOD_WEATHER', 'BAD_WEATHER', 'LOCAL_EVENT', 'RAMADAN', 'OTHER']),
        label: z.string().trim().min(2, 'Name the day, e.g. Father\'s Day').max(80).refine((t) => /\p{L}/u.test(t), 'Name the day in words, e.g. Cricket final'),
        upliftPercent: z.number().min(-90).max(500).optional(),
        allRestaurants: z.boolean().optional(),
      })
      .strict(),
  }),
  async (req, res) => {
    res.status(201).json({ exception: await service.addException(req.user, req.body) });
  },
);
router.delete('/exceptions/:id', validate({ params: z.object({ id }) }), async (req, res) => {
  res.json(await service.removeException(req.user, req.params.id));
});

// Bookings: known groups for a day, added on top of the walk-in forecast
router.get('/bookings', validate({ query: z.object({ from: dateStr.optional(), to: dateStr.optional(), ...orgQuery }).superRefine(rangeCheck(366)) }), async (req, res) => {
  res.json(await service.listBookings(req.user, req.q));
});
router.post('/bookings', requireRole('DONOR'), validate({ body: bookingSchema }), async (req, res) => {
  res.status(201).json(await service.addBooking(req.user, req.body));
});
router.delete('/bookings/:id', requireRole('DONOR'), validate({ params: z.object({ id }) }), async (req, res) => {
  res.json(await service.removeBooking(req.user, req.params.id));
});

export default router;
