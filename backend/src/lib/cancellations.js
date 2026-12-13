// Rider cancellations (change list item 37, Appendix C, decided 2026-12-13: option D + A).
//
//   - Giving a task back within RIDER_FREE_CANCEL_MINUTES of claiming it, before pressing
//     "I have arrived", is free: an honest mistake (option D).
//   - Every other cancellation is "late". Within RIDER_CANCEL_WINDOW_DAYS:
//       RIDER_CANCEL_WARNING late ones -> a warning
//       RIDER_CANCEL_BLOCK late ones   -> the task's NGO blocks the rider (membership
//                                         SUSPENDED) until that NGO lifts it (REINSTATE)
//   - Every cancellation is logged with its reason, and the rider sees the count and the rule.
import { getNumber } from './config.js';
import { notifyUsers, orgUserIds } from './notify.js';
import { recordTransition, ENTITY } from './history.js';
import { refreshRiderApproval } from './riders.js';

const DAY = 86_400_000;

async function rules(db) {
  return {
    freeMinutes: await getNumber('RIDER_FREE_CANCEL_MINUTES', db),
    windowDays: await getNumber('RIDER_CANCEL_WINDOW_DAYS', db),
    warningAt: await getNumber('RIDER_CANCEL_WARNING', db),
    blockAt: await getNumber('RIDER_CANCEL_BLOCK', db),
  };
}

/** Is giving this task back now a late (counted) cancellation? */
export async function isLateCancellation(db, task, claimedAt, now = new Date()) {
  const { freeMinutes } = await rules(db);
  if (task.arrivedAtPickupAt) return true;
  if (!claimedAt) return true;
  return now - new Date(claimedAt) > freeMinutes * 60_000;
}

/** The rider's cancellations in the current window, and where they stand. */
export async function cancellationSummary(db, volunteerId, now = new Date()) {
  const r = await rules(db);
  const since = new Date(now.getTime() - r.windowDays * DAY);
  const rows = await db.riderCancellation.findMany({ where: { volunteerId, createdAt: { gte: since } }, select: { late: true } });
  const late = rows.filter((x) => x.late).length;
  return {
    lateInWindow: late,
    totalInWindow: rows.length,
    windowDays: r.windowDays,
    warningAt: r.warningAt,
    blockAt: r.blockAt,
    freeCancelMinutes: r.freeMinutes,
    level: late >= r.blockAt ? 'BLOCKED' : late >= r.warningAt ? 'WARNING' : 'NONE',
    rule: `Giving a task back within ${r.freeMinutes} minutes of claiming it, before arriving, is free. Otherwise ${r.warningAt} cancellations in ${r.windowDays} days give a warning and ${r.blockAt} block you at that NGO until it lifts the block.`,
  };
}

/**
 * Log a cancellation and apply the warning / block rule. Call inside the allocation lock.
 * `suspendFn(tx, volunteerId, ngoId, reason)` suspends the rider at that NGO.
 */
export async function recordCancellation(tx, { volunteerId, riderUserId, taskId, ngoId, ngoName, reason, late }, suspendFn) {
  await tx.riderCancellation.create({ data: { volunteerId, taskId, ngoId, reason, late } });
  if (!late) return { late: false, level: 'NONE' };
  const summary = await cancellationSummary(tx, volunteerId);
  const n = summary.lateInWindow;
  if (n >= summary.blockAt) {
    await suspendFn(tx, volunteerId, ngoId, `${n} late cancellations in ${summary.windowDays} days`);
    await notifyUsers(tx, [riderUserId], { type: 'RIDER_SUSPENDED', message: `You gave back ${n} tasks late in ${summary.windowDays} days, so ${ngoName} has blocked you for now. Only ${ngoName} can lift the block.`, link: '/rider/organisations' });
    await notifyUsers(tx, await orgUserIds(tx, ngoId), { type: 'RIDER_SUSPENDED', message: `A rider gave back ${n} tasks late in ${summary.windowDays} days and is now blocked at your NGO. Lift the block (Reinstate) when you are satisfied.`, link: '/organisation/riders' });
  } else if (n >= summary.warningAt) {
    await notifyUsers(tx, [riderUserId], { type: 'RIDER_WARNING', message: `Warning: ${n} late cancellations in ${summary.windowDays} days. At ${summary.blockAt} the NGO blocks you.`, link: '/rider/record' });
  }
  return { late: true, level: summary.level, count: n };
}

/** Default suspend: membership of the task's NGO becomes SUSPENDED (the NGO can reinstate). */
export async function suspendAtNgo(tx, volunteerId, ngoId, why) {
  const m = await tx.riderMembership.findUnique({ where: { volunteerId_organisationId: { volunteerId, organisationId: ngoId } } });
  if (!m || m.status !== 'APPROVED') return;
  await tx.riderMembership.update({ where: { id: m.id }, data: { status: 'SUSPENDED', decisionReason: `Blocked automatically: ${why}`, reasonCode: 'LATE_CANCELLATIONS', decidedAt: new Date() } });
  await recordTransition(tx, { entity: ENTITY.RIDER_MEMBERSHIP, entityId: m.id, from: 'APPROVED', to: 'SUSPENDED', reason: `Blocked automatically: ${why}` });
  await refreshRiderApproval(tx, volunteerId);
}
