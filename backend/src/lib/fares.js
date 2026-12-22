// Rider pay per ride (decided 2026-12-13): the NGO pays the rider for each COMPLETED
// delivery, by distance, from a fixed table. No ride, no pay. The app only records what
// is owed and when the NGO marks it paid; no money moves through FoodRescue.
//
// Distance = the road distance of the ride (restaurant to NGO; for a pooled trip the
// whole route), from OpenStreetMap when available, otherwise the straight-line estimate.

export const FARE_SLABS = [
  { upToKm: 5, rs: 200 },
  { upToKm: 10, rs: 300 },
  { upToKm: 15, rs: 500 },
  { upToKm: 20, rs: 700 },
];
// Beyond the last slab: its price plus this much for every started kilometre
export const FARE_PER_EXTRA_KM = 40;

/** Fare in rupees for a ride of `km` kilometres. */
export function fareForKm(km) {
  if (km === null || km === undefined || Number.isNaN(km)) return null;
  const slab = FARE_SLABS.find((s) => km <= s.upToKm);
  if (slab) return slab.rs;
  const last = FARE_SLABS.at(-1);
  return last.rs + Math.ceil(km - last.upToKm) * FARE_PER_EXTRA_KM;
}

/**
 * A pooled trip is ONE ride (decided 2026-12-22, testing issue 8): the distance fare of the
 * whole route plus `bonusRs` for each pickup after the first. The total is shared by the
 * stops; the first stop (lowest id) also takes the rounding remainder, so the shares always
 * add up to the trip fare exactly.
 * Returns { totalRs, shareRs } for the stop `taskId`, or null when the distance is unknown.
 */
export function tripFare(routeKm, stopIds, taskId, bonusRs = 0) {
  const base = fareForKm(routeKm);
  if (base === null || !stopIds.length) return null;
  const ids = [...stopIds].sort((a, b) => a - b);
  const totalRs = base + Math.max(0, bonusRs) * (ids.length - 1);
  const each = Math.floor(totalRs / ids.length);
  const shareRs = each + (taskId === ids[0] ? totalRs - each * ids.length : 0);
  return { totalRs, shareRs };
}

/** The table as shown to riders and NGOs. */
export function fareTable() {
  let from = 0;
  const rows = FARE_SLABS.map((s) => {
    const row = { fromKm: from, toKm: s.upToKm, rs: s.rs };
    from = s.upToKm;
    return row;
  });
  rows.push({ fromKm: from, toKm: null, rs: FARE_SLABS.at(-1).rs, perExtraKm: FARE_PER_EXTRA_KM });
  return rows;
}
