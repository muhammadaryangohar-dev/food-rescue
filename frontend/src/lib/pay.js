// Rider pay shown the same way to riders and NGOs (testing issues 5 and 8, 2026-12-22).
//  - A pooled trip (stops sharing a tripKey) was ONE ride: it is shown as one item.
//  - payState comes from the server: TO_PAY, WAITING (marked paid, the rider has not answered),
//    CONFIRMED, AUTO_CONFIRMED (no answer within 7 days) or DISPUTED (the rider said "Not paid").

export const OWED_STATES = ['TO_PAY', 'DISPUTED'];

export const PAY_STATE = {
  TO_PAY: { label: 'To pay', tone: 'warn' },
  WAITING: { label: 'Paid, waiting for the rider', tone: 'info' },
  CONFIRMED: { label: 'Rider confirmed', tone: 'good' },
  AUTO_CONFIRMED: { label: 'Paid (no reply in 7 days)', tone: 'good' },
  DISPUTED: { label: 'Rider says not paid', tone: 'bad' },
};

// The state of a group of stops: the most urgent one wins
const ORDER = ['DISPUTED', 'TO_PAY', 'WAITING', 'CONFIRMED', 'AUTO_CONFIRMED'];

/**
 * Rides grouped for display: one item per pooled trip, one per single ride, newest first.
 * Each item: { key, taskIds, rides, isTrip, from (names), ngo, rider, fareRs, servings,
 * distanceKm, deliveredAt, payState, owed, disputeReason, answerBy }.
 */
export function groupRides(rides) {
  const groups = new Map();
  for (const r of rides) {
    const key = r.tripKey ? `trip:${r.tripKey}` : `ride:${r.taskId}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  return [...groups.entries()].map(([key, list]) => {
    const isTrip = list.length > 1 || !!list[0].tripKey;
    const payState = ORDER.find((s) => list.some((r) => r.payState === s)) ?? list[0].payState;
    const first = list[0];
    return {
      key,
      isTrip,
      rides: list,
      taskIds: list.map((r) => r.taskId),
      from: [...new Set(list.map((r) => r.from).filter(Boolean))],
      ngo: first.ngo,
      rider: first.rider,
      fareRs: list.reduce((s, r) => s + (r.fareRs ?? 0), 0),
      servings: list.reduce((s, r) => s + (r.servings ?? 0), 0),
      distanceKm: isTrip ? (first.tripKm ?? first.distanceKm) : first.distanceKm,
      deliveredAt: list.map((r) => r.deliveredAt).sort().at(-1),
      payState,
      owed: OWED_STATES.includes(payState),
      disputeReason: list.map((r) => r.disputeReason).find(Boolean) ?? null,
      answerBy: list.map((r) => r.answerBy).filter(Boolean).sort()[0] ?? null,
      // Only the stops in this state can be acted on (e.g. marked paid, or confirmed)
      idsIn: (states) => list.filter((r) => states.includes(r.payState)).map((r) => r.taskId),
    };
  }).sort((a, b) => new Date(b.deliveredAt) - new Date(a.deliveredAt));
}
