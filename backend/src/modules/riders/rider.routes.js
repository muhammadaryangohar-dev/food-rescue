// Food Riders, mounted at /api/riders. Riders apply to organisations and switch on duty;
// organisations (NGO, restaurant or marquee staff) approve, suspend or remove their riders.
import { Router } from 'express';
import { z } from 'zod';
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

// ---- organisations a rider can apply to (verified, licence valid)
router.get(
  '/organisations',
  requireRole('VOLUNTEER', 'ADMIN'),
  validate({ query: z.object({ type: z.enum(['NGO', 'RESTAURANT', 'MARQUEE_CATERER']).optional(), area: z.string().trim().max(100).optional() }) }),
  async (req, res) => {
    const orgs = await prisma.organisation.findMany({
      where: { verificationStatus: 'VERIFIED', ...(req.q.type ? { type: req.q.type } : {}), ...(req.q.area ? { area: { equals: req.q.area, mode: 'insensitive' } } : {}) },
      select: { id: true, name: true, type: true, area: true, verificationStatus: true, licenceExpiresOn: true },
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
        cnicChecked: z.boolean().optional(),
      })
      .strict(),
  }),
  async (req, res) => {
    res.json({ application: await riders.decide(req.user, req.params.id, req.body) });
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
