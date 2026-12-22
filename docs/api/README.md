# FoodRescue API contract

Base URL (local): `http://localhost:5000/api`

This file covers the Member 1 back-end: access, listings, requests, allocations, rescue (including pooled and full-meal trips), Food Riders, reports, notifications and admin. **Member 2** (matching engine, forecast and prevention, events, impact, fairness) is documented in [member2.md](member2.md).

## Changes of 2026-12-13 (read this first)

These rules come from the team's change list (`FoodRescue_Change_List_Updated.pdf`). Where an older section below disagrees, **this section wins**. Database migration: `20261213120000_change_list_dec13`.

### Restaurants and marquees sign up with their food authority certificate
- `POST /auth/register` (DONOR): `licenceNumber` is now **optional**. New optional fields: `city` (`Islamabad` | `Rawalpindi`, worked out from the area if missing), `ownerName`, `ownerCnic` (only a fingerprint and the last 4 digits are kept). `licenceAuthority` must be `Islamabad Food Authority` (Islamabad) or `Punjab Food Authority` (Rawalpindi); `IFA` / `PFA` are accepted. A wrong authority for the city is `400`.
- After signing up, the business uploads its certificate: `POST /documents` `{ kind: "FOOD_CERTIFICATE", mimeType, fileName, dataBase64 }` (JPG, PNG, WebP or PDF, max 3 MB; a `data:` URL works too). The server **scans** a picture in the background (free OCR, `tesseract.js`, optional package) and fills the empty licence number, authority and expiry date. The admin checks the result.
- Approving a donor business needs the certificate, a licence number and an expiry date (`400` otherwise). The admin can correct them: `PATCH /admin/organisations/:id/licence`.

### Documents
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/documents` | DONOR: `FOOD_CERTIFICATE`, `OWNER_CNIC`; VOLUNTEER: `RIDER_CNIC`, `RIDER_FACE`, `DRIVING_LICENCE`, `VEHICLE_DOCUMENT` (with `vehicleId`) | body as above; `201 { document }` (no file data in the answer) |
| GET | `/documents/mine` | any | own documents |
| GET | `/documents/:id` and `/documents/:id/file` | owner, ADMIN; a rider's files also the NGOs the rider applied to | `/file` returns the file itself (for an `<img>`) |

### Admin
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/verifications` | **newest first**. Donor businesses include `licence: { state, problems[], certificate: { scanStatus, scanned } }` and `documents`. Riders are listed by their **admin check** (`adminCheckStatus`) with `documents` and `missing` |
| GET | `/admin/organisations/:id`, `/admin/volunteers/:id` | details for the popups |
| GET | `/admin/reasons` | reason codes for the reject dropdowns (also public at `/public/reasons`) |
| PATCH | `/admin/organisations/:id/verification` | `{ status, reasonCode?, note? }`. **REJECTED needs `reasonCode`** (`OTHER` needs a `note`). A final code (`DUPLICATE_ACCOUNT`, `FAKE_OR_MISLEADING`, `FOOD_SAFETY_RECORD`) also blocks the organisation |
| PATCH | `/admin/organisations/:id/block` | `{ blocked, reason }`. A blocked organisation cannot log in or act |
| PATCH | `/admin/volunteers/:id/verification` | the **admin check** of a rider: `{ status, reasonCode?, note?, resetNoShows? }`. `VERIFIED` needs a driving licence number; it lets the rider apply to NGOs (working starts after one NGO approves). `REJECTED` (needs `reasonCode`) blocks the rider everywhere |

### Food Riders: admin check, then up to 3 NGOs
1. Sign-up: `vehicleType` is `MOTORBIKE`, `CAR` or `PICKUP` (bicycle and rickshaw removed; older riders keep theirs). New optional fields: `drivingLicenceNumber`, `vehicleRegistration`. The rider uploads CNIC picture, face photo, driving licence and vehicle papers with `POST /documents`.
2. The **admin checks** the rider first (CNIC, name, driving licence, papers).
3. The rider applies to up to 3 **NGOs only** (`POST /riders/applications`; a restaurant is `400`). Applying twice is `409` with `details.code: "ALREADY_APPLIED"` and the message "Already applied ...".
4. The NGO approves with `PATCH /riders/organisation/:id { action: "APPROVE", cnicChecked: true, termsAccepted: true }`. The terms (`GET /riders/organisation/terms`): the NGO checked the rider in person and takes responsibility for them; the rider answers to the NGO. **One approval is enough to start.** Rejecting, suspending and removing need `reasonCode` and / or `reason`.
5. Restaurants and marquees no longer approve or list riders (`403`).

| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/riders/me/status` | VOLUNTEER | admin check, NGOs (pending / approved / rejected), places left, missing documents, warnings and cancellations, next step ("My NGOs") |
| GET/POST | `/riders/me/vehicles` | VOLUNTEER | list / add `{ type, registrationNumber?, maxServings? }` (max 5) |
| POST | `/riders/me/vehicles/:id/activate` | VOLUNTEER | ride with this vehicle (capacity follows it; not while holding a task) |
| DELETE | `/riders/me/vehicles/:id` | VOLUNTEER | not the active one |
| PATCH | `/riders/me/location` | VOLUNTEER | `{ latitude, longitude }` from the phone (browser geolocation), e.g. every minute while on duty |
| GET | `/riders/me/earnings` | VOLUNTEER | completed rides, fares and `payState` per ride (`TO_PAY`, `WAITING`, `CONFIRMED`, `AUTO_CONFIRMED`, `DISPUTED`), `tripKey` to show a pooled trip as one ride, `tripExtraPickupRs` |
| POST | `/riders/me/earnings/answer` | VOLUNTEER | `{ taskIds, answer: "CONFIRMED" \| "DISPUTED", reason? }` (2026-12-22): after the NGO marks rides paid, the rider says "I got paid" or "Not paid" (reason required). A dispute notifies the NGO and the admins. No answer within 7 days counts as confirmed; a late dispute is refused (409) |
| GET | `/riders/organisation/payouts?paid=` | NGO | what the NGO owes its riders |
| POST | `/riders/organisation/payouts/pay` | NGO | `{ taskIds }`: record that these rides were paid (outside the app). A disputed ride can be marked paid again: the rider answers again. `GET /riders/organisation/payouts?paid=false` includes disputed rides |
| GET | `/admin/rider-pay/disputes` | ADMIN | open payment disputes |
| POST | `/admin/rider-pay/:id/resolve` | ADMIN | `{ outcome: "PAID" \| "NOT_PAID", note }`: close as paid, or send back to the NGO's "to pay" list; both sides are told |

**Pooled trip fare (2026-12-22):** a trip is one ride: the distance fare of the whole route, measured again at delivery with road distances, plus `TRIP_EXTRA_PICKUP_RS` (admin setting, default Rs 100) for each pickup after the first, shared by the stops that were not cancelled (the first stop takes the rounding remainder).

**Claim rules now:** a rider sees and claims **only tasks going to an NGO that approved them** (`403` with `NOT_YOUR_NGO` otherwise). The 15-minute priority is gone. Tasks bigger than the vehicle are **listed** with `fitsYourVehicle: false` but cannot be claimed (`409 OVER_CAPACITY`). `/tasks/available` also gives `distanceFromYouKm` (live location if recent).

### Rider pay (recorded only)
The NGO pays the rider **per completed delivery**, by road distance: 0-5 km Rs 200, 5-10 km Rs 300, 10-15 km Rs 500, 15-20 km Rs 700, over 20 km Rs 700 + Rs 40 per extra km (`GET /public/fares`). No delivery, no pay. The fare is stored on the task when it is delivered (`fareRs`, `rideDistanceKm`); a pooled trip is paid once for its whole route, shared equally over its stops (see Extras). No money moves through FoodRescue.

### Handover: "I have arrived"
| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/tasks/:id/arrived` | collector | `{ stop: "PICKUP" \| "DROPOFF" }`. At the restaurant it makes the **pickup code, shown to the collector** (`codes.pickupCode`, valid **5 minutes**, `PICKUP_CODE_MINUTES`); the collector shows it to the restaurant. At the NGO it makes the **delivery code, shown to the NGO** (valid **10 minutes**, `DELIVERY_CODE_MINUTES`), who reads it to the collector. Press again for a new code; the food's safe-until time ends every code |
| POST | `/tasks/:id/backup-code` | restaurant / marquee (DONOR) | **Backup way (2026-12-21):** the collector is at the counter but cannot show a code. Makes a backup pickup code shown **only to the restaurant** (`codes.backupPickupCode`, valid 5 minutes); the collector is notified. Only before the pickup, once a collector has the task. Every side sees `codeStatus.pickupBackup` (`NONE` / `ACTIVE` / `EXPIRED` / `USED`) |
| POST | `/tasks/:id/pickup` | restaurant (DONOR), collector | `{ code, quantity, reasonCode?, note? }`. **The person who sees a code never enters it:** the restaurant enters the code on the collector's screen (servings handed over); the collector may enter only the **backup code** the restaurant read out (servings taken), otherwise `409 GIVER_ENTERS_CODE`. Before arriving: `409 NOT_ARRIVED`; code ran out: `410`. Tasks from before 2026-12-13 keep their old rule (`codeStatus.legacyPickup`) |
| POST | `/tasks/:id/pickup/count` | the other side | `{ quantity, reasonCode?, note? }`: its own count (no code) |
| POST | `/tasks/:id/deliver` | collector | `{ code, quantity, reasonCode?, note? }` with the code the NGO reads out |
| POST | `/tasks/:id/delivery/count` | NGO | `{ quantity, reasonCode?, note? }`: how many servings arrived |

Fewer servings than expected, or a count different from the other side's, needs a reason (`400 REASON_REQUIRED`; codes at `/public/reasons`, `handoverShortfall`). Less food arriving than was picked up is **flagged** to the admin and the NGO (`DELIVERY_SHORTFALL` notice) and shows on the rider's record (`shortfalls`). The task view adds `pickupKind` (`MARQUEE` for event leftovers and marquee / caterer accounts, else `RESTAURANT`; screens and messages name the pickup place with it), `handoverStep`, `riderLocation` (to the restaurant, NGO and admin, during the task), `fare`, `distanceSource` (`ROAD` / `STRAIGHT`) and `travelMinutes`. Tasks made before 2026-12-13 keep their old codes.

### Giving a task back (cancellation)
`POST /tasks/:id/unclaim { reasonCode, note? }`: **a reason is required** (`/public/reasons`, `riderCancellation`). Within 5 minutes of claiming and before "I have arrived" it is free. Otherwise it is late: 2 late cancellations in 30 days give a warning, 3 make the task's NGO **block** the rider (membership `SUSPENDED`) until that NGO lifts it (`REINSTATE`). Settings: `RIDER_FREE_CANCEL_MINUTES`, `RIDER_CANCEL_WINDOW_DAYS`, `RIDER_CANCEL_WARNING`, `RIDER_CANCEL_BLOCK`. The answer includes `cancellation: { late, level, count }`.

### Real locations (OpenStreetMap, no key needed)
- Addresses of restaurants, marquees and NGOs are looked up on OpenStreetMap (Nominatim) after sign-up or an address change, unless a map pin was chosen. Until then the area's centre is used. `organisation.locationSource`: `MAP`, `GEOCODED` or `AREA`.
- Road distances and driving times come from OpenStreetMap routing (OSRM) and are cached in `route_cache`. The matching engine, pooled trips, the collection gap and fares use them; without internet everything falls back to the straight-line distance. `MAPS_PROVIDER=off` turns the service off.

### Listings
- **Collect by** must leave the real travel time to the nearest NGO plus `HANDOVER_BUFFER_MINUTES` (15) before **Safe until** (`400 COLLECTION_GAP` with `latestCollectBy`).
- NGOs see the **complete pickup address** in Available food. Food past its collection deadline or safe time is never listed.
- Restaurants and marquees use **different categories**: `GET /categories?for=RESTAURANT` or `?for=EVENT`. Event categories: Qorma and salan, Biryani and pulao, Chinese food, Starters and snacks, Tikka and kababs, Naan and roti, Mithai and desserts, Raita and salad, Beverages. Equivalent categories share a `matchGroup` (e.g. "Rice and biryani" and "Biryani and pulao"), so one NGO request is filled by both.

### Events (marquees)
- `eventType`: `MEHNDI`, `BARAAT`, `WALIMA`, `NIKAH`, `ENGAGEMENT`, `BIRTHDAY`, `AQIQA`, `CORPORATE`, `CONFERENCE`, `EDUCATIONAL`, `GOVERNMENT`, `RELIGIOUS`, `CHARITY`, `OTHER`.
- `GET /events/types?guests=`: the dropdown, each with its suggested traditional menu (servings for the guest count).
- `POST /events` with `useSuggestedMenu: true` and no `plans` creates the food plan from the menu; `POST /events/:id/suggested-menu { eventType? }` replaces it. Changing `expectedGuests` scales the planned servings.

### Demand prediction (restaurants)
`GET /food/forecast` items add `baseForecast` and `factors: { method, dayType, weekendVsWeekday, season, seasonFactor, exceptions[], bakeryBlend }`, and the day lists its `exceptions`. Exception days (Father's Day, Eid, 14 August, good / bad weather, local events) are left out of the normal history and raise the forecast by what that kind of day did before.
| Method | Path | Who | Notes |
|---|---|---|---|
| GET | `/food/exceptions?from=&to=` | restaurant, ADMIN | own, platform-wide and built-in special days |
| POST | `/food/exceptions` | restaurant (own), ADMIN (`allRestaurants: true`) | `{ date, kind: SPECIAL_DAY \| GOOD_WEATHER \| BAD_WEATHER \| LOCAL_EVENT \| RAMADAN \| OTHER, label, upliftPercent? }` |
| DELETE | `/food/exceptions/:id` | owner, ADMIN | |

#### When the number of customers changes (2026-12-20, migration `20261220120000_prevention_edge_cases`)
- **Growth or decline:** the last 14 days against the 14 before (same weekdays) give `factors.trendFactor` (used from ±6%, limited to 0.7..1.5), because the 4-week average lags about 2 weeks.
- **Sold out:** `PATCH /food/records/actuals` takes `missedDemand` (customers turned away; only with `soldOut: true`, else 400). Demand = sold + missed; without a count, sold + 15%. Items add `stockouts: { count, of, recordedMissed }`; when a dish keeps selling out without a count, the waste warning is lowered to LOW.
- **Unusual days:** a day far from its weekday neighbours (over 1.6x or under 0.5x) while the days around it look normal is left out and listed in `unusualDays: [{ date, sold, typical }]`, so the restaurant can record it as an exception day.
- **Plan too low:** records and the plan answer add `shortageWarning` (`LOW` from 10% below the forecast, `HIGH` from 25%).
- **More customers on the day:** `POST /food/records/extra { foodItemId, date (today or yesterday), servings, reasonCode, note? }` (reasons at `/public/reasons`, `extraBatch`). The plan stays locked; records add `extraServings` and `plannedWithExtra`.
- **Bookings:** `GET /food/bookings?from=&to=`, `POST /food/bookings { date (today..+60 days), guests, label, items?: [{ foodItemId, servings }] }`, `DELETE /food/bookings/:id` (not past ones). Booked servings are added on top (items add `walkIn` and `booked`; the day lists `bookings`) and are taken out of the history afterwards. Without dishes, the guests are spread over the menu by usual sales.
- **New dishes:** without enough history the forecast is an estimate (`estimated: true`, `factors.method` `SHORT_HISTORY` or `NEW_ITEM` = 60% of similar dishes). A plan made on an estimate (`forecastEstimated`) earns no prevention credit (also in `/impact`).
- **Ramadan** is built in (2025 to 2027) as its own kind, so its effect is learned after a few days. All special-day increases together are limited to +100% / -70% (`factors.upliftLimited`).

### Other
- Login: optional `portal` (`RESTAURANT`, `MARQUEE_CATERER`, `NGO`, `VOLUNTEER`, `ADMIN`) for separate login pages; the wrong page gives `403` naming the right one.
- `GET /public/restaurants?type=&city=&area=&q=&lat=&lng=` (no login): registered restaurants and marquees with `servingsRescued` (home page, NGO portal).
- NGO requests are listed **newest first**. "Why wasn't I matched?" rows have `status` (`OFFERED` / `ELIGIBLE` / `NOT_OFFERED`); an older rejected or expired offer is `previousOffer`, never `offer`.

### Extras (also 2026-12-13)
- `GET /health` returns `codeKey`: the first 8 characters of a fingerprint of the code key (`OTP_SECRET`, or `JWT_SECRET` without it). Every laptop on the shared database must show the **same** `codeKey`, or codes made on one laptop are refused on another. The key itself is never shown.
- Task view: `codeStatus` (`pickup` / `delivery`: `NONE`, `ACTIVE`, `EXPIRED` or `USED`, plus the expiry time) for every involved side, so the restaurant or NGO can see that a code ran out; `collectorFace` (`{ documentId }` or null) lets the restaurant and NGO open the rider's face photo while the task is active.
- An admin block (`REJECTED`) gives back the rider's claimed, not yet collected tasks at once; a blocked rider cannot press "I have arrived" or collect.
- Pooled trips: pickups more than `TRIP_MAX_SPREAD_KM` (8 km) apart are split into separate trips. A claimed trip of 2+ tasks shares one `tripKey` and `tripKm`; the fare is paid once for the whole route and divided equally over its stops.
- Sweep: riders waiting more than `RIDER_CHECK_HOURS` (24) for the admin check send the admins one reminder; live locations are cleared when the rider goes off duty, holds no active task, or sent nothing for 30 minutes.
- `POST /admin/maps/warm` `{ geocode? }` (202) starts fetching road distances in the background before a demo; `GET /admin/maps/warm` shows progress. Same as `npm run maps:warm`.
- Photos are made smaller in the browser before upload (longest side 1600 px, JPEG).
- `GET /tasks/:id/route` (involved people, same rule as exact addresses): `{ available, stops, approach }`. `stops` is the road from the pickup to the NGO, `approach` the road from the rider's live position to the next stop (`to: PICKUP | DROPOFF`, `rider: { latitude, longitude, at }`) while the task is claimed or picked up and the position is under 30 minutes old. Each has `km`, `minutes`, `line: [[lat, lng], ...]` and `source` (`ROAD` from OpenStreetMap routing, cached; `STRAIGHT` without the service, minutes from `AVERAGE_SPEED_KMH`). The website polls it every 15 s on an active task; the rider's phone sends its position every 15 s while on duty.
- Address lookup moves a pin only when the full address is found within 4 km of its area (otherwise the current point stays).


### Validation update (2026-12-20, migration `20261220150000_full_cnic_encrypted`)
- **Full CNIC:** stored encrypted (AES-256-GCM; key from `CNIC_SECRET` or the shared `OTP_SECRET`). Shown in full only to the admin (`/admin/verifications`, `/admin/volunteers/:id`: `cnic`, `cnicFull`; organisations: `ownerCnic`) and to the rider's NGOs (`rider.cnic`). Older accounts show "ends in 1234" until the person re-enters it: riders via `PATCH /auth/me { volunteer: { cnic } }` (same person only), owners via `organisation.ownerCnic`. Never in any other answer.
- **Rider approval by the admin happens once** and needs everything: CNIC, driving licence number, emergency contact, CNIC picture, face photo, licence picture and vehicle papers (otherwise `400 DOCUMENTS_MISSING` with `missing[]`).
- **Sign-up:** riders need a Pakistani mobile number and a driving licence number (5 to 20 letters/digits/-//, at least 4 digits); the emergency contact is another person with a mobile number. Names use letters; organisation names need letters; phones are Pakistani mobile or landline; vehicle plates like LEB-1234 (one plate, one vehicle); a motorbike carries at most 80 servings; the same business name in the same area cannot register twice.
- **Dates and filters:** real calendar dates only (2026-02-31 is a 400); date ranges at most 90/366 days and in order; unknown status filters are a 400. Requests need at least 30 minutes' lead time and at most 14 days. Events are dated from 12 hours ago to a year ahead; map points must be in Islamabad / Rawalpindi.
- **Other rules:** a pickup of 0 servings is refused (give the task back instead); a delivery of 0 earns no fare; files must really be JPG/PNG/WebP/PDF (checked by content), at most 10 per kind; reports are filed once per type and must fit the offer's state; settings are whole numbers within a range; a blocked business cannot be approved; a donor's new business name is checked again by the admin; an NGO cannot lower its daily capacity below what it already requested.


### Food Rescue Partners (2026-12-20, migration `20261220180000_partner_listing`)
- `GET /public/partners?city=&type=` (no login): donating restaurants and marquees that chose to be listed. `{ partners: [{ id, name, type, area, city, servingsDonated, servingsLast30Days, deliveries, ngosHelped, partnerSince, badge: GOLD | SILVER | BRONZE | null }], topThisMonth: [up to 3], totals: { donors, listed, servingsDonated }, badges: { GOLD: 1000, SILVER: 250, BRONZE: 50 } }`. Only delivered servings count; never addresses, phones, licences or leftovers. Businesses that donate but are not listed still count in `totals`.
- Opt-in: `PATCH /auth/me { organisation: { partnerListed: true } }` (restaurants and marquees only; an NGO gets 400 and keeps using `showInDirectory` for the NGO directory).

- `GET /public/activity?limit=` (no login, 1..30, default 15): the latest delivered rescues for the live ticker: `{ activity: [{ servings, food, from, fromArea, fromType, to, toArea, at }] }`. `from` is the business name only if it is a listed partner, `to` the NGO name only if it is in the NGO directory; otherwise they are null and only the areas show.

- **Listing time rules (2026-12-20, option A):** `Collect by` must be at least **2 hours after** the prepared time (time to collect) and at least **3 hours before** `Safe until` (time to serve, even if the rider is delayed); food that cannot fit is refused (`400 TOO_SHORT_TO_DONATE`, `COLLECT_WINDOW`, `SERVE_WINDOW` with `earliestCollectBy` / `latestCollectBy`). Food safe for under 5 hours (salads, raita, starters: 4 h) scales to 1 hour to collect and 2 hours to serve. Event leftovers get default times that follow the same rule. The travel-time gap still applies when it is longer.

---

## Conventions

- **Auth:** send `Authorization: Bearer <token>`. You get the token from `/auth/register` or `/auth/login`. It expires after `JWT_EXPIRES_IN` (default 1 day); admin tokens expire sooner, after `JWT_ADMIN_EXPIRES_IN` (default 2 hours), because an admin login left open on a shared computer is the riskiest.
- **Format:** JSON in and out. Dates are ISO 8601 strings, for example `2026-11-26T14:30:00.000Z`. Quantities are whole servings.
- **Errors:** every error has the same shape:
  ```json
  { "error": { "code": "VALIDATION_ERROR", "message": "Enter a valid email address", "details": [{ "field": "email", "message": "..." }] } }
  ```

| Status | `code` | Meaning |
|---|---|---|
| 400 | `VALIDATION_ERROR`, `BAD_REQUEST`, `WRONG_CODE`, `CONSTRAINT_VIOLATION` | Invalid input. For `WRONG_CODE`, `details.attemptsLeft` says how many tries remain |
| 401 | `UNAUTHORIZED` | Not logged in, or the token is invalid or expired |
| 403 | `FORBIDDEN` | Wrong role, not your record, account not verified, or account deactivated |
| 404 | `NOT_FOUND` | Record or route does not exist |
| 409 | `CONFLICT`, `DUPLICATE` | A business rule blocked it (not enough food left, already claimed, field locked...) |
| 410 | `EXPIRED` | The offer, task or code has expired |
| 423 | `LOCKED` | Rescue task locked after too many wrong codes; an admin must unlock it |
| 429 | `RATE_LIMITED` | Too many attempts (login: 10 failures per 15 min; codes: 20 per 10 min) |
| 503 | `BUSY` | Server busy. Nothing was saved, so retry |

- **Roles:** `DONOR` (with `donorType` `RESTAURANT` | `MARQUEE_CATERER`), `NGO`, `VOLUNTEER`, `ADMIN`. `MARQUEE_CATERER` covers marquees, caterers, banquet halls and hotels that cook for events. `VOLUNTEER` is shown to users as **Food Rider** (see [Food Riders](#food-riders)); the role name in the API stays `VOLUNTEER`.
- **Who donates:** only **licensed food businesses** (restaurants, and marquees / caterers). Each registers with its food licence (`licenceNumber`, `licenceAuthority`, `licenceExpiresOn`). **Households do not donate**: the front-end shows them the public [NGO directory](#ngo-directory-for-households) so they can contact an NGO directly.
- **Verification:** new organisations start as `PENDING` until an admin verifies them. **Food Riders are checked by the admin first, then approved by the NGOs they apply to** (2026-12-13, see above); the first NGO approval makes the rider `VERIFIED`. An admin can also approve a rider, or block one everywhere (`REJECTED`). Until verified, users get `403` on create-listing, create-request, claim and similar actions. A donor business whose licence has expired is treated as unverified until it renews. `user.verified` in `/auth/me` tells the front-end which state the user is in.
- **Privacy:** before acceptance, and again after the task ends, listings come back with `address: null`, coordinates rounded to about 1 km, and `locationHidden: true`.
- **Expire-on-read:** any `GET` may expire overdue offers and listings first, and the server also checks once a minute. The front-end only needs to re-fetch.
- **Times:** all timestamps are UTC (ISO strings). "A day" (licence expiry dates, an NGO's daily capacity) is a calendar day in **Pakistan time** (UTC+5).
- **Urgency:** listings and tasks include `hoursLeft` and `nearExpiry` (true when less than `NEAR_EXPIRY_HOURS` remain before `safeUntil`). Show near-expiry items first and highlighted.

---

## Health

| Method | Path | Auth | Response |
|---|---|---|---|
| GET | `/health` | none | `{ status, database: "up" \| "down", time }` |

## Auth (M1)

| Method | Path | Who | Body | Response |
|---|---|---|---|---|
| POST | `/auth/register` | anyone | see below | `201 { token, user }` |
| POST | `/auth/login` | anyone | `{ email, password }` | `{ token, user }` |
| GET | `/auth/me` | any user | | `{ user }` |
| PATCH | `/auth/me` | any user | `{ name?, phone?, organisation?, volunteer? }` | `{ user }` |
| POST | `/auth/change-password` | any user | `{ currentPassword, newPassword }` | `{ message, token }`. **Every older token (all devices) stops working**; the frontend must replace its stored token with this new one. A request with an old token gets 401 "Your password was changed. Please log in again" |

Passwords need at least 8 characters, including a letter and a number. Register bodies by role:

```jsonc
// Restaurant, or marquee / caterer (donorType "MARQUEE_CATERER"). The food licence is required.
{ "name": "Ali", "email": "ali@x.com", "password": "Secret123", "phone": "0300-1234567",
  "role": "DONOR", "donorType": "RESTAURANT",
  "organisation": { "name": "My Restaurant", "address": "Shop 12, Blue Area", "area": "Blue Area", "latitude": 33.71, "longitude": 73.05,
                    "licenceNumber": "IFA-12345", "licenceAuthority": "Islamabad Food Authority", "licenceExpiresOn": "2027-06-30",
                    "contactPhone": "051-1234567", "contactEmail": "info@myrestaurant.pk" } }
// licenceAuthority defaults to "Islamabad Food Authority"; licenceExpiresOn is optional but must not be in the past.
// The same authority + licence number cannot be registered twice (409).

// NGO. ngoType: FOOD_KITCHEN | ORPHANAGE | OLD_AGE_HOME | SHELTER | OTHER.
// beneficiaries = people served per day; dailyCapacity can be at most 3 servings per person (3 x beneficiaries).
// showInDirectory (default false) puts name, type, area, description and the public contact in the NGO directory;
// it needs contactPhone or contactEmail. NGO contacts are never copied from the personal account.
{ ..., "role": "NGO",
  "organisation": { "name": "My NGO", "address": "...", "area": "G-8", "latitude": 33.70, "longitude": 73.04,
                    "ngoType": "ORPHANAGE", "beneficiaries": 120, "dailyCapacity": 300, "serviceRadiusKm": 10,
                    "showInDirectory": true, "contactPhone": "051-7654321", "contactEmail": "help@myngo.org",
                    "description": "Home for 120 children in G-8; accepts cooked meals" } }

// Food Rider (role VOLUNTEER)
{ ..., "role": "VOLUNTEER", "phone": "0300-1234567",
  "volunteer": { "cnic": "12345-1234567-1", "vehicleType": "MOTORBIKE", "maxServings": 40,
                 "emergencyContactName": "Father", "emergencyContactPhone": "0300-7654321", "acceptConduct": true,
                 "availability": "Evenings", "serviceArea": "G-8", "availableFromHour": 17, "availableToHour": 23, "workRadiusKm": 10 } }
```

`donorType: "HOUSEHOLD"` is refused with `400` and a message that points to the NGO directory.

`user` contains `id, name, email, phone, role, donorType, organisationId, active, organisation, volunteerProfile, verified`. It never contains the password hash or the CNIC fingerprint.

**Food Rider sign-up:** `cnic` (13 digits, dashes optional), `vehicleType` (`BICYCLE` | `MOTORBIKE` | `RICKSHAW` | `CAR`), `emergencyContactName`, `emergencyContactPhone` (not the rider's own number) and `acceptConduct: true` are required. `maxServings` defaults to the vehicle's usual load (bicycle 20, motorbike 40, rickshaw 120, car 150). Only a keyed fingerprint of the CNIC and its last 4 digits are stored; a second account with the same CNIC gets `409`. Riders change their details (not the CNIC) with `PATCH /auth/me { volunteer: {...} }`; changing the vehicle without `maxServings` resets the capacity to that vehicle's default.

**Profile edits:** a donor business that changes `licenceNumber`, `licenceAuthority` or `licenceExpiresOn` goes back to `PENDING` until an admin checks the new licence. Donor businesses cannot set NGO fields (`ngoType`, `dailyCapacity`, `beneficiaries`, `serviceRadiusKm`, `description`, `showInDirectory`) and NGOs cannot set licence fields (`400`). An NGO joins or leaves the directory with `PATCH /auth/me { organisation: { showInDirectory: true | false } }`.

**Manual area fallback:** `latitude` and `longitude` are optional everywhere. If the map does not load, send only an `area` from `GET /areas`. The server normalises the spelling (`"g-9"` becomes `"G-9"`) and fills in the area's centre coordinates. An area that isn't in the list is saved as typed, without coordinates, so a user is never blocked from registering.

## Areas (M8)

| Method | Path | Who | Response |
|---|---|---|---|
| GET | `/areas` | anyone (used on the register form) | `{ city: "Islamabad", areas: [{ name: "F-7", latitude, longitude }, ...] }`: 30 sectors and markets, for the area drop-down when the map fails |

## NGO directory for households

Public and read-only: no login needed. Households cannot donate on FoodRescue, so this page lets them find a nearby NGO and contact it directly. FoodRescue does not handle or track those donations (no listings, matching, OTP or impact counts).

| Method | Path | Query | Response |
|---|---|---|---|
| GET | `/ngos` | `area?` (from `GET /areas`), or `lat` + `lng` (map or browser location), `q?` (name search), `ngoType?` | `{ yourLocation, count, ngos: [{ id, name, ngoType, area, description, contactPhone, contactEmail, serviceRadiusKm, distanceKm, servesYourArea }], note, disclaimer }` |
| GET | `/ngos/:id` | | `{ ngo }` |

- **Opt-in (NFR8):** only **verified** NGOs that switched `showInDirectory` on, with at least one active account, are listed.
- Show the `disclaimer` on the page: "FoodRescue does not handle or verify these donations."
- With a location, NGOs whose service radius covers it come first (`servesYourArea: true`), each group nearest first. Without a location, `distanceKm` and `servesYourArea` are `null` and the list is alphabetical.
- An area that isn't in the area list filters by the NGO's own area instead.
- Only what the NGO chose to publish is shown: never its address, exact coordinates, staff accounts, capacity or rescue data. The distance is calculated on the server. Sending `lat` without `lng` returns `400`.

## Categories

| Method | Path | Who | Body |
|---|---|---|---|
| GET | `/categories` | anyone | → `{ categories: [{ id, name, defaultSafeHours }] }` |
| POST | `/categories` | ADMIN | `{ name, defaultSafeHours }` |
| PATCH | `/categories/:id` | ADMIN | `{ name?, defaultSafeHours? }` |

## Listings (M4)

| Method | Path | Who | Notes |
|---|---|---|---|
| POST | `/listings` | verified DONOR | create; triggers matching |
| GET | `/listings?status=&categoryId=&area=` | DONOR → own listings; NGO and ADMIN → open food (default `status=OPEN`) | volunteers get 403 |
| GET | `/listings/:id` | owner, ADMIN, NGO; VOLUNTEER only for a task they hold | includes `allocations` (an NGO sees only its own) |
| PATCH | `/listings/:id` | owner or ADMIN | edit rules below |
| POST | `/listings/:id/withdraw` | owner or ADMIN | `{ reason? }` → `{ listingId, cancelledAllocations }` |

Create body:
```json
{ "categoryId": 1, "description": "Chicken karahi and naan", "confirmedQuantity": 40,
  "preparedAt": "...", "safeUntil": "...", "collectionDeadline": "...",
  "address": "optional, defaults to your profile", "area": "optional", "latitude": 33.7, "longitude": 73.0,
  "handlingNotes": "Keep warm", "dietaryInfo": "Halal", "safetyConfirmed": true,
  "eventId": 5 }
```
`eventId` is for a marquee / caterer listing leftovers from one of its own events (and they always list from an event). Every listing has `organisationId` (the donor business); event listings also have `eventId` and `sourceType: "EVENT"`. `donorName` reads e.g. "Park Road Banquet Hall (event: Walima)".

Rules:
- `safetyConfirmed` must be `true`.
- `collectionDeadline` must not be later than `safeUntil`, and both must be in the future.
- `safeUntil` can be at most `preparedAt` plus the category's `defaultSafeHours`.
- Once any allocation holds food from a listing, `categoryId`, `confirmedQuantity`, all times and the location are **locked** (`409` with `details.lockedFields`). Only `description`, `handlingNotes` and `dietaryInfo` can change. To change the rest, withdraw the listing and create a new one.
- Withdrawing cancels offers that are proposed or accepted. Food that is already picked up keeps going to its NGO.

Every listing includes `quantities: { confirmed, committed, remaining, delivered, lost, inProgress }`. These are **calculated, never stored**.

## NGO requests

| Method | Path | Who | Body |
|---|---|---|---|
| POST | `/requests` | verified NGO | `{ categoryId, requestedQuantity, requiredBy, notes? }`. All of an NGO's open and fulfilled requests needed on the same Pakistan day must add up to no more than its daily capacity (`400` with `details: { code: "DAILY_CAPACITY", alreadyRequested, dailyCapacity, remaining }`) |
| GET | `/requests?status=` | NGO → own; ADMIN → all | |
| GET | `/requests/:id` | owner or ADMIN | includes `allocations` |
| PATCH | `/requests/:id` | owner or ADMIN | once offers exist, `categoryId` and `requiredBy` are locked and the quantity cannot go below what is already covered. The daily capacity rule applies to the new values |
| POST | `/requests/:id/cancel` | owner or ADMIN | `{ reason? }`. Cancels offers that are not picked up yet. Refused (409) if food is already on its way |
| GET | `/requests/:id/match-decisions` | owner or ADMIN | **"Why wasn't I matched?"** See below |

`/requests/:id/match-decisions` shows the latest matching run that considered this request. The donor's address is never included.

```jsonc
{ "requestId": 12, "runId": "run-…", "runAt": "…", "remainingNeed": 20, "considered": 3, "eligible": 1,
  "decisions": [
    { "listing": { "id": 7, "description": "Biryani", "category": "Rice and biryani", "area": "Blue Area", "safeUntil": "…", "collectionDeadline": "…" },
      "eligible": false, "rejectionReason": "estimated arrival 45 min is after the 30 min collection deadline",
      "score": null, "scoreBreakdown": null, "offer": null,
      "summary": "Not offered: estimated arrival 45 min is after the 30 min collection deadline." },
    { "listing": { … }, "eligible": true, "score": 87.5,
      "scoreBreakdown": { "freshness": 27, "feasibility": 22, "quantityFit": 20, "proximity": 12, "fairness": 6.5 },
      "offer": { "status": "PROPOSED", "quantity": 20 }, "summary": "Offered 20 servings (score 87.5 / 100)." } ] }
```

Until the matching engine has run, the response is `decisions: []` with a `message`.

Requests include `quantities: { requested, covered, remainingNeed, delivered, inProgress }` and `reallocationPending`.

## Allocations / offers (M6)

Status flow: `PROPOSED → ACCEPTED → PICKED_UP → DELIVERED`. A `PROPOSED` offer can end as `REJECTED`, `EXPIRED` or `CANCELLED`. An `ACCEPTED` one can end as `CANCELLED` or `EXPIRED`. A `PICKED_UP` one can end as `FAILED`.

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/allocations?status=PROPOSED,ACCEPTED&requestId=&listingId=` | scoped by role | NGO → offers for its requests; DONOR → its listings; VOLUNTEER → its tasks; ADMIN → all |
| GET | `/allocations/:id` | involved parties, ADMIN | includes `score`, `scoreBreakdown`, `explanation`, `responseDeadline`, `pickupDeadline`, `decisionReason` |
| GET | `/allocations/:id/timeline` | involved parties, ADMIN | `{ timeline: [{ entity, entityId, from, to, reason, time, actor: { name, role } }] }`: every step of the allocation, its task, listing and request |
| POST | `/allocations/:id/accept` | owning NGO | `{ selfCollect: false }`. Creates the rescue task. `410` if the offer expired |
| POST | `/allocations/:id/reject` | owning NGO | `{ reason }` (min 3 chars). The food is released and the request is flagged for reallocation |
| POST | `/allocations/:id/cancel` | owning NGO or ADMIN | `{ reason? }`. Only before pickup |

**No re-offer loop:** once an NGO has rejected an offer of a listing, or let it expire, that same listing is never offered to that same request again (`409` with `details.code: "ALREADY_DECLINED"`). The food can still go to other NGOs. Cancelled offers do not count, because the NGO did not decline them.

## Rescue tasks (M7)

> **Changed on 2026-12-13:** codes are made only when the collector presses "I have arrived" (`POST /tasks/:id/arrived`); the pickup code is shown to the collector (5 min), the delivery code to the NGO (10 min); both sides confirm counts. See "Changes of 2026-12-13" at the top.

Task status: `OPEN` (waiting for a volunteer) → `CLAIMED` → `PICKED_UP` → `DELIVERED`. A task can also become `LOCKED` (too many wrong codes) or `CANCELLED`.

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/tasks/available?all=` | verified VOLUNTEER | open tasks the rider can take, **most urgent first** (address hidden until claimed). Hides tasks reserved for other riders, from or to an organisation that suspended the rider, too big for the vehicle, and (unless `all=true`) outside the work radius. Own organisations' tasks have `fromYourOrganisation: true` |
| GET | `/tasks/trips?all=` | verified VOLUNTEER | **pooled trips**, see below, with the same rules (the whole trip must fit the vehicle) |
| POST | `/tasks/trips/:ngoId/claim` | verified VOLUNTEER | `{ taskIds }` exactly as shown in the trip (all must go to that NGO, max 10). Claims all of them at once, or none (`409` with `details: { code: "TRIP_CHANGED", unavailable }`) |
| GET | `/tasks/trips/mine` | VOLUNTEER | my active trips with full stop details |
| GET | `/tasks/mine?status=` | any | VOLUNTEER → claimed by me; NGO → its tasks; DONOR → tasks on its listings; ADMIN → all (e.g. `?status=LOCKED`) |
| GET | `/tasks/:id` | involved parties, ADMIN; any volunteer while the task is OPEN | see the view below |
| POST | `/tasks/:id/claim` | verified VOLUNTEER, on duty | race-safe: exactly one rider wins, the rest get `409`. See the [claim rules](#claim-rules) |
| POST | `/tasks/:id/unclaim` | the claiming rider | task goes back to OPEN. Releasing in the last `RIDER_LATE_UNCLAIM_MINUTES` (10) of the claim counts as a **no-show**, if the rider had held the task at least that long (a short claim window is not the rider's fault) |
| POST | `/tasks/:id/pickup` | collector | `{ code: "123456", quantity }`. `quantity` can be less than allocated (partial) |
| POST | `/tasks/:id/deliver` | collector | `{ code, quantity }`. Only verified deliveries count as Rescued |
| POST | `/tasks/:id/reject-quality` | receiving NGO, ADMIN | `{ reason }`, after pickup. The allocation becomes FAILED and all of it counts as lost |
| GET | `/tasks/:id/rating` | parties of the delivery, ADMIN | `{ given, canRate, closesAt }` |
| POST | `/tasks/:id/rating` | donor, NGO, rider of a DELIVERED rider task | `{ stars: 1-5, comment?, target? }`. Donor and NGO rate the rider; the rider rates `target: "DONOR"` or `"NGO"`. Once per direction (`409`), within `RIDER_RATING_WINDOW_HOURS` (48) of the delivery |

The **collector** is the claiming rider, or the NGO's own staff when `selfCollect` was true.

The task view includes:
- `yourRole`: `DONOR`, `NGO`, `COLLECTOR`, `ADMIN` or `null`
- `codes`: the donor sees `{ pickupCode }` (until pickup), the NGO sees `{ deliveryCode }`. The collector and admins see none, because the collector must be told the code in person at handover.
- `allocation.listing` and `allocation.request.ngo`: exact addresses only for involved parties while the task is active
- `contacts: { donor, ngo }`: names and phones, only while active
- `volunteer: { name, phone }`
- `distanceKm`: donor to NGO
- `handovers`

### Pooled trips (one rider, several donors, one NGO)

When the matching engine pools several donors, each donor's food is its own task. A trip groups the open volunteer tasks going to the **same NGO**, so one volunteer collects them in one run. It is derived, not stored.

Because trips are grouped by NGO (not by request), one trip can bring an NGO a **full meal**: when its rice, kabab and naan requests are filled by different kitchens, they become one trip with `fullMeal: true`. A pool for a single request is a trip with one category. More than 10 tasks for one NGO are split into several trips (most urgent first).

```jsonc
{ "ngoId": 9, "ngo": { "id": 9, "name": "Chhipa Welfare Association Islamabad", "area": "I-9" },
  "requestIds": [21, 20, 22], "categories": ["Bread and bakery", "Barbecue and kababs", "Rice and biryani"], "fullMeal": true,
  "requests": [{ "requestId": 21, "category": "Bread and bakery", "servings": 40 }, …],
  "taskIds": [30, 28, 29], "totalServings": 85, "totalKm": 10.8, "totalMinutes": 26, "nearExpiry": false,
  "stops": [
    { "order": 1, "type": "PICKUP", "taskId": 30, "donorName": "Tandoori Restaurant", "area": "Blue Area", "servings": 40, "category": "Bread and bakery", "collectBy": "…", "legKm": 0, "hoursLeft": 22.9, "nearExpiry": false },
    { "order": 2, "type": "PICKUP", "taskId": 28, "donorName": "Karachi Naseeb Biryani", "area": "G-9", "servings": 20, "category": "Rice and biryani", … },
    { "order": 3, "type": "PICKUP", "taskId": 29, "donorName": "Habibi Restaurant I-8", "area": "I-8", "servings": 25, "category": "Barbecue and kababs", … },
    { "order": 4, "type": "DROPOFF", "ngoName": "Chhipa Welfare Association Islamabad", "area": "I-9", "legKm": 2.4 } ] }
```

- `/tasks/trips/mine` returns the same `ngoId`, `requestIds`, `categories`, `fullMeal` and `taskIds`, with full stop details.
- The route starts at the pickup farthest from the NGO, then always goes to the nearest next pickup, and ends at the NGO.
- Before claiming, stops show the area only. After claiming, `/tasks/trips/mine` gives each stop's full task view (address, contacts, codes for the right roles).
- Each later stop gets the travel time to reach it added to its claim window. Every pickup and delivery is still verified with its own codes.

Codes expire at the food's `safeUntil` time (`410`). Five wrong codes lock the task (`423`). Repeating a successful pickup or delivery returns `alreadyRecorded: true`, so the endpoints are idempotent.

## Food Riders

> **Changed on 2026-12-13:** riders apply to **NGOs only**, after the admin check; the NGO accepts responsibility; riders claim only their NGOs' tasks; no priority window; vehicles are motorbike, car or pickup; giving a task back needs a reason. See "Changes of 2026-12-13" at the top. The text below still describes membership states, no-shows and ratings correctly.

Food Riders (role `VOLUNTEER`) carry the food. They are registered team members: they apply to **up to 3 organisations** (NGOs, restaurants, marquees), which check their CNIC in person and approve them.

| Method | Path | Who | Body / notes |
|---|---|---|---|
| GET | `/riders/organisations?type=&area=` | VOLUNTEER, ADMIN | verified organisations (licence valid) a rider can apply to |
| GET | `/riders/applications` | VOLUNTEER | own applications and memberships, with `canApplyAgainFrom` |
| POST | `/riders/applications` | VOLUNTEER | `{ organisationId, note? }`. `409` when already a member, at the limit (`TOO_MANY_ORGANISATIONS`), during a cooldown (`REAPPLY_COOLDOWN`), or if the organisation cannot act |
| POST | `/riders/applications/:id/leave` | VOLUNTEER | withdraw or leave (frees a place). Leaving while suspended keeps a cooldown |
| PATCH | `/riders/me/duty` | VOLUNTEER | `{ onDuty }`. Only on-duty riders can claim and get task alerts |
| GET | `/riders/me/record` | VOLUNTEER | own record (see below) |
| GET | `/riders/organisation?status=PENDING,APPROVED` | NGO, DONOR | the organisation's riders and applications: name, phone, CNIC last 4, vehicle, capacity, hours, on duty, record. The **emergency contact** is shown only for approved or suspended riders |
| PATCH | `/riders/organisation/:id` | NGO, DONOR | `{ action, reason?, cnicChecked? }`. `APPROVE` needs `cnicChecked: true` and a verified organisation; `REJECT`, `SUSPEND` and `REMOVE` need a `reason`; `REINSTATE` lifts a suspension |
| GET | `/riders/organisation/rating` | NGO, DONOR | how riders rate the organisation: `asDonor`, `asNgo`, recent comments |
| GET | `/riders/organisations/:id/rating` | ADMIN | the same for any organisation |
| GET | `/riders/:id/record` | the rider, ADMIN, an organisation the rider applied to | record of one rider (`id` = volunteer profile id) |

Membership states: `PENDING` → `APPROVED` | `REJECTED` (7-day cooldown); `APPROVED` ⇄ `SUSPENDED`; `APPROVED` | `SUSPENDED` → `REMOVED` (cooldown); any active state → `LEFT`; `PENDING` → `EXPIRED` after `RIDER_APPLICATION_EXPIRY_DAYS` (7, done by the sweep). `PENDING`, `APPROVED` and `SUSPENDED` use one of the 3 places. Every change writes `status_history` (entity `RIDER_MEMBERSHIP`) and notifies the other side (`RIDER_APPLICATION`). The account status follows the memberships: the first approval makes the rider `VERIFIED`, and losing the last approved membership makes them `PENDING` again (also for a rider an admin had approved; the admin can approve again). An admin block (`REJECTED`) never changes automatically.

### Claim rules

1. **Approved** (an organisation approved the rider, or an admin did) and **not blocked** by an admin.
2. Has accepted the **code of conduct** and is **on duty**.
3. Fewer than `VOLUNTEER_NO_SHOW_LIMIT` (3) no-shows.
4. At most `RIDER_MAX_ACTIVE_TASKS` (2) single tasks at once; a **pooled trip** needs no other active task.
5. The task (or the whole trip) fits the **vehicle** (`maxServings`): otherwise `409 OVER_CAPACITY`.
6. **Not suspended** by the donor or the NGO of the task (`403`). A suspension is per organisation; an admin block works everywhere.
7. **Priority:** for `RIDER_PRIORITY_MINUTES` (15) after a task appears it is reserved for riders of its donor or NGO, but only if one of them could take it right now: on duty, under the active-task limit and with a vehicle big enough (`409 RESERVED_FOR_ORG_RIDERS` with `availableAt`). Near-expiry food is never held back.

New-task and urgent-pickup notices go only to riders who are on duty, inside their working hours (`availableFromHour`-`availableToHour`, Pakistan time; none = any time) and either ride for that donor / NGO or work within their radius.

### Accountability

| What | How |
|---|---|
| Proof of handover | Pickup code from the donor and delivery code from the NGO, in person |
| No-shows | Claim not picked up in time, food not collected by the pickup deadline, a late release, or an upheld `NO_SHOW` report. 1 = `RIDER_WARNING`, 2 = final warning, 3 = `RIDER_SUSPENDED` (no more claims; the rider's organisations are told; an admin resets with `resetNoShows`) |
| Ratings | Donor and NGO rate the rider after each delivery. The average shows from `RIDER_MIN_RATINGS` (5) ratings; when it first drops below `RIDER_LOW_RATING` (3) the rider and their organisations get a warning |
| Record | `deliveries, servingsDelivered, onTimeRate, lateDeliveries, qualityRejections, lostInTransit, noShows, warning (NONE / WARNING / FINAL_WARNING / SUSPENDED), reliability, ratings { count, average, shownFrom }, badges`, plus vehicle, on duty and organisations |
| Badges | `FIRST_RESCUE`, `TEN_RESCUES`, `FIFTY_RESCUES`, `FIVE_HUNDRED_SERVINGS`, `ALWAYS_ON_TIME` (10+ deliveries, no late ones, no no-shows), `TOP_RATED` (average 4.5+) |
| Audit | Every claim, release, handover and membership change is in `status_history` |

Not included on purpose: live GPS tracking, SMS phone checks, payments, and CNIC photo uploads (the organisation sees the real card in person).

## Reports (M11)

| Method | Path | Who | Body |
|---|---|---|---|
| POST | `/reports` | anyone involved in the allocation | `{ allocationId, type: NO_SHOW\|QUALITY\|QUANTITY_MISMATCH\|NOT_DELIVERED\|SAFETY\|OTHER, description }` |
| GET | `/reports?status=` | ADMIN → all; others → their own | |
| PATCH | `/admin/reports/:id/resolve` | ADMIN | `{ status: UPHELD\|DISMISSED, resolutionNote, reverseDelivery? }` |

When an upheld report uses `reverseDelivery: true`, a DELIVERED allocation becomes FAILED and stops counting as Rescued. An upheld `NO_SHOW` adds one to the volunteer's no-show count.

## Reliability score

| Method | Path | Who | Response |
|---|---|---|---|
| GET | `/reliability/me` | NGO, VOLUNTEER | own score |
| GET | `/admin/reliability?role=NGO\|VOLUNTEER` | ADMIN | `{ role, scores }`, lowest score first, `NEW` at the end |

Calculated from history the system already keeps; nothing extra is stored.
- **NGO:** `score = 100 × (accepted + 0.5 × rejected) / (accepted + rejected + unanswered)`. Rejecting frees food quickly, so it counts half; ignoring an offer until it expires counts zero. Response includes `offers: { accepted, rejected, unanswered }` and `servingsReceived`.
- **Volunteer:** `score = 100 × delivered / claimed − 10 per no-show − 15 per late delivery`, from 0 to 100. Response includes `tasks: { claimed, delivered, releasedByVolunteer, lateDeliveries, noShows }`.
- `level`: `EXCELLENT` (85+), `GOOD` (65+), `FAIR` (40+), `POOR`, or `NEW` with `score: null` when there are fewer than 3 answered offers or claims. Every row has a plain-language `explanation`.

## Notifications (M12)

Poll these endpoints, for example every 20 to 30 seconds.

| Method | Path | Response |
|---|---|---|
| GET | `/notifications?unread=true` | `{ notifications: [{ id, type, message, link, isRead, createdAt }] }` (latest 50). Urgent types: `NEAR_EXPIRY` (to NGOs within `NEAR_EXPIRY_RADIUS_KM` when unallocated food has less than `NEAR_EXPIRY_HOURS` left; once per listing) and `URGENT_PICKUP` (to volunteers in the area when a near-expiry pickup needs someone) |
| GET | `/notifications/unread-count` | `{ count }` |
| PATCH | `/notifications/:id/read` | `{ ok }` |
| POST | `/notifications/read-all` | `{ updated }` |

## Admin (M12), ADMIN only

| Method | Path | Body / notes |
|---|---|---|
| GET | `/admin/verifications?status=PENDING` | `{ organisations, volunteers }`. Donor businesses include their licence fields and `licenceExpired`. Pending riders are normally approved by the organisations they apply to |
| PATCH | `/admin/organisations/:id/verification` | `{ status: VERIFIED\|REJECTED\|PENDING }`. Approving a donor business with an expired licence returns `400` |
| PATCH | `/admin/volunteers/:id/verification` | same, plus `resetNoShows?`. `REJECTED` **blocks the rider everywhere**, even if organisations approved them |
| GET | `/admin/users?role=&active=` | |
| PATCH | `/admin/users/:id/active` | `{ active: false }` deactivates the user; they are blocked on their next request |
| GET | `/admin/config` | `{ config: [{ key, value, default, description, updatedBy, updatedAt }] }` |
| PUT | `/admin/config/:key` | `{ value }`, for example `OFFER_RESPONSE_MINUTES` or `WEIGHT_FRESHNESS` |
| POST | `/admin/sweep` | runs the expiry sweep now → `{ sweep: { expiredOffers, expiredAccepted, releasedClaims, failedDeliveries, expiredListings, expiredRequests, nearExpiryAlerts } }` |
| GET | `/admin/reliability?role=NGO\|VOLUNTEER` | reliability scores (see [Reliability score](#reliability-score)) |
| POST | `/admin/matching/run` | runs Member 2's matching engine now |
| POST | `/admin/matching/compare` | **Weight comparison.** `{ weightSets: [{ name, weights: { freshness, feasibility, quantityFit, proximity, fairness } }] }`, 1 to 4 sets, each summing to 100. The engine runs once per set, plus once with the current settings, on real data, in a transaction that is **always rolled back**, so nothing is saved. Response: `{ savedAnything: false, results: [{ name, weights, allocations, totalServings, ngosServed, fairnessSpread, avgHoursToSafeUntil, avgScore, perNgo: [{ ngo, servings }], pairs }] }`. A lower `fairnessSpread` means food was shared more evenly; a lower `avgHoursToSafeUntil` means food closer to expiry was rescued first. Returns `501` until the engine is installed |
| POST | `/admin/demo/concurrency` | **Demo tool** (off in production unless `ENABLE_DEMO_TOOLS=true`; then 404 `DEMO_TOOLS_DISABLED`). **Live concurrency demo.** `{ attempts: 10, compare: false }` (2 to 30). Creates a demo listing of 50 servings and `attempts` requests of 10, fires every allocation at the same moment, then cleans up. Response: `{ scenario, withLock: { attempts, succeeded, refused, servingsAllocated, servingsConfirmed, overAllocated, durationMs, refusalReasons }, withoutLock? }`. `compare: true` adds the naive no-lock run, which shows over-allocation. Over Neon from a laptop each attempt takes a few seconds, so keep `attempts` low there |
| POST | `/admin/allocations` | `{ listingId, requestId, quantity, explanation? }`: manual allocation, with every rule checked under the lock |
| POST | `/admin/tasks/:id/unlock` | unlocks a task locked by wrong codes |
| POST | `/admin/simulate/expire` | **Demo tool** (off in production, like the concurrency demo). `{ allocationId? \| listingId? \| requestId? \| taskId? }`: moves that deadline into the past and runs the sweep (expiry demo) |

## Configuration keys (defaults)

| Key | Default | Used by |
|---|---|---|
| `OFFER_RESPONSE_MINUTES` | 30 | how long an NGO has to answer an offer |
| `PICKUP_WINDOW_MINUTES` | 120 | accepted food must be picked up within this time (capped by the collection deadline) |
| `CLAIM_WINDOW_MINUTES` | 45 | after this, a claimed but uncollected task is released |
| `OTP_MAX_ATTEMPTS` | 5 | wrong codes allowed before the task locks |
| `MIN_ALLOCATION_SERVINGS` | 5 | smallest allocation |
| `SWEEP_MIN_INTERVAL_SECONDS` | 15 | expire-on-read throttle |
| `VOLUNTEER_NO_SHOW_LIMIT` | 3 | no-shows allowed before a rider cannot claim |
| `RIDER_MAX_ORGANISATIONS` | 3 | organisations a rider can apply to or belong to at once |
| `RIDER_PRIORITY_MINUTES` | 15 | a new task is reserved for riders of its donor / NGO (if one is on duty) |
| `RIDER_MAX_ACTIVE_TASKS` | 2 | single tasks a rider can hold at once |
| `RIDER_LATE_UNCLAIM_MINUTES` | 10 | releasing this close to the claim deadline counts as a no-show |
| `RIDER_APPLICATION_EXPIRY_DAYS`, `RIDER_REAPPLY_DAYS` | 7, 7 | unanswered applications expire; cooldown after a rejection or removal |
| `RIDER_RATING_WINDOW_HOURS` | 48 | time to rate a delivery |
| `RIDER_MIN_RATINGS`, `RIDER_LOW_RATING` | 5, 3 | ratings needed before an average is shown; warning line |
| `NEAR_EXPIRY_HOURS`, `NEAR_EXPIRY_RADIUS_KM` | 2, 5 | near-expiry alert and `nearExpiry` flag; also the matching engine |
| `AVERAGE_SPEED_KMH` | 25 | pooled-trip time estimates; also the matching engine |
| `WEIGHT_*` | 30/25/20/15/10 | matching engine (Member 2) |

## Demo data and accounts (after `npm run seed` or `npm run demo:reset -- --yes`)

The seed fills the database with a realistic Islamabad and Rawalpindi dataset:
- 40 restaurants: **35 desi restaurants** (20 in Islamabad, 15 in Rawalpindi: Saddar, Kartarpura, Satellite Town, Stadium Road, PWD, Bahria Town) plus 4 bakeries and KFC. 38 verified; 2 pending, one of them, Haleem Ghar, with an **expired licence** so the admin cannot approve it
- 27 marquees / caterers (24 verified): hotels and venues, real marquees in **E-11** (Monal, Aura Grande, Taj, Margalla Grande, Paradise), on the **Islamabad Expressway** (Fortress, Empire, Montreal, Royal) and in **Bahria Town** (Rubaish), plus generic invented names in Bahria Town, Bahria Enclave, **DHA Phase 2**, G-13 and I-9
- every donor business has a fictional food licence (`IFA-DEMO-R001`... for restaurants, `IFA-DEMO-M001`... for marquees / caterers), valid for a year
- 27 NGOs (25 verified) with a type and beneficiaries (food kitchens, shelters, orphanages, old-age homes), covering the sectors plus Bahria, DHA and the Expressway; 22 of the verified ones opted in to the public NGO directory (Akhuwat, Red Crescent and Barkat Street Kitchen did not, to show the opt-in rule), each with a fictional public contact number
- 25 **Food Riders** (no household accounts: households use the NGO directory) in Islamabad and Rawalpindi, with vehicles from bicycles to cars, working hours, fake CNICs (starting 99999) and emergency contacts. 22 are verified, each riding for 1 to 3 organisations (47 approved memberships, including marquee riders in E-11, DHA, Bahria and on the Expressway); 4 pending applications (Saim Javed to Savour Foods and Edhi, Ibrahim Malik to Dilli Darwaza, Alishba Noor to Akhuwat); Alishba was rejected by Rizq (cooldown); Danish Raza is **suspended** by Cheema & Chattha but still rides for SOS Village; Kiran Shah is **blocked** by an admin; Zain Ul Abideen is on a final warning (2 no-shows)
- about 100 ratings from the past deliveries (Sana Javaid has the Top rated badge)
- 14 food categories: cooked meals, rice and biryani, bread and bakery, dairy, fruit and vegetables, sweets and desserts, packaged food, fast food, barbecue and kababs, lentils and vegetable dishes, nihari and haleem (id 11, renamed from "Pizza and pasta" because all restaurants are desi), salads and raita, breakfast items, drinks and juices
- menus: every restaurant has 4 to 5 items for its style (desi, biryani and pulao, BBQ and karahi, nashta and nihari, Afghani, bakery, fast food); every marquee / caterer has a 9-item wedding menu (biryani, qorma, tikka and kababs, naan, sabzi, salad and raita, zarda and kheer, fruit, drinks)
- 44 days of restaurant food records (about 7,300 rows). The last 30 days also store the **forecast that was shown** (`forecastShown`, Member 2's weekday formula over the earlier records), so the impact chart has a Prevented value from its first day. A restaurant cooks what it planned unless it gets a HIGH surplus warning (plan 20%+ above the forecast) and follows it (7 times in 10); only those days earn Prevented credit (about 1,300 records, roughly 4 to 5% of planned food)
- 16 events (7 finished, 1 confirmed, 8 upcoming) at hotels and marquees in E-11, on the Expressway, in Bahria Town, DHA and Shakarparian; four events that finished today (two in DHA, two weddings in E-11) have their leftovers listed as event listings
- 7 ready-to-claim **pooled trips** (`GET /api/tasks/trips`), every offer already accepted, each with different dishes from different kitchens: Rizq (Savour pulao + Kabul Kabuli pulao + Student Biryani, 80 servings), Edhi (Usmania karahi + Bundu Khan tikka + Des Pardes daal chawal, 85), SOS Children's Village (Tehzeeb + Rahat Bakers, 60), Akhuwat (Karachi Naseeb biryani in Islamabad + Savour pulao kabab in Rawalpindi, 30), and two **marquee pools**: DHA Welfare Dastarkhwan (two DHA event leftovers, 50) and Saylani (two E-11 weddings tonight, Margalla Grande biryani + Monal Marquee pulao, 150), plus one **full-meal trip**: Chhipa I-9 shelter (Karachi Naseeb biryani + Habibi tikka and kababs + Tandoori naan: 3 categories, 3 requests, 85 servings)
- 2 weeks of past rescues (30 delivered, 3 failed, 2 expired)
- 22 open listings (one near expiry; including Rawalpindi, Bahria Town, DHA and 4 event listings) and 14 open NGO requests

> **Academic demo data.** Organisation names are real Islamabad restaurants, hotels and NGOs, used only to make this university project demo realistic. None of them is affiliated with FoodRescue, and every listing, request and rescue is simulated. Locations are approximate (sector or market level). A few organisations have generic invented names (marked in the seed file) placed in real areas. All people, licence numbers and phone numbers (including the NGO numbers in the directory) are fictional, not the real organisations' details. The full list is in `backend/prisma/seed-data/islamabad.js`.

Every account uses the password `Password123`.

| Email | Role | Belongs to |
|---|---|---|
| admin@foodrescue.test | ADMIN | |
| restaurant@foodrescue.test | DONOR (restaurant, verified) | Savour Foods, Blue Area |
| events@foodrescue.test | DONOR (marquee / caterer, verified) | Serena Hotel Islamabad |
| caterer@foodrescue.test | DONOR (marquee / caterer, verified) | Park Road Banquet Hall, Park Road |
| ngo@foodrescue.test | NGO (verified) | Rizq |
| ngo2@foodrescue.test | NGO (verified) | Robin Hood Army Islamabad |
| ngo-pending@foodrescue.test | NGO (pending) | Al-Khidmat Foundation Islamabad |
| volunteer@foodrescue.test | Food Rider (car, 200 servings, any area, on duty) for Rizq, Savour Foods and Edhi | Hassan Raza |
| volunteer2@foodrescue.test | Food Rider (rickshaw, 120, F-7, on duty) for Robin Hood Army and Kabul Restaurant | Areeba Khan |
| volunteer-pending@foodrescue.test | Food Rider, pending: applied to Savour Foods (`restaurant@`) and Edhi | Saim Javed |

Every other organisation and rider also has a login, `<slug>@foodrescue.test`, for example `kabul-restaurant@`, `edhi-foundation@`, `islamabad-club@` or `maryam-tahir@`. Run `GET /admin/users` to see them all.
