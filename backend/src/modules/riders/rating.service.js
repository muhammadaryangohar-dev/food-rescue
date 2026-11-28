// Ratings after a delivery (1 to 5 stars, optional comment). The donor and the NGO rate
// the rider; the rider rates the donor (was the food ready, was the code given quickly)
// and the NGO. Fair-rating rules:
//  - only the parties of that delivery can rate, only once per direction (database unique)
//  - only within RIDER_RATING_WINDOW_HOURS after the delivery
//  - an average is shown only from RIDER_MIN_RATINGS ratings (like "NEW" for reliability)
// When a rider's average first drops below RIDER_LOW_RATING, the rider and their
// organisations get a warning.
import { prisma, TX_OPTIONS } from '../../lib/prisma.js';
import { getNumber } from '../../lib/config.js';
import { notifyUsers } from '../../lib/notify.js';
import { ownsListing, ownsRequest } from '../../lib/access.js';
import { riderOrgUserIds } from '../../lib/riders.js';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js';

const RIDER_SIDE = ['DONOR_TO_RIDER', 'NGO_TO_RIDER'];
const round1 = (n) => Math.round(n * 10) / 10;

async function loadDeliveredTask(db, taskId) {
  const task = await db.rescueTask.findUnique({
    where: { id: taskId },
    include: { allocation: { include: { listing: true, request: true } }, handovers: true, volunteer: { select: { id: true, userId: true } } },
  });
  if (!task) throw notFound('Task');
  return task;
}

/** Which rating directions this user may give for this task (empty if none). */
function directionsFor(user, task) {
  const { listing, request } = task.allocation;
  if (ownsListing(user, listing)) return ['DONOR_TO_RIDER'];
  if (ownsRequest(user, request)) return ['NGO_TO_RIDER'];
  if (user.role === 'VOLUNTEER' && task.volunteerId && task.volunteerId === user.volunteerProfile?.id) return ['RIDER_TO_DONOR', 'RIDER_TO_NGO'];
  return [];
}

async function ratingWindow(db, task) {
  const delivered = task.handovers.find((h) => h.type === 'DELIVERY');
  if (task.status !== 'DELIVERED' || !delivered || task.collectorType !== 'VOLUNTEER') return null;
  const hours = await getNumber('RIDER_RATING_WINDOW_HOURS', db);
  return { deliveredAt: delivered.recordedAt, closesAt: new Date(delivered.recordedAt.getTime() + hours * 3_600_000) };
}

/** What the user already gave and can still give for a delivered task. */
export async function ratingStatus(user, taskId) {
  const task = await loadDeliveredTask(prisma, taskId);
  const mine = directionsFor(user, task);
  if (mine.length === 0 && user.role !== 'ADMIN') throw forbidden('You were not part of this delivery');
  const window = await ratingWindow(prisma, task);
  const given = await prisma.riderRating.findMany({
    where: { taskId, ...(user.role === 'ADMIN' ? {} : { direction: { in: mine } }) },
    select: { direction: true, stars: true, comment: true, createdAt: true },
  });
  const open = window && window.closesAt > new Date();
  return {
    taskId,
    given,
    canRate: open ? mine.filter((d) => !given.some((g) => g.direction === d)) : [],
    closesAt: window?.closesAt ?? null,
  };
}

/** Rate the other side of a delivery. A rider says which side with `target` ('DONOR' or 'NGO'). */
export async function rate(user, taskId, { stars, comment, target }) {
  const warn = await prisma.$transaction(async (tx) => {
    const task = await loadDeliveredTask(tx, taskId);
    const mine = directionsFor(user, task);
    if (mine.length === 0) throw forbidden('Only the donor, the NGO and the rider of this delivery can rate it');
    const window = await ratingWindow(tx, task);
    if (!window) throw conflict('Only a delivery made by a rider can be rated, after it is delivered');
    if (window.closesAt <= new Date()) throw conflict('The time to rate this delivery has passed');

    let direction = mine[0];
    if (mine.length > 1) {
      if (target !== 'DONOR' && target !== 'NGO') throw badRequest("Say who you are rating: target 'DONOR' or 'NGO'");
      direction = target === 'DONOR' ? 'RIDER_TO_DONOR' : 'RIDER_TO_NGO';
    }
    const organisationId = direction === 'RIDER_TO_NGO' || direction === 'NGO_TO_RIDER' ? task.allocation.request.ngoId : task.allocation.listing.organisationId;
    const volunteerId = task.volunteerId;

    if (await tx.riderRating.findUnique({ where: { taskId_direction: { taskId, direction } } })) throw conflict('You have already rated this delivery');
    const before = RIDER_SIDE.includes(direction) ? (await riderRatingSummary([volunteerId], tx)).get(volunteerId) : null;
    try {
      await tx.riderRating.create({ data: { taskId, direction, volunteerId, organisationId, raterUserId: user.id, stars, comment: comment ?? null } });
    } catch (e) {
      if (e.code === 'P2002') throw conflict('You have already rated this delivery');
      throw e;
    }
    if (!before) return null;

    // Warn when the average FIRST drops below the line (not again on every low rating)
    const after = (await riderRatingSummary([volunteerId], tx)).get(volunteerId);
    const low = await getNumber('RIDER_LOW_RATING', tx);
    const wasOk = before.average === null || before.average >= low;
    if (after.average !== null && after.average < low && wasOk) {
      await notifyUsers(tx, [task.volunteer.userId], { type: 'RIDER_WARNING', message: `Warning: your average rating is now ${after.average} of 5 (below ${low}). Be on time, keep food covered and clean, and be polite at handovers.`, link: '/rider/record' });
      await notifyUsers(tx, await riderOrgUserIds(tx, volunteerId), { type: 'RIDER_WARNING', message: `One of your riders now has a low average rating (${after.average} of 5).`, link: '/organisation/riders' });
      return after.average;
    }
    return null;
  }, TX_OPTIONS);
  return { ...(await ratingStatus(user, taskId)), lowRatingWarning: warn !== null };
}

/** Average rating riders got from donors and NGOs: Map volunteerId -> { count, average, shownFrom }. */
export async function riderRatingSummary(volunteerIds, db = prisma) {
  const min = await getNumber('RIDER_MIN_RATINGS', db);
  const rows = await db.riderRating.groupBy({ by: ['volunteerId'], where: { volunteerId: { in: volunteerIds }, direction: { in: RIDER_SIDE } }, _count: { _all: true }, _avg: { stars: true } });
  const byId = new Map(rows.map((r) => [r.volunteerId, r]));
  return new Map(
    volunteerIds.map((id) => {
      const r = byId.get(id);
      const count = r?._count._all ?? 0;
      return [id, { count, average: count >= min ? round1(r._avg.stars) : null, shownFrom: min }];
    }),
  );
}

/** How riders rate an organisation (as donor and as NGO). Its own users or an admin. */
export async function organisationRating(user, organisationId) {
  if (user.role !== 'ADMIN' && user.organisationId !== organisationId) throw forbidden('You can only see your own organisation\'s rating');
  const min = await getNumber('RIDER_MIN_RATINGS');
  const rows = await prisma.riderRating.groupBy({ by: ['direction'], where: { organisationId, direction: { in: ['RIDER_TO_DONOR', 'RIDER_TO_NGO'] } }, _count: { _all: true }, _avg: { stars: true } });
  const view = (direction) => {
    const r = rows.find((x) => x.direction === direction);
    const count = r?._count._all ?? 0;
    return { count, average: count >= min ? round1(r._avg.stars) : null };
  };
  const comments = await prisma.riderRating.findMany({
    where: { organisationId, direction: { in: ['RIDER_TO_DONOR', 'RIDER_TO_NGO'] }, comment: { not: null } },
    select: { stars: true, comment: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
    take: 10,
  });
  return { organisationId, asDonor: view('RIDER_TO_DONOR'), asNgo: view('RIDER_TO_NGO'), shownFrom: min, recentComments: comments };
}
