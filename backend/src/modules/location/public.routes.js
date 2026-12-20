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
import { ORG_REJECTION_REASONS, RIDER_REJECTION_REASONS, HANDOVER_REASONS, CANCELLATION_REASONS, EXTRA_BATCH_REASONS, reasonOptions } from '../../lib/reasons.js';

const router = Router();

// ---- Food Rescue Partners (decided 2026-12-20): restaurants and marquees that donate, shown
// publicly only if they opt in (organisation.partnerListed), so people can choose them. The
// framing is positive: meals given and NGOs helped, never how much food was left over.
export const PARTNER_BADGES = [['GOLD', 1000], ['SILVER', 250], ['BRONZE', 50]];
const badgeFor = (servings) => PARTNER_BADGES.find(([, min]) => servings >= min)?.[0] ?? null;

router.get(
  '/partners',
  validate({ query: z.object({ city: z.enum(['Islamabad', 'Rawalpindi']).optional(), type: z.enum(['RESTAURANT', 'MARQUEE_CATERER']).optional() }) }),
  async (req, res) => {
    const { city, type } = req.q;
    const since = new Date(Date.now() - 30 * 86_400_000);
    // Delivered servings per business: all time, the last 30 days, deliveries and NGOs helped
    const stats = await prisma.$queryRaw`
      SELECT l.organisation_id AS "organisationId",
             COALESCE(SUM(a.quantity - a.lost_quantity), 0)::int AS servings,
             COALESCE(SUM(CASE WHEN a.updated_at >= ${since} THEN a.quantity - a.lost_quantity ELSE 0 END), 0)::int AS "last30",
             COUNT(*)::int AS deliveries,
             COUNT(DISTINCT r.ngo_id)::int AS "ngosHelped",
             MIN(a.updated_at) AS "firstDonation"
      FROM allocations a JOIN surplus_listings l ON l.id = a.listing_id JOIN ngo_requests r ON r.id = a.request_id
      WHERE a.status = 'DELIVERED' GROUP BY l.organisation_id`;
    const byOrg = new Map(stats.map((r) => [r.organisationId, r]));
    const orgs = await prisma.organisation.findMany({
      where: { type: type ?? { in: ['RESTAURANT', 'MARQUEE_CATERER'] }, verificationStatus: 'VERIFIED', blockedAt: null, ...(city ? { city } : {}) },
      select: { id: true, name: true, type: true, area: true, city: true, partnerListed: true, verificationStatus: true, licenceExpiresOn: true, blockedAt: true },
    });
    const donors = orgs.filter((o) => orgCanAct(o) && byOrg.has(o.id));
    const partners = donors
      .filter((o) => o.partnerListed)
      .map((o) => {
        const st = byOrg.get(o.id);
        return { id: o.id, name: o.name, type: o.type, area: o.area, city: o.city, servingsDonated: st.servings, servingsLast30Days: st.last30, deliveries: st.deliveries, ngosHelped: st.ngosHelped, partnerSince: st.firstDonation, badge: badgeFor(st.servings) };
      })
      .sort((a, b) => b.servingsDonated - a.servingsDonated);
    const total = donors.reduce((t, o) => t + byOrg.get(o.id).servings, 0);
    res.json({
      partners,
      // Top of the month (last 30 days), for the "this month's heroes" strip
      topThisMonth: [...partners].filter((p) => p.servingsLast30Days > 0).sort((a, b) => b.servingsLast30Days - a.servingsLast30Days).slice(0, 3),
      // Businesses that donate but chose not to be listed still count in the totals
      totals: { donors: donors.length, listed: partners.length, servingsDonated: total, mealsLabel: 'servings delivered to NGOs' },
      badges: Object.fromEntries(PARTNER_BADGES.map(([name, min]) => [name, min])),
    });
  },
);

// ---- Live activity (2026-12-20): the latest delivered rescues, for the scrolling ticker on the
// home page and dashboards. Privacy: a business is named only if it is on the Partners page and
// an NGO only if it is in the public NGO directory; otherwise just the area is shown.
router.get('/activity', validate({ query: z.object({ limit: z.coerce.number().int().min(1).max(30).default(15) }) }), async (req, res) => {
  const rows = await prisma.allocation.findMany({
    where: { status: 'DELIVERED' },
    orderBy: { updatedAt: 'desc' },
    take: req.q.limit,
    select: {
      quantity: true, lostQuantity: true, updatedAt: true,
      listing: { select: { area: true, category: { select: { name: true } }, organisation: { select: { name: true, area: true, partnerListed: true, type: true } } } },
      request: { select: { ngo: { select: { name: true, area: true, showInDirectory: true } } } },
    },
  });
  res.json({
    activity: rows.map((a) => {
      const donor = a.listing.organisation;
      const ngo = a.request.ngo;
      return {
        servings: a.quantity - a.lostQuantity,
        food: a.listing.category?.name ?? null,
        from: donor.partnerListed ? donor.name : null,
        fromArea: a.listing.area ?? donor.area,
        fromType: donor.type,
        to: ngo.showInDirectory ? ngo.name : null,
        toArea: ngo.area,
        at: a.updatedAt,
      };
    }),
  });
});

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
    extraBatch: reasonOptions(EXTRA_BATCH_REASONS),
  });
});

export default router;
