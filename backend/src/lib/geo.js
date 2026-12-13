// Real locations (change list items 22 and 50), with no setup: OpenStreetMap needs no
// account or API key.
//   - Geocoding (address -> map point): Nominatim, https://nominatim.openstreetmap.org
//   - Road distance and driving time: OSRM, https://router.project-osrm.org
//
// Rules:
//   - Only business addresses (restaurants, marquees, NGOs) are sent, never a person's
//     details. Requests carry a generic User-Agent, as the services ask.
//   - The public services allow light use only (about 1 request per second), so every
//     result is cached: road distances in the route_cache table, map points on the
//     organisation itself.
//   - The matching engine runs inside the allocation lock and must never wait for the
//     internet. It reads routes synchronously from the in-memory cache (cachedRoute);
//     prepareRoutes() fills that cache BEFORE the lock is taken. A pair with no cached
//     route falls back to the straight-line distance, exactly as before.
//   - Turned off in tests and when MAPS_PROVIDER=off: everything then uses the
//     straight-line distance, so the app never breaks without internet.
import { prisma } from './prisma.js';
import { haversineKm } from './haversine.js';
import { findArea } from './areas.js';

const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
const OSRM = 'https://router.project-osrm.org';
const USER_AGENT = 'FoodRescue/1.0 (university project; food redistribution)';
const TIMEOUT_MS = 6000;
// Islamabad + Rawalpindi, with a margin: a geocode outside this box is treated as wrong
const SERVICE_BOX = { minLat: 33.35, maxLat: 33.9, minLng: 72.7, maxLng: 73.45 };
const OSRM_MAX_POINTS = 90; // keep table requests small for the public server

export function mapsEnabled() {
  return process.env.NODE_ENV !== 'test' && process.env.MAPS_PROVIDER !== 'off';
}

// ---------------------------------------------------------------- polite request queue

let lastCall = 0;
async function politeFetch(url) {
  const wait = Math.max(0, lastCall + 1100 - Date.now());
  lastCall = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' }, signal: ctrl.signal });
    if (!res.ok) throw new Error(`map service answered ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- geocoding

const inServiceBox = (lat, lng) => lat >= SERVICE_BOX.minLat && lat <= SERVICE_BOX.maxLat && lng >= SERVICE_BOX.minLng && lng <= SERVICE_BOX.maxLng;

/**
 * Map point for a business address, or null (service off, not found, outside Islamabad /
 * Rawalpindi, or the service did not answer). Never throws.
 */
export async function geocodeAddress({ address, area, city }) {
  if (!mapsEnabled() || !address) return null;
  const tries = [[address, area, city || 'Islamabad', 'Pakistan'], [area, city || 'Islamabad', 'Pakistan']];
  for (const [i, parts] of tries.entries()) {
    const q = parts.filter(Boolean).join(', ');
    try {
      const rows = await politeFetch(`${NOMINATIM}?format=jsonv2&limit=1&countrycodes=pk&q=${encodeURIComponent(q)}`);
      const hit = rows?.[0];
      if (hit) {
        const latitude = Number(hit.lat);
        const longitude = Number(hit.lon);
        // precise: the full address was found, not only the area
        if (inServiceBox(latitude, longitude)) return { latitude, longitude, precise: i === 0 };
      }
    } catch (err) {
      console.warn(`[geo] geocoding failed: ${err.message}`);
      return null;
    }
  }
  return null;
}

/** Max distance between a found address and the centre of its area before the hit is doubted. */
const MAX_FROM_AREA_KM = 4;

/**
 * Should a found point replace the stored one? Only when the full address was found and
 * it lies near its area: a vague match (only the area, or a same-named place elsewhere)
 * would put the pin somewhere worse than the area centre.
 */
export function trustworthyPoint(point, areaName) {
  if (!point?.precise) return false;
  const area = findArea(areaName);
  if (!area) return true;
  return haversineKm(point.latitude, point.longitude, area.latitude, area.longitude) <= MAX_FROM_AREA_KM;
}

// ---------------------------------------------------------------- road routes

const r4 = (v) => Math.round(v * 10_000) / 10_000;
const keyOf = (a, b) => `${r4(a.latitude)},${r4(a.longitude)}>${r4(b.latitude)},${r4(b.longitude)}`;
const hasPoint = (p) => p && p.latitude != null && p.longitude != null;
const memory = new Map(); // key -> { km, minutes }

/** Cached road route, or null. Synchronous: safe inside the allocation lock. */
export function cachedRoute(from, to) {
  if (!hasPoint(from) || !hasPoint(to)) return null;
  return memory.get(keyOf(from, to)) ?? null;
}

/**
 * Distance between two points: the cached road distance and driving time when known,
 * otherwise the straight line (minutes null: the caller uses its average speed).
 */
export function distanceBetween(from, to) {
  const road = cachedRoute(from, to);
  if (road) return { km: road.km, minutes: road.minutes, source: 'ROAD' };
  const km = hasPoint(from) && hasPoint(to) ? haversineKm(from.latitude, from.longitude, to.latitude, to.longitude) : null;
  return { km, minutes: null, source: 'STRAIGHT' };
}

async function loadFromDb(pairs, db) {
  const missing = pairs.filter(([a, b]) => !memory.has(keyOf(a, b)));
  if (!missing.length) return;
  const rows = await db.routeCache.findMany({
    where: { OR: missing.map(([a, b]) => ({ fromLat: r4(a.latitude), fromLng: r4(a.longitude), toLat: r4(b.latitude), toLng: r4(b.longitude) })) },
  });
  for (const r of rows) memory.set(keyOf({ latitude: r.fromLat, longitude: r.fromLng }, { latitude: r.toLat, longitude: r.toLng }), { km: r.distanceKm, minutes: r.durationMin });
}

async function saveRoute(db, a, b, km, minutes) {
  memory.set(keyOf(a, b), { km, minutes });
  const where = { fromLat: r4(a.latitude), fromLng: r4(a.longitude), toLat: r4(b.latitude), toLng: r4(b.longitude) };
  await db.routeCache.upsert({
    where: { fromLat_fromLng_toLat_toLng: where },
    update: { distanceKm: km, durationMin: minutes },
    create: { ...where, distanceKm: km, durationMin: minutes },
  });
}

/** One OSRM "table" request: road distances from every source to every destination. */
async function fetchTable(sources, destinations) {
  const points = [...sources, ...destinations];
  const coords = points.map((p) => `${p.longitude},${p.latitude}`).join(';');
  const src = sources.map((_, i) => i).join(';');
  const dst = destinations.map((_, i) => i + sources.length).join(';');
  const body = await politeFetch(`${OSRM}/table/v1/driving/${coords}?sources=${src}&destinations=${dst}&annotations=distance,duration`);
  if (body.code !== 'Ok') throw new Error(`routing answered ${body.code}`);
  return { distances: body.distances, durations: body.durations };
}

/**
 * Make sure road routes for these [from, to] pairs are in the cache: first the database,
 * then OpenStreetMap for the rest (grouped into a few table requests). Never throws; a
 * pair that cannot be routed simply keeps using the straight-line distance.
 */
export async function prepareRoutes(pairs, db = prisma) {
  const usable = pairs.filter(([a, b]) => hasPoint(a) && hasPoint(b));
  if (!usable.length) return;
  try {
    await loadFromDb(usable, db);
  } catch (err) {
    console.warn(`[geo] route cache read failed: ${err.message}`);
    return;
  }
  if (!mapsEnabled()) return;
  const missing = usable.filter(([a, b]) => !memory.has(keyOf(a, b)));
  if (!missing.length) return;

  // Group by origin so each request asks "from these places to those places"
  const byFrom = new Map();
  for (const [a, b] of missing) {
    const k = `${r4(a.latitude)},${r4(a.longitude)}`;
    if (!byFrom.has(k)) byFrom.set(k, { from: a, to: new Map() });
    byFrom.get(k).to.set(`${r4(b.latitude)},${r4(b.longitude)}`, b);
  }
  const origins = [...byFrom.values()];
  const perRequest = Math.max(1, Math.floor(OSRM_MAX_POINTS / 2));
  for (let i = 0; i < origins.length; i += perRequest) {
    const chunk = origins.slice(i, i + perRequest);
    const sources = chunk.map((o) => o.from);
    const destMap = new Map();
    for (const o of chunk) for (const [k, p] of o.to) destMap.set(k, p);
    const destinations = [...destMap.values()].slice(0, OSRM_MAX_POINTS - sources.length);
    try {
      const { distances, durations } = await fetchTable(sources, destinations);
      for (let s = 0; s < sources.length; s++) {
        for (let d = 0; d < destinations.length; d++) {
          const meters = distances?.[s]?.[d];
          const seconds = durations?.[s]?.[d];
          if (meters == null || seconds == null) continue;
          await saveRoute(db, sources[s], destinations[d], Math.round(meters / 100) / 10, Math.round((seconds / 60) * 10) / 10);
        }
      }
    } catch (err) {
      console.warn(`[geo] routing failed, using straight-line distances: ${err.message}`);
      return;
    }
  }
}

/** Road distance for one pair (fetching it if needed), falling back to the straight line. */
export async function routeBetween(from, to, db = prisma) {
  await prepareRoutes([[from, to]], db);
  return distanceBetween(from, to);
}

/**
 * After an organisation signs up or changes its address without a map pin: look the
 * address up on OpenStreetMap in the background and store the real point (the area's
 * centre is used until then). A pin chosen on the map is never overwritten.
 */
export function locateOrganisationLater(organisationId, db = prisma) {
  if (!mapsEnabled()) return;
  setImmediate(async () => {
    try {
      const org = await db.organisation.findUnique({ where: { id: organisationId } });
      if (!org || org.locationSource === 'MAP') return;
      const point = await geocodeAddress({ address: org.address, area: org.area, city: org.city });
      if (trustworthyPoint(point, org.area)) await db.organisation.update({ where: { id: organisationId }, data: { latitude: point.latitude, longitude: point.longitude, locationSource: 'GEOCODED' } });
    } catch (err) {
      console.warn(`[geo] could not locate organisation ${organisationId}: ${err.message}`);
    }
  });
}

/** Where a point came from, for an organisation being saved. */
export function locationSourceOf({ latitude, longitude }, pinned) {
  if (latitude == null || longitude == null) return null;
  return pinned ? 'MAP' : 'AREA';
}

// ---------------------------------------------------------------- road paths (map lines)

const PATH_CACHE_MAX = 500;
const PATH_POINTS_MAX = 400; // enough for a smooth line, small enough to send every 15 s
const paths = new Map(); // key -> { km, minutes, line }

const r3 = (v) => Math.round(v * 1000) / 1000; // ~100 m: a rider moving a little reuses the path
const pathKey = (pts) => pts.map((p) => `${r3(p.latitude)},${r3(p.longitude)}`).join('>');

function thin(line) {
  if (line.length <= PATH_POINTS_MAX) return line;
  const step = (line.length - 1) / (PATH_POINTS_MAX - 1);
  return Array.from({ length: PATH_POINTS_MAX }, (_, i) => line[Math.round(i * step)]);
}

/**
 * The road path through the given points, for drawing on a map:
 * { km, minutes, line: [[lat, lng], ...], source: 'ROAD' }. Without the map service (tests,
 * no internet, MAPS_PROVIDER=off) it is the straight line with source 'STRAIGHT' and
 * minutes null. Never throws.
 */
export async function roadPath(points) {
  const pts = points.filter(hasPoint);
  if (pts.length < 2) return null;
  const straight = () => {
    let km = 0;
    for (let i = 1; i < pts.length; i += 1) km += haversineKm(pts[i - 1].latitude, pts[i - 1].longitude, pts[i].latitude, pts[i].longitude) ?? 0;
    return { km: Math.round(km * 10) / 10, minutes: null, line: pts.map((p) => [p.latitude, p.longitude]), source: 'STRAIGHT' };
  };
  if (!mapsEnabled()) return straight();
  const key = pathKey(pts);
  const hit = paths.get(key);
  if (hit) return hit;
  try {
    const coords = pts.map((p) => `${p.longitude},${p.latitude}`).join(';');
    const body = await politeFetch(`${OSRM}/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false`);
    const route = body?.code === 'Ok' ? body.routes?.[0] : null;
    if (!route) return straight();
    const result = {
      km: Math.round((route.distance / 1000) * 10) / 10,
      minutes: Math.max(1, Math.round(route.duration / 60)),
      line: thin(route.geometry.coordinates.map(([lng, lat]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5])),
      source: 'ROAD',
    };
    if (paths.size >= PATH_CACHE_MAX) paths.delete(paths.keys().next().value);
    paths.set(key, result);
    return result;
  } catch (err) {
    console.warn(`[geo] road path failed: ${err.message}`);
    return straight();
  }
}

/** For tests: forget the in-memory routes. */
export function clearRouteMemory() {
  memory.clear();
  paths.clear();
}

// ---------------------------------------------------------------- warm-up before a demo

const warmState = { running: false, startedAt: null, finishedAt: null, geocoded: 0, kept: 0, pairs: 0, routed: 0, error: null };

/** Where the last warm-up stands. */
export function warmStatus() {
  return { ...warmState, cachedRoutes: memory.size, mapsEnabled: mapsEnabled() };
}

/**
 * Before a live demo: look up addresses that only have an area centre (optional), then
 * fetch the road distance from every verified restaurant / marquee and every open listing
 * to every NGO that could receive its food. Runs in the background at about one request a
 * second (the public service's limit), so it can take a few minutes; the app keeps working.
 */
export function warmMaps(db = prisma, { geocode = false } = {}) {
  if (warmState.running) return warmStatus();
  Object.assign(warmState, { running: true, startedAt: new Date(), finishedAt: null, geocoded: 0, kept: 0, pairs: 0, routed: 0, error: null });
  (async () => {
    try {
      if (geocode && mapsEnabled()) {
        const orgs = await db.organisation.findMany({ where: { OR: [{ locationSource: null }, { locationSource: 'AREA' }] }, select: { id: true, address: true, area: true, city: true } });
        for (const o of orgs) {
          const point = await geocodeAddress(o);
          if (trustworthyPoint(point, o.area)) {
            await db.organisation.update({ where: { id: o.id }, data: { latitude: point.latitude, longitude: point.longitude, locationSource: 'GEOCODED' } });
            warmState.geocoded += 1;
          } else {
            warmState.kept += 1; // not found exactly: the current point stays
          }
        }
      }
      const now = new Date();
      const [donors, listings, ngos] = await Promise.all([
        db.organisation.findMany({ where: { type: { not: 'NGO' }, verificationStatus: 'VERIFIED', latitude: { not: null } }, select: { latitude: true, longitude: true } }),
        db.surplusListing.findMany({ where: { status: 'OPEN', safeUntil: { gt: now } }, select: { latitude: true, longitude: true } }),
        db.organisation.findMany({ where: { type: 'NGO', verificationStatus: 'VERIFIED', latitude: { not: null } }, select: { latitude: true, longitude: true, serviceRadiusKm: true } }),
      ]);
      const pairs = [];
      for (const from of [...donors, ...listings]) {
        for (const n of ngos) {
          // Only pairs the NGO could serve (straight line within 1.3 x its radius): keeps the job short
          const km = haversineKm(from.latitude, from.longitude, n.latitude, n.longitude);
          if (km !== null && km <= (n.serviceRadiusKm ?? 15) * 1.3) pairs.push([from, n]);
        }
      }
      warmState.pairs = pairs.length;
      const before = memory.size;
      await prepareRoutes(pairs, db);
      warmState.routed = memory.size - before;
    } catch (err) {
      warmState.error = err.message;
    } finally {
      warmState.running = false;
      warmState.finishedAt = new Date();
    }
  })();
  return warmStatus();
}
