// Food Riders, mounted at /api/riders. Riders apply to NGOs (after the admin check) and
// switch on duty; NGOs approve, suspend or remove their riders and record rider pay.
import { Router } from 'express';
import { z } from 'zod';
import { vehicleRegistration } from '../../lib/validators.js';
import { authenticate, requireRole } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { prisma } from '../../lib/prisma.js';
import { orgCanAct } from '../../lib/access.js';
import * as riders from './rider.service.js';
import { organisationRating } from './rating.service.js';

const router = Router();
router.use(authenticate);

const idParams = z.object({ id: z.coerce.number().int().positive() });
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'REMOVED', 'LEFT', 'EXPIRED'];

// ---- NGOs a rider can apply to (verified). Riders work for NGOs only since 2026-12-13.
router.get(
  '/organisations',
  requireRole('VOLUNTEER', 'ADMIN'),
  validate({ query: z.object({ type: z.enum(['NGO']).optional(), area: z.string().trim().max(100).optional() }) }),
  async (req, res) => {
    const orgs = await prisma.organisation.findMany({
      where: { verificationStatus: 'VERIFIED', type: 'NGO', ...(req.q.area ? { area: { equals: req.q.area, mode: 'insensitive' } } : {}) },
      select: { id: true, name: true, type: true, area: true, verificationStatus: true, licenceExpiresOn: true, blockedAt: true },
      orderBy: { name: 'asc' },
    });
    res.json({ organisations: orgs.filter((o) => orgCanAct(o)).map(({ licenceExpiresOn, verificationStatus, ...o }) => o) });
  },
);

// ---- the rider's own side
router.get('/applications', requireRole('VOLUNTEER'), async (req, res) => {
  res.json({ applications: await riders.myApplications(req.user) });
});

router.post(
  '/applications',
  requireRole('VOLUNTEER'),
  validate({ body: z.object({ organisationId: z.number().int().positive(), note: z.string().trim().max(300).optional() }).strict() }),
  async (req, res) => {
    res.status(201).json({ application: await riders.apply(req.user, req.body) });
  },
);

router.post('/applications/:id/leave', requireRole('VOLUNTEER'), validate({ params: idParams }), async (req, res) => {
  res.json({ application: await riders.leave(req.user, req.params.id) });
});

router.patch('/me/duty', requireRole('VOLUNTEER'), validate({ body: z.object({ onDuty: z.boolean() }).strict() }), async (req, res) => {
  res.json(await riders.setDuty(req.user, req.body.onDuty));
});

router.get('/me/record', requireRole('VOLUNTEER'), async (req, res) => {
  res.json({ record: await riders.riderRecord(req.user, req.user.volunteerProfile.id) });
});

// Where the rider stands: admin check, NGOs (pending / approved / rejected), missing documents, warnings
router.get('/me/status', requireRole('VOLUNTEER'), async (req, res) => {
  res.json({ status: await riders.riderStatus(req.user) });
});

// Live location from the phone (browser geolocation), shown only during the rider's active task
router.patch(
  '/me/location',
  requireRole('VOLUNTEER'),
  validate({ body: z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }).strict() }),
  async (req, res) => {
    res.json({ location: await riders.updateLocation(req.user, req.body) });
  },
);

// Completed rides and what the NGOs owe (fare table by distance)
// The rider answers a payment the NGO marked: "I got paid" or "Not paid" (with a reason)
router.post(
  '/me/earnings/answer',
  requireRole('VOLUNTEER'),
  validate({
    body: z
      .object({
        taskIds: z.array(z.number().int().positive()).min(1).max(100).refine((a) => new Set(a).size === a.length, 'List each ride once'),
        answer: z.enum(['CONFIRMED', 'DISPUTED']),
        reason: z.string().trim().min(3, 'Say briefly what happened').max(300).refine((t) => /\p{L}/u.test(t), 'Say what happened in words').optional(),
      })
      .strict()
      .refine((b) => b.answer !== 'DISPUTED' || b.reason, { message: 'Say briefly what happened', path: ['reason'] }),
  }),
  async (req, res) => {
    res.json(await riders.answerPayment(req.user, req.body));
  },
);
router.get('/me/earnings', requireRole('VOLUNTEER'), async (req, res) => {
  res.json({ earnings: await riders.myEarnings(req.user) });
});

// ---- vehicles (a rider may have several; the active one sets the capacity)
const vehicleBody = z
  .object({
    type: z.enum(['MOTORBIKE', 'CAR', 'PICKUP'], { errorMap: () => ({ message: 'Choose motorbike, car or pickup' }) }),
    registrationNumber: vehicleRegistration.optional(),
    maxServings: z.number().int().min(1).max(500).optional(),
  })
  .strict();
router.get('/me/vehicles', requireRole('VOLUNTEER'), async (req, res) => {
  res.json({ vehicles: await riders.myVehicles(req.user) });
});
router.post('/me/vehicles', requireRole('VOLUNTEER'), validate({ body: vehicleBody }), async (req, res) => {
  res.status(201).json({ vehicle: await riders.addVehicle(req.user, req.body) });
});
router.post('/me/vehicles/:id/activate', requireRole('VOLUNTEER'), validate({ params: idParams }), async (req, res) => {
  res.json({ vehicle: await riders.activateVehicle(req.user, req.params.id) });
});
router.delete('/me/vehicles/:id', requireRole('VOLUNTEER'), validate({ params: idParams }), async (req, res) => {
  res.json(await riders.removeVehicle(req.user, req.params.id));
});

// ---- the organisation's side (its staff: NGO, restaurant or marquee accounts)
router.get(
  '/organisation',
  requireRole('NGO', 'DONOR'),
  validate({ query: z.object({ status: z.string().regex(new RegExp(`^(${STATUSES.join('|')})(,(${STATUSES.join('|')}))*$`), 'Unknown status').optional() }) }),
  async (req, res) => {
    res.json({ riders: await riders.organisationRiders(req.user, req.q) });
  },
);

router.patch(
  '/organisation/:id',
  requireRole('NGO', 'DONOR'),
  validate({
    params: idParams,
    body: z
      .object({
        action: z.enum(['APPROVE', 'REJECT', 'SUSPEND', 'REINSTATE', 'REMOVE']),
        reason: z.string().trim().min(3, 'Give a short reason').max(300).optional(),
        reasonCode: z.string().trim().regex(/^[A-Z_]+$/, 'Unknown reason code').optional(),
        cnicChecked: z.boolean().optional(),
        termsAccepted: z.boolean().optional(),
      })
      .strict(),
  }),
  async (req, res) => {
    res.json({ application: await riders.decide(req.user, req.params.id, req.body) });
  },
);

// The terms an NGO accepts when approving a rider (shown before the Approve button)
router.get('/organisation/terms', requireRole('NGO'), (_req, res) => {
  res.json({ terms: riders.NGO_RIDER_TERMS });
});

// What the NGO owes its riders, per completed ride; and marking rides as paid
router.get(
  '/organisation/payouts',
  requireRole('NGO'),
  validate({ query: z.object({ paid: z.enum(['true', 'false']).optional() }) }),
  async (req, res) => {
    res.json(await riders.ngoPayouts(req.user, req.q));
  },
);
router.post(
  '/organisation/payouts/pay',
  requireRole('NGO'),
  validate({ body: z.object({ taskIds: z.array(z.number().int().positive()).min(1).max(100).refine((a) => new Set(a).size === a.length, 'List each ride once') }).strict() }),
  async (req, res) => {
    res.json(await riders.markPaid(req.user, req.body.taskIds));
  },
);

router.get('/organisation/rating', requireRole('NGO', 'DONOR'), async (req, res) => {
  res.json({ rating: await organisationRating(req.user, req.user.organisationId) });
});

// ---- admin views
router.get('/organisations/:id/rating', requireRole('ADMIN'), validate({ params: idParams }), async (req, res) => {
  res.json({ rating: await organisationRating(req.user, req.params.id) });
});

// ---- one rider's record: the rider, an admin, or one of the rider's organisations
router.get('/:id/record', validate({ params: idParams }), async (req, res) => {
  res.json({ record: await riders.riderRecord(req.user, req.params.id) });
});

export default router;
