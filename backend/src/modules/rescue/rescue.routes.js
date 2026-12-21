import { Router } from 'express';
import { z } from 'zod';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { otpLimiter } from '../../middleware/rateLimit.js';
import * as service from './rescue.service.js';
import * as trips from './trip.service.js';
import * as ratings from '../riders/rating.service.js';
import { statusList } from '../../lib/validators.js';

const router = Router();
router.use(authenticate);

const idParams = z.object({ id: z.coerce.number().int().positive() });
const reasonFields = {
  // From GET /api/public/reasons (handoverShortfall); OTHER needs a note
  reasonCode: z.string().trim().regex(/^[A-Z_]+$/, 'Unknown reason code').optional(),
  note: z.string().trim().min(3, 'Write a short note').max(300).optional(),
};
// The code is needed from whoever confirms first; the other side only adds its count
const handoverSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'The code has 6 digits').optional(),
  quantity: z.number().int().min(0, 'Quantity cannot be negative'),
  ...reasonFields,
});
const countSchema = z.object({ quantity: z.number().int().min(0, 'Quantity cannot be negative'), ...reasonFields }).strict();

// ?all=true also shows pickups outside the rider's work radius
router.get('/available', requireRole('VOLUNTEER'), validate({ query: z.object({ all: z.enum(['true', 'false']).optional() }) }), async (req, res) => {
  res.json({ tasks: await service.listAvailableTasks(req.user, { all: req.q.all === 'true' }) });
});

router.get('/mine', validate({ query: z.object({ status: statusList(['OPEN', 'CLAIMED', 'PICKED_UP', 'DELIVERED', 'LOCKED', 'CANCELLED']).optional() }) }), async (req, res) => {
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

// A pooled trip at the NGO: one delivery code for all its stops, with each stop's count
// (testing issue 7). Declared before the /:id routes.
router.post(
  '/trips/deliver',
  otpLimiter,
  requireRole('VOLUNTEER'),
  validate({
    body: z.object({
      code: z.string().trim().regex(/^\d{6}$/, 'The code has 6 digits'),
      items: z.array(z.object({ taskId: z.number().int().positive(), quantity: z.number().int().min(0, 'Quantity cannot be negative'), ...reasonFields }))
        .min(1).max(10).refine((a) => new Set(a.map((i) => i.taskId)).size === a.length, 'Each stop only once'),
    }),
  }),
  async (req, res) => {
    res.json(await service.deliverTrip(req.user, req.body));
  },
);

// Road path for the task's map (pickup to NGO, rider to the next stop with minutes)
router.get('/:id/route', validate({ params: idParams }), async (req, res) => {
  res.json({ route: await service.taskRoute(req.user, req.params.id) });
});

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  res.json({ task: await service.getTask(req.user, req.params.id) });
});

router.post('/:id/claim', requireRole('VOLUNTEER'), validate({ params: idParams }), async (req, res) => {
  res.json({ task: await service.claimTask(req.user, req.params.id) });
});

// Give a claimed task back, with a reason (GET /api/public/reasons: riderCancellation)
router.post(
  '/:id/unclaim',
  requireRole('VOLUNTEER'),
  validate({ params: idParams, body: z.object({ reasonCode: reasonFields.reasonCode, note: reasonFields.note }).strict() }),
  async (req, res) => {
    const task = await service.unclaimTask(req.user, req.params.id, req.body);
    res.json({ task, cancellation: task.cancellation });
  },
);

// "I have arrived": at the restaurant it makes the pickup code (shown to the collector), at
// the NGO the delivery code (shown to the NGO). Press again for a new code if one ran out.
router.post(
  '/:id/arrived',
  requireRole('VOLUNTEER', 'NGO'),
  validate({ params: idParams, body: z.object({ stop: z.enum(['PICKUP', 'DROPOFF']) }).strict() }),
  async (req, res) => {
    res.json({ task: await service.arrive(req.user, req.params.id, req.body) });
  },
);

// Pickup: the restaurant enters the code the collector shows (with servings handed over),
// or the collector enters it (with servings taken). The other side then adds its count.
// Backup pickup code: the restaurant / marquee makes it when the collector cannot show theirs,
// and reads it out; only the collector may enter it (2026-12-21)
router.post('/:id/backup-code', otpLimiter, requireRole('DONOR'), validate({ params: idParams }), async (req, res) => {
  res.json({ task: await service.makeBackupPickupCode(req.user, req.params.id) });
});
router.post('/:id/pickup', otpLimiter, requireRole('VOLUNTEER', 'NGO', 'DONOR'), validate({ params: idParams, body: handoverSchema }), async (req, res) => {
  res.json(await service.confirmPickup(req.user, req.params.id, req.body));
});
router.post('/:id/pickup/count', requireRole('VOLUNTEER', 'NGO', 'DONOR'), validate({ params: idParams, body: countSchema }), async (req, res) => {
  res.json(await service.confirmPickup(req.user, req.params.id, req.body));
});

// Delivery: the collector enters the code the NGO reads out; the NGO then confirms how many it received
router.post('/:id/deliver', otpLimiter, requireRole('VOLUNTEER', 'NGO'), validate({ params: idParams, body: handoverSchema }), async (req, res) => {
  res.json(await service.confirmDelivery(req.user, req.params.id, req.body));
});
router.post('/:id/delivery/count', requireRole('NGO'), validate({ params: idParams, body: countSchema }), async (req, res) => {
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
