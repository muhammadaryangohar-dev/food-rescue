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
