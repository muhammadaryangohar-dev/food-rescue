// Food Riders (role VOLUNTEER in the code): rules shared by the rider, rescue, trip and
// sweep modules, so every place applies them the same way.
import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { getNumber } from './config.js';
import { findArea } from './areas.js';
import { notifyUsers } from './notify.js';

// Vehicles a rider can choose (2026-12-13: bicycle and rickshaw removed, pickup added).
// Older riders may still have BICYCLE or RICKSHAW on record; that stays valid.
export const VEHICLES = ['MOTORBIKE', 'CAR', 'PICKUP'];
// Used when a rider does not say how much they can carry
export const DEFAULT_CAPACITY = { BICYCLE: 20, MOTORBIKE: 40, RICKSHAW: 120, CAR: 150, PICKUP: 300 };

// Since 2026-12-13 riders work for NGOs only; older memberships of restaurants and
// marquees are kept as history but no longer count anywhere.
export const RIDER_ORG_TYPE = 'NGO';

// Membership states that use one of the rider's places (max RIDER_MAX_ORGANISATIONS)
export const SLOT_STATUSES = ['PENDING', 'APPROVED', 'SUSPENDED'];

// ---------------------------------------------------------------- CNIC

/** "12345-1234567-1" or "1234512345671" -> 13 digits, or null if it is not a CNIC. */
export function normaliseCnic(input) {
  const digits = String(input ?? '').replace(/[\s-]/g, '');
  return /^[0-9]{13}$/.test(digits) ? digits : null;
}

/**
 * Keyed fingerprint of a CNIC (HMAC, not a plain hash): lets the database refuse a second
 * account for the same person without storing the number. A plain SHA-256 of a 13-digit
 * number could be reversed by trying every number; the secret key prevents that.
 */
export function cnicFingerprint(digits) {
  return crypto.createHmac('sha256', env.OTP_SECRET).update(`cnic:${digits}`).digest('hex');
}

// ---------------------------------------------------------------- hours and place

/** Hour of the day (0-23) in Pakistan (UTC+5, no daylight saving). */
export function pkHour(now = new Date()) {
  return (now.getUTCHours() + 5) % 24;
}

/**
 * Is the rider inside their working hours? from..to in Pakistan time, `to` not included;
 * 18 -> 2 wraps past midnight; equal or missing hours mean any time.
 */
export function inWorkingHours(profile, now = new Date()) {
  const { availableFromHour: from, availableToHour: to } = profile;
  if (from == null || to == null || from === to) return true;
  const h = pkHour(now);
  return from < to ? h >= from && h < to : h >= from || h < to;
}

/** Centre of the rider's area, or null if the area is not a known one. */
export function riderPoint(profile) {
  const area = profile.serviceArea ? findArea(profile.serviceArea) : null;
  return area ? { latitude: area.latitude, longitude: area.longitude } : null;
}

// ---------------------------------------------------------------- memberships

/** Rider's NGOs by state: { approved: Set<orgId>, suspended: Map<orgId, orgName> }. */
export async function riderOrganisations(db, volunteerId) {
  const rows = await db.riderMembership.findMany({
    where: { volunteerId, status: { in: ['APPROVED', 'SUSPENDED'] }, organisation: { type: RIDER_ORG_TYPE } },
    select: { organisationId: true, status: true, organisation: { select: { name: true } } },
  });
  return {
    approved: new Set(rows.filter((r) => r.status === 'APPROVED').map((r) => r.organisationId)),
    suspended: new Map(rows.filter((r) => r.status === 'SUSPENDED').map((r) => [r.organisationId, r.organisation.name])),
  };
}

/** Users of the organisations a rider currently works for (to tell them about warnings). */
export async function riderOrgUserIds(db, volunteerId) {
  const users = await db.user.findMany({
    where: { active: true, organisation: { type: RIDER_ORG_TYPE, riderMemberships: { some: { volunteerId, status: 'APPROVED' } } } },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

/**
 * Keep the account status in step with the admin check and the NGO memberships: a rider is
 * VERIFIED (can work) once the admin check passed AND at least one NGO approved them;
 * losing the last NGO makes them PENDING again. An admin block (REJECTED) is never changed
 * here: only an admin can lift it.
 */
export async function refreshRiderApproval(tx, volunteerId) {
  const profile = await tx.volunteerProfile.findUnique({ where: { id: volunteerId }, select: { approvalStatus: true, adminCheckStatus: true } });
  if (!profile || profile.approvalStatus === 'REJECTED') return profile?.approvalStatus;
  const approved = await tx.riderMembership.count({ where: { volunteerId, status: 'APPROVED', organisation: { type: RIDER_ORG_TYPE } } });
  const next = profile.adminCheckStatus === 'VERIFIED' && approved > 0 ? 'VERIFIED' : 'PENDING';
  if (next !== profile.approvalStatus) await tx.volunteerProfile.update({ where: { id: volunteerId }, data: { approvalStatus: next } });
  return next;
}

/**
 * Riders of the given organisations who could take a new task right now: approved, on duty,
 * not blocked, under the no-show limit and under the active-task limit.
 * Returns Map<orgId, [{ volunteerId, maxServings }]> (maxServings null = no limit).
 */
export async function availableOrgRiders(db, organisationIds) {
  const ids = [...new Set(organisationIds.filter(Boolean))];
  const result = new Map();
  if (ids.length === 0) return result;
  const limit = await getNumber('VOLUNTEER_NO_SHOW_LIMIT', db);
  const maxActive = await getNumber('RIDER_MAX_ACTIVE_TASKS', db);
  const rows = await db.riderMembership.findMany({
    where: {
      organisationId: { in: ids },
      status: 'APPROVED',
      volunteer: { onDuty: true, approvalStatus: 'VERIFIED', noShowCount: { lt: limit }, user: { active: true } },
    },
    select: {
      organisationId: true,
      volunteer: { select: { id: true, maxServings: true, _count: { select: { tasks: { where: { status: { in: ['CLAIMED', 'PICKED_UP', 'LOCKED'] } } } } } } },
    },
  });
  for (const r of rows) {
    if (r.volunteer._count.tasks >= maxActive) continue; // busy: cannot take another task
    if (!result.has(r.organisationId)) result.set(r.organisationId, []);
    result.get(r.organisationId).push({ volunteerId: r.volunteer.id, maxServings: r.volunteer.maxServings });
  }
  return result;
}

// ---------------------------------------------------------------- no-shows and warnings

/**
 * Count a no-show and tell the rider where they stand: 1 = warning, 2 = final warning,
 * at the limit = no more claims until an admin resets it (their organisations are told too).
 */
export async function addNoShow(tx, volunteerId, reason) {
  if (!volunteerId) return;
  const v = await tx.volunteerProfile.update({ where: { id: volunteerId }, data: { noShowCount: { increment: 1 } }, select: { userId: true, noShowCount: true } });
  const limit = await getNumber('VOLUNTEER_NO_SHOW_LIMIT', tx);
  const n = v.noShowCount;
  if (n >= limit) {
    await notifyUsers(tx, [v.userId], { type: 'RIDER_SUSPENDED', message: `${reason}. This is no-show ${n} of ${limit}: you can no longer claim tasks. Contact an administrator.`, link: '/rider/record' });
    await notifyUsers(tx, await riderOrgUserIds(tx, volunteerId), { type: 'RIDER_SUSPENDED', message: `One of your riders reached ${limit} no-shows and can no longer claim tasks.`, link: '/organisation/riders' });
  } else {
    const level = n === limit - 1 ? 'Final warning' : 'Warning';
    await notifyUsers(tx, [v.userId], { type: 'RIDER_WARNING', message: `${level}: ${reason}. This is no-show ${n} of ${limit}; at ${limit} you can no longer claim tasks.`, link: '/rider/record' });
  }
}

/** Warning level shown on a rider's record. */
export function warningLevel(noShows, limit) {
  if (noShows >= limit) return 'SUSPENDED';
  if (noShows === limit - 1) return 'FINAL_WARNING';
  if (noShows > 0) return 'WARNING';
  return 'NONE';
}
