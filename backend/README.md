# FoodRescue back-end

The back-end is built with Node.js, Express 5, Prisma 6 and PostgreSQL. It is a modular monolith with one folder per module in `src/modules`.

## Setup (each teammate, once)

```bash
cd backend
npm install
copy .env.example .env        # then paste the Neon strings the team shared privately
npx prisma generate
npm run dev                   # http://localhost:5000/api/health
```

The tables already exist on the shared Neon database. **Only Member 1 runs migrations**: `npm run db:migrate -- --name what-changed`. Everyone else pulls and runs `npx prisma generate`.

| Command | What it does |
|---|---|
| `npm run dev` | starts the API with auto-reload |
| `npm run seed` | adds the Islamabad demo data: organisations and accounts (safe to repeat), plus food records, events, past rescues and open listings (only on an empty database). `-- --base-only` adds just the accounts |
| `npm run demo:reset -- --yes` | **wipes the whole database** and re-seeds it. Use before a demo only, and tell the team first |
| `npm run demo:concurrency -- --compare` | concurrency demo: shows the lock preventing over-allocation, and what happens without it |
| `npm test` | automated tests on a **local** test database (see below) |
| `npm run db:studio` | browse the data in your browser |

### Running the tests

The tests delete and recreate data, so they never touch Neon.

1. Create a local database once. In pgAdmin or psql run `CREATE DATABASE foodrescue_test;`
2. Run `copy .env.test.example .env.test` and put your local postgres password in it.
3. Run `npm test`. It applies the migrations to the test database, then runs every test file:

| File | What it covers |
|---|---|
| `allocation-lock` | 20 simultaneous allocations against one listing produce no over-allocation; also checks the allocation rules |
| `claim-race` | 6 riders claim the same task at once and exactly one wins; also no-show and approval rules |
| `sweep` | expiry of unanswered offers, uncollected food, stuck claims, late deliveries, listings and requests |
| `otp` | pickup and delivery codes, lock after 5 wrong codes, expiry, idempotent handovers, partial quantities, self-collect, quality rejection |
| `rules-and-api` | withdraw and edit rules, the database CHECK constraint, and HTTP auth, role, validation and 404 handling |
| `scope-change` | the Scope Change Note: only licensed restaurants and marquees/caterers donate (licence required, unique, not expired; expired licence blocks listing, allocation and admin approval; households refused), NGO type and beneficiaries, no re-offer after a rejection or expiry, listings always owned by the business, and the opt-in public NGO directory |
| `trips-reliability` | near-expiry alerts, combined pickup trips grouped by NGO (all-or-nothing claim, and a full-meal trip of rice, karahi and naan from three kitchens), reliability scores, the NGO daily capacity across requests, and Pakistan-time licence expiry |
| `security` | changing the password logs out every other session (old tokens rejected, new token returned), a separate `OTP_SECRET` required in production, demo tools switched off in production |
| `extras` | live concurrency demo endpoint, "why wasn't I matched?", and the weight comparison saving nothing |
| `matching` | Member 2: the matching engine's hard rules, scoring, pooling and greedy loop (see `docs/api/member2.md`) |
| `riders` | Food Riders: sign-up checks (CNIC fingerprint, one account per CNIC), applications to max 3 organisations, organisation approval with CNIC check, cooldown and expiry, on duty, vehicle capacity, active-task limit, 15-minute priority, per-organisation suspension, admin block, late release and warning steps, ratings both ways, records and badges, database CHECK rules |
| `dec13-extras` | the extras of 2026-12-13: the code-key fingerprint in `/api/health`, the rider's face photo and code status for the restaurant, an admin block freeing claimed tasks, trips split by distance and paid once, the admin reminder for waiting riders, live locations cleared, the map warm-up, the task map route (`/tasks/:id/route`) |
| `prevention-edge` | the forecast when customers change: growth trend, sold-out days and turned-away customers, unusual days, shortage warnings, extra batches, bookings, new-dish estimates without prevention credit, Ramadan, the cap on special-day increases |
| `backup-code` | the backup pickup code of 2026-12-21: the rider can never confirm a pickup alone (not with their own code), only the restaurant sees the backup code and only the collector enters it, expiry and replacement, wrong tries lock, who may make one and when, the API route |
| `rider-pay` | testing issues 5 and 8 (2026-12-22): the rider confirms or disputes a payment, disputes reach the NGO and the admin, 7-day auto-confirm, admin settling, database rule; the pooled trip fare with a bonus per extra pickup |
| `pickup-place` | marquee food says "marquee" and restaurant food says "restaurant" in the task view and messages |
| `validation-edges` | the validation sweep of 2026-12-20: impossible dates, unknown filters, settings ranges, request lead time, event dates, map points outside the twin cities, pickups of nothing, fake files, unknown reason codes, duplicate plates, vehicle capacity |
| `member2-modules` | Member 2: restaurant forecast and prevention, events and leftovers (marquees have no Prevented counter), impact and fairness |

## Folder map

```
prisma/schema.prisma            all 19 tables (proposal section 14) + MatchDecision for the decision log
prisma/migrations/              *_init (all tables), *_licensed_donors_ngo_directory (households removed, food licences, NGO contacts), *_food_riders (rider details, memberships, ratings) and *_change_list_dec13 (certificates and documents, admin rider check, vehicles, arrival codes, two-sided counts, cancellations, road-distance cache, fares, event types and categories, exception days); hand-written CHECKs at the end of each
prisma/seed.js                  Islamabad demo seed (logic)
prisma/seed-data/islamabad.js   the dataset: restaurants, venues, marquees/caterers, NGOs, 25 fictional Food Riders
src/app.js, src/server.js       Express app and entry point
src/config/                     env validation, configurable defaults (SystemConfig)
src/lib/                        lock, derived quantities, OTP, history, notifications, privacy, haversine,
                                geo (OpenStreetMap geocoding + road routes, cached), fares, reasons, cancellations, ocr
src/middleware/                 auth (JWT, roles, verified), Zod validation, rate limits, error handler
src/modules/access/             M1  register (licensed donors only), login, profile, password
src/modules/listings/           M4  listings + categories
src/modules/matching/           M5  NGO requests (Member 1) + matching engine hook (Member 2)
src/modules/allocations/        M6  locked allocation transaction, accept/reject/cancel, expiry sweep
src/modules/location/           M8  area list (manual fallback), public NGO directory for households
src/modules/rescue/             M7  tasks, claim (rider rules in eligibility.js), OTP pickup/delivery, self-collect, quality rejection, pooled trips
src/modules/riders/             M1  Food Riders: admin check, NGO applications and terms, duty, vehicles, live location, records, badges, ratings, pay
src/modules/documents/          certificate / CNIC / face / licence / vehicle uploads (stored in the database), certificate scan
src/modules/location/public.routes.js  public registered-restaurant list, fare table, reason lists
src/modules/tracking/           M11 reports, timeline (via allocations)
src/modules/notifications-admin/ M12 notifications, admin controls, config panel, expiry simulation
scripts/                        demo-reset, concurrency-demo
tests/                          vitest suites
```

The API contract is in [docs/api/README.md](../docs/api/README.md). Diagrams are in [docs/diagrams](../docs/diagrams).

## Key design decisions (useful for the viva)

1. **One global PostgreSQL advisory lock** (`src/lib/lock.js`). Every write that changes allocation state, including create, accept, reject, cancel, claim, pickup, deliver, withdraw and sweep, runs in a transaction that first calls `pg_advisory_xact_lock`, then re-reads rows, re-checks the rules and recomputes quantities before writing. It is simple and provably safe; the cost is that these writes are serialised. `npm run demo:concurrency -- --compare` shows the difference: 50 of 50 servings allocated with the lock, 120 of 50 without it.
2. **Remaining quantity is derived, never stored** (`src/lib/quantities.js`). Rejected, expired and cancelled allocations release their food simply by no longer being counted, so no counter can drift.
3. **Expire-on-read, plus a one-minute timer** (`src/modules/allocations/sweep.service.js`). A one-query cheap check runs on reads (at most every 15 seconds) and once a minute from `server.js`. The full sweep runs under the lock only when something is overdue, and it also runs at the start of every allocation write, so an expired offer can never be accepted late even if the timer stops. The same sweep sends the one-time **near-expiry alert**.
4. **OTP codes are stored as hashes only.** The donor and NGO can still see their code because it is derived with an HMAC from a random per-task nonce. Wrong attempts are counted outside the rolled-back path, and 5 wrong attempts lock the task.
5. **Extras built on existing data:** pooled trips are derived from tasks grouped by NGO (one trip can be a full meal of several categories) (`src/modules/rescue/trip.service.js`) and claimed all-or-nothing under the lock; reliability scores are calculated from `status_history` (`src/modules/tracking/reliability.service.js`). Neither adds a table, so neither can drift from the audit trail.
6. **Only licensed businesses donate.** A donor organisation must hold a food licence (database CHECK `chk_donor_org_licence`). `orgCanAct()` in `src/lib/access.js` treats an expired licence like an unverified account, so the business cannot list food and the allocation transaction refuses its listings. Changing the licence sends the business back to the admin. Households do not donate; `GET /api/ngos` shows them nearby NGOs that opted in to the public directory (`showInDirectory`), with only the contact the NGO chose to publish.
7. **Security hardening:** every token carries a password stamp (an HMAC of the current password hash, `src/middleware/auth.js`), so changing the password logs out every other device without a token table. In production the server refuses to start without a separate `OTP_SECRET` (32+ characters, not equal to `JWT_SECRET`), and the admin demo tools (concurrency demo, simulate expiry) and the `demo:reset` / `demo:concurrency` scripts are off unless `ENABLE_DEMO_TOOLS=true`.
8. **Privacy:** exact addresses and phone numbers are shown only to involved parties, only while a task is active (`src/lib/privacy.js`).
9. **Food Riders** (role `VOLUNTEER`, shown as "Food Rider"), rules of 2026-12-13: the admin checks a new rider first (CNIC, name, driving licence, vehicle papers); the rider then applies to up to 3 **NGOs**, which check them in person and accept responsibility; the first NGO approval makes the account VERIFIED; an admin `REJECTED` blocks it everywhere. The CNIC number itself is stored only as a keyed fingerprint plus last 4 digits; the CNIC picture and face photo are uploaded documents that only the admin and the rider's NGOs can open. Claim rules (`src/modules/rescue/eligibility.js`) for single tasks and trips: only the rider's own NGOs' tasks, on duty, vehicle capacity, active-task limit, NGO block. Giving a task back needs a reason; late ones lead to a warning and then a block by that NGO (`src/lib/cancellations.js`). The NGO pays per completed ride by distance (`src/lib/fares.js`, recorded only).
11. **Handover codes on arrival:** codes are made only when the collector presses "I have arrived" (pickup code shown to the collector, 5 min; delivery code shown to the NGO, 10 min), so a code is never sitting around unused. Both sides confirm counts; differences need reasons; shortfalls are flagged.
12. **Real distances without blocking:** OpenStreetMap results are cached in `route_cache` and fetched only outside the allocation lock (before matching, listing creation and delivery); inside the lock the engine reads the cache and falls back to the straight line. Turned off in tests. Before a demo, `npm run maps:warm` (or the admin Demo tools button) fills the cache.
13. **Events and categories:** marquees use their own event categories and menus by event type; categories with the same `matchGroup` fill each other's requests.
14. **Demand prediction:** Member 2's weekday forecast stays the base; exception days, weekday/weekend, season and a bakery rule adjust it (`src/modules/food-prevention/demand.js`). Since 2026-12-20 also growth trend, sold-out demand, unusual days, bookings, extra batches, new-dish estimates and Ramadan; estimates earn no prevention credit, and extra batches never change a locked plan.
10. **Auditability:** every status change writes a `status_history` row, with a null actor when the system made the change. `GET /api/allocations/:id/timeline` shows the full story.

## Member 2 modules (done)

Fatima's modules are built and wired in: the matching engine (`src/modules/matching/matching.service.js`, registered through `matching.trigger.js` and imported at the top of `src/app.js`), forecast and prevention for restaurants (`/api/food`), events and leftovers for marquees (`/api/events`, no Prevented counter: guests are booked per head), impact (`/api/impact`) and fairness (`/api/fairness`). The engine runs automatically when a listing or request is created, an offer is rejected, expires or is cancelled, the sweep releases food, or event leftovers are confirmed; an admin can run it with `POST /api/admin/matching/run` and compare weights with `POST /api/admin/matching/compare`. Inside the lock it always uses `tx`, never the global `prisma`. Full API: [docs/api/member2.md](../docs/api/member2.md).

## Deploying (Render + Vercel)

The database is already online (Neon, Singapore, all migrations applied): only the API and the website are deployed. Never add a migrate step to the deploy.

| | API on Render (region **Singapore**) | Website on Vercel or Netlify |
|---|---|---|
| Root directory | `backend` | `frontend` |
| Build | `npm install && npx prisma generate` | `npm run build` (output `dist`) |
| Start | `npm start` | (static site) |
| Settings | `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET`, `OTP_SECRET` (exactly the team's), `NODE_ENV=production`, `CLIENT_URL=<website address>`, optional `ENABLE_DEMO_TOOLS=true`, optional `OCR_PROVIDER=on` | `VITE_API_URL=https://<api address>/api` |

Safe for hosting: the app trusts one proxy (real visitor address for the rate limits), refuses to start with weak or shared secrets in production, answers oversized requests with 413, logs stray background errors instead of stopping, and exits cleanly on a real crash so the host restarts it. The certificate scanner is off in production unless `OCR_PROVIDER=on` (it needs a lot of memory). `frontend/vercel.json` and `frontend/public/_redirects` make page refreshes work; after a new deploy an open tab reloads itself once to get the new files. Free plans sleep when idle: open the site a couple of minutes before a demo.

## Performance note

Neon is in Singapore. From a laptop in Pakistan each query takes about 0.3 to 1 s, so a locked write takes a few seconds in local development. This is network latency, not the code: the same writes take about 20 ms against a local database. For the live demo, deploy the back-end on Render in the **Singapore** region, next to Neon, or demo against local PostgreSQL.
