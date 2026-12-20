// Events routes (M3, Member 2), mounted at /api/events. Marquees / caterers (and admins).
import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole, requireVerified } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import * as service from './event.service.js';

// Strings and dates only: z.coerce would turn null or 0 into 1 January 1970
const datetime = z.preprocess((v) => (typeof v === 'string' || v instanceof Date ? v : undefined), z.coerce.date({ invalid_type_error: 'Enter a valid date and time', required_error: 'Enter a valid date and time' }));
// An event is planned for now or later (up to a year); an event that started earlier today can
// still be entered, so its leftovers can be listed straight away
const eventDate = datetime.refine((d) => d >= new Date(Date.now() - 12 * 3_600_000), 'The event date cannot be in the past').refine((d) => d <= new Date(Date.now() + 366 * 86_400_000), 'Events can be planned at most a year ahead');
const words = (label, min, max) => z.string().trim().min(min, `${label} is too short`).max(max).refine((t) => (t.match(/\p{L}/gu) ?? []).length >= 2, `${label} must contain letters`);
const idParams = z.object({ id: z.coerce.number().int().positive() });
const plans = z.array(z.object({ foodItemId: z.number().int().positive(), plannedServings: z.number().int().min(1).max(100000) })).max(50);

const EVENT_TYPE_VALUES = ['MEHNDI', 'BARAAT', 'WALIMA', 'NIKAH', 'ENGAGEMENT', 'BIRTHDAY', 'AQIQA', 'CORPORATE', 'CONFERENCE', 'EDUCATIONAL', 'GOVERNMENT', 'RELIGIOUS', 'CHARITY', 'OTHER'];
const eventFields = {
  name: words('The event name', 3, 120),
  eventType: z.enum(EVENT_TYPE_VALUES, { errorMap: () => ({ message: 'Choose the kind of event' }) }).optional(),
  date: eventDate,
  venue: words('The venue', 3, 200),
  expectedGuests: z.number().int().min(1).max(100000),
  servingsPerGuest: z.number().min(0.1).max(10).default(1),
};
const createSchema = z.object({ ...eventFields, plans: plans.default([]), useSuggestedMenu: z.boolean().optional() }).strict();
// Editing: the date rule is checked in the service, only when the date really changes (an event
// can still be corrected the day after; the form sends its unchanged date too)
const updateSchema = z
  .object({ ...eventFields, date: datetime.refine((d) => d <= new Date(Date.now() + 366 * 86_400_000), 'Events can be planned at most a year ahead'), servingsPerGuest: eventFields.servingsPerGuest.optional(), plans })
  .partial()
  .strict()
  .refine((d) => Object.keys(d).length > 0, 'Nothing to update');

const leftoversSchema = z.object({
  safetyConfirmed: z.boolean().optional(),
  leftovers: z
    .array(
      z.object({
        categoryId: z.number().int().positive(),
        description: words('The description', 3, 500),
        quantity: z.number().int().min(1).max(100000),
        preparedAt: datetime.optional(),
        safeUntil: datetime.optional(),
        collectionDeadline: datetime.optional(),
        handlingNotes: z.string().trim().max(500).optional(),
        dietaryInfo: z.string().trim().max(200).optional(),
      }),
    )
    .max(30),
});

const router = Router();
router.use(authenticate, requireRole('DONOR', 'ADMIN'));

// Event types for the dropdown, each with its suggested traditional menu (servings for ?guests)
router.get('/types', validate({ query: z.object({ guests: z.coerce.number().int().min(1).max(100000).default(100) }) }), (req, res) => {
  res.json({ types: service.eventTypes(req.q.guests) });
});

router.get('/', validate({ query: z.object({ status: z.enum(['PLANNED', 'COMPLETED', 'CONFIRMED']).optional() }) }), async (req, res) => {
  res.json({ events: await service.listEvents(req.user, req.q) });
});
router.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ event: await service.getEvent(req.user, req.params.id) });
});
router.post('/', requireRole('DONOR'), requireVerified, validate({ body: createSchema }), async (req, res) => {
  res.status(201).json({ event: await service.createEvent(req.user, req.body) });
});
router.patch('/:id', requireRole('DONOR'), requireVerified, validate({ params: idParams, body: updateSchema }), async (req, res) => {
  res.json({ event: await service.updateEvent(req.user, req.params.id, req.body) });
});
// Replace the food plan with the suggested menu for the event type and guest count
router.post(
  '/:id/suggested-menu',
  requireRole('DONOR'),
  requireVerified,
  validate({ params: idParams, body: z.object({ eventType: z.enum(EVENT_TYPE_VALUES).optional() }).strict() }),
  async (req, res) => {
    res.json({ event: await service.applySuggestedMenu(req.user, req.params.id, req.body) });
  },
);
// Mark the event as held (no body needed)
router.post('/:id/complete', requireRole('DONOR'), requireVerified, validate({ params: idParams }), async (req, res) => {
  res.json({ event: await service.completeEvent(req.user, req.params.id) });
});
// Confirm actual leftovers: each becomes a surplus listing; [] means "no leftovers"
router.post('/:id/leftovers', requireRole('DONOR'), requireVerified, validate({ params: idParams, body: leftoversSchema }), async (req, res) => {
  res.status(201).json(await service.confirmLeftovers(req.user, req.params.id, req.body));
});

export default router;
