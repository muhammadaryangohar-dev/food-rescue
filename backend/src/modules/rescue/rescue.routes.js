import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { otpLimiter } from '../../middleware/rateLimit.js';
import * as service from './rescue.service.js';
import * as trips from './trip.service.js';
import * as ratings from '../riders/rating.service.js';

const router = Router();
router.use(authenticate);

const idParams = z.object({ id: z.coerce.number().int().positive() });
const handoverSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'The code has 6 digits'),
  quantity: z.number().int().min(1, 'Quantity must be at least 1'),
});

// ?all=true also shows pickups outside the rider's work radius
router.get('/available', requireRole('VOLUNTEER'), validate({ query: z.object({ all: z.enum(['true', 'false']).optional() }) }), async (req, res) => {
  res.json({ tasks: await service.listAvailableTasks(req.user, { all: req.q.all === 'true' }) });
});

router.get('/mine', validate({ query: z.object({ status: z.string().regex(/^[A-Z_,]+$/).optional() }) }), async (req, res) => {
  res.json({ tasks: await service.listMyTasks(req.user, req.q) });
});

// ---- pooled trips (one volunteer collects several donors' food for one NGO; can be a full meal of several categories)
router.get('/trips', requireRole('VOLUNTEER'), validate({ query: z.object({ all: z.enum(['true', 'false']).optional() }) }), async (req, res) => {
  res.json({ trips: await trips.listAvailableTrips(req.user, { all: req.q.all === 'true' }) });
});

router.get('/trips/mine', requireRole('VOLUNTEER'), async (req, res) => {
  res.json({ trips: await trips.listMyTrips(req.user) });
});

router.post(
  '/trips/:ngoId/claim',
  requireRole('VOLUNTEER'),
  validate({
    params: z.object({ ngoId: z.coerce.number().int().positive() }),
    body: z.object({ taskIds: z.array(z.number().int().positive()).min(1).max(10).refine((a) => new Set(a).size === a.length, 'Task ids must be different') }),
  }),
  async (req, res) => {
    res.json({ trip: await trips.claimTrip(req.user, req.params.ngoId, req.body.taskIds) });
  },
);

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ task: await service.getTask(req.user, req.params.id) });
});

router.post('/:id/claim', requireRole('VOLUNTEER'), validate({ params: idParams }), async (req, res) => {
  res.json({ task: await service.claimTask(req.user, req.params.id) });
});

router.post('/:id/unclaim', requireRole('VOLUNTEER'), validate({ params: idParams }), async (req, res) => {
  res.json({ task: await service.unclaimTask(req.user, req.params.id) });
});

router.post('/:id/pickup', otpLimiter, requireRole('VOLUNTEER', 'NGO'), validate({ params: idParams, body: handoverSchema }), async (req, res) => {
  res.json(await service.confirmPickup(req.user, req.params.id, req.body));
});

router.post('/:id/deliver', otpLimiter, requireRole('VOLUNTEER', 'NGO'), validate({ params: idParams, body: handoverSchema }), async (req, res) => {
  res.json(await service.confirmDelivery(req.user, req.params.id, req.body));
});

router.post(
  '/:id/reject-quality',
  requireRole('NGO', 'ADMIN'),
  validate({ params: idParams, body: z.object({ reason: z.string().trim().min(3, 'Describe the problem').max(300) }) }),
  async (req, res) => {
    res.json({ task: await service.rejectForQuality(req.user, req.params.id, req.body) });
  },
);

// ---- ratings after a delivery (donor and NGO rate the rider; the rider rates both)
router.get('/:id/rating', validate({ params: idParams }), async (req, res) => {
  res.json({ rating: await ratings.ratingStatus(req.user, req.params.id) });
});

router.post(
  '/:id/rating',
  requireRole('DONOR', 'NGO', 'VOLUNTEER'),
  validate({
    params: idParams,
    body: z
      .object({
        stars: z.number().int().min(1, 'Give 1 to 5 stars').max(5, 'Give 1 to 5 stars'),
        comment: z.string().trim().max(300).optional(),
        target: z.enum(['DONOR', 'NGO']).optional(),
      })
      .strict(),
  }),
  async (req, res) => {
    res.status(201).json({ rating: await ratings.rate(req.user, req.params.id, req.body) });
  },
);

export default router;
