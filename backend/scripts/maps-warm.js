// Fetch road distances (and, with --geocode, look up addresses) before a live demo.
//   npm run maps:warm               road distances only
//   npm run maps:warm -- --geocode  also look up addresses that only have an area centre
// Writes to the database in DATABASE_URL (the route cache, and map points with --geocode).
import { warmMaps, warmStatus } from '../src/lib/geo.js';
import { prisma } from '../src/lib/prisma.js';

const geocode = process.argv.includes('--geocode');
console.log(`Warming the map cache${geocode ? ' and looking up addresses' : ''}. This takes a few minutes (about one request per second)...`);
warmMaps(prisma, { geocode });
const timer = setInterval(async () => {
  const s = warmStatus();
  if (s.running) return;
  clearInterval(timer);
  console.log(s.error ? `Stopped: ${s.error}` : `Done: ${s.geocoded} addresses found (${s.kept} kept as they were), ${s.routed} road distances cached for ${s.pairs} pairs.`);
  await prisma.$disconnect();
}, 2000);
