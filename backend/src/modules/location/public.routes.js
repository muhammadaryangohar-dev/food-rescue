// Public, read-only data (no login), mounted at /api/public:
//   - registered restaurants and marquees (home page "leftover food going to" hook, item 49;
//     NGO portal "show the registered restaurants", item 21)
//   - the rider fare table and the reason lists used by dropdowns
import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../../lib/prisma.js';
import { validate } from '../../middleware/validate.js';
import { orgCanAct } from '../../lib/access.js';
import { haversineKm } from '../../lib/haversine.js';
import { fareTable } from '../../lib/fares.js';
import { ORG_REJECTION_REASONS, RIDER_REJECTION_REASONS, HANDOVER_REASONS, CANCELLATION_REASONS, reasonOptions } from '../../lib/reasons.js';

const router = Router();

router.get(
  '/restaurants',
  validate({
    query: z.object({
      type: z.enum(['RESTAURANT', 'MARQUEE_CATERER']).optional(),
      city: z.enum(['Islamabad', 'Rawalpindi']).optional(),
      area: z.string().trim().max(100).optional(),
      q: z.string().trim().max(100).optional(),
      lat: z.coerce.number().min(-90).max(90).optional(),
      lng: z.coerce.number().min(-180).max(180).optional(),
    }),
  }),
  async (req, res) => {
    const { type, city, area, q, lat, lng } = req.q;
    const orgs = await prisma.organisation.findMany({
      where: {
        type: type ?? { in: ['RESTAURANT', 'MARQUEE_CATERER'] },
        verificationStatus: 'VERIFIED',
        blockedAt: null,
        ...(city ? { city } : {}),
        ...(area ? { area: { equals: area, mode: 'insensitive' } } : {}),
        ...(q ? { name: { contains: q, mode: 'insensitive' } } : {}),
      },
      select: { id: true, name: true, type: true, area: true, city: true, latitude: true, longitude: true, verificationStatus: true, licenceExpiresOn: true, blockedAt: true },
      orderBy: { name: 'asc' },
    });
    const active = orgs.filter((o) => orgCanAct(o));
    // Servings each business has given that reached an NGO (verified deliveries only)
    const rescued = await prisma.$queryRaw`
      SELECT l.organisation_id AS "organisationId", COALESCE(SUM(a.quantity - a.lost_quantity), 0)::int AS servings
      FROM allocations a JOIN surplus_listings l ON l.id = a.listing_id
      WHERE a.status = 'DELIVERED' GROUP BY l.organisation_id`;
    const byOrg = new Map(rescued.map((r) => [r.organisationId, r.servings]));
    const near = lat !== undefined && lng !== undefined;
    const rows = active.map((o) => ({
      id: o.id,
      name: o.name,
      type: o.type,
      area: o.area,
      city: o.city,
      servingsRescued: byOrg.get(o.id) ?? 0,
      // Area-level position only (about 1 km), as on the NGO directory
      latitude: o.latitude == null ? null : Math.round(o.latitude * 100) / 100,
      longitude: o.longitude == null ? null : Math.round(o.longitude * 100) / 100,
      distanceKm: near ? (d => (d === null ? null : Math.round(d * 10) / 10))(haversineKm(lat, lng, o.latitude, o.longitude)) : null,
    }));
    if (near) rows.sort((a, b) => (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9));
    res.json({
      count: rows.length,
      totalServingsRescued: rows.reduce((s, r) => s + r.servingsRescued, 0),
      restaurants: rows,
    });
  },
);

router.get('/fares', (_req, res) => {
  res.json({ fares: fareTable(), note: 'The NGO pays the rider per completed delivery, by road distance. No delivery, no pay.' });
});

router.get('/reasons', (_req, res) => {
  res.json({
    organisationRejection: reasonOptions(ORG_REJECTION_REASONS),
    riderRejection: reasonOptions(RIDER_REJECTION_REASONS),
    handoverShortfall: reasonOptions(HANDOVER_REASONS),
    riderCancellation: reasonOptions(CANCELLATION_REASONS),
  });
});

export default router;
