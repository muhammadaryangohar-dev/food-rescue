# FoodRescue front-end

React (Vite), Tailwind CSS, React Router, Fetch, Recharts and Leaflet. It talks to the API in `../backend` and changes nothing there.

## Run it

```bash
# terminal 1
cd backend
npm run dev            # http://localhost:5000/api (needs backend/.env)

# terminal 2
cd frontend
npm install
copy .env.example .env # optional: the default is already http://localhost:5000/api
npm run dev            # http://localhost:5173
```

Keep port 5173: the back-end's CORS rule (`CLIENT_URL`) allows that origin.

`backend/.env` points at the **shared** database, so anything you create in the app is visible to the whole team. Demo accounts are listed in [docs/api/README.md](../docs/api/README.md).

| Command | What it does |
|---|---|
| `npm run build` | Production build into `dist/` |
| `npm test` | API contract tests. No database needed. Run `npm install` and `npx prisma generate` in `backend/` first |

On Windows, if `npm test` says "Vitest failed to find the runner", the terminal's path starts with a lowercase `c:`. Run `cd C:\...\food-rescue\frontend` with a capital `C`.

## "Something went wrong on the server"

If Food Riders (or other rider features) show this, the back-end's Prisma client is older than the schema. Stop the back-end (Ctrl + C), then:

```bash
cd backend
npx prisma generate
npm run dev
```

This rebuilds local files only; it does not touch the database. If you see `EPERM`, the server is still running.

## Screens for the 2026-12-13 rules

| Who | What changed |
|---|---|
| Sign-up | Restaurants and marquees: city, authority (IFA / PFA), owner name and CNIC, certificate upload (read automatically). Riders: driving licence, vehicle registration, CNIC picture and face photo; vehicles are motorbike, car or pickup |
| Log in | One tab per role (`portal`); what you typed stays after an error |
| Profile | Documents section (upload, open), Vehicles section for riders (add, switch, remove, papers) |
| Rider | Status card (admin check, NGOs, missing documents, next step), "My NGOs" page with "Already applied", live location while on duty, tasks too big for the vehicle are marked, "I have arrived" buttons, pickup code on the rider's screen, counts with reasons, give back a task with a reason, earnings |
| Restaurant | "Handovers": enter the code the collector shows, plus its own count; restaurant categories only |
| NGO | Delivery code appears when the rider arrives; "how many arrived" count; Food Riders approval with documents, CNIC/face check and responsibility terms; reason dropdowns; Rider pay page; Restaurants page |
| Marquee | Event type dropdown with a suggested traditional menu; event food categories |
| Admin | Approvals newest first with licence problems, certificate scan, documents, licence correction, block / unblock, reason codes, rider check and details popup |
| Planner | Forecast factors (weekend, season, busy days, bakery) and a "busy and quiet days" list |
| Home | Registered restaurants and marquees ("their leftover food is going to people in need") |

Shared pieces: `components/domain/Documents.jsx` (file upload, document list, reason dropdown) and the new `ArrivedButton` / `CodeEntry` modes in `components/domain/Handover.jsx`.

## Layout

```
src/
  api/          client.js (fetch, token, errors) and index.js (every endpoint, by module)
  context/      AuthContext (JWT session), ToastContext (messages, useAction)
  hooks/        useApi (loading, error, polling), useNow, useTitle
  lib/          constants (backend enums), format (Pakistan time), payloads (request bodies), routes
  components/   ui/ (shared controls) and domain/ (handover trail, codes, map, charts, offers...)
  layouts/      public site, dashboard sidebar, mobile-first rider shell
  pages/        public, auth, donor (restaurant + caterer), ngo, volunteer, admin, shared
tests/          contract.test.js
```

Areas by role: `/restaurant`, `/caterer`, `/ngo`, `/rider` (role `VOLUNTEER`) and `/admin`. The route guard is for convenience only; the API enforces permissions.

## Design system

Tokens and component classes are in [src/index.css](src/index.css). Landing-page motion is in `pages/public/home.css` and the sign-in card in `pages/auth/auth.css`.

- **Logo:** `components/Brand.jsx`, redrawn as vectors from the team's artwork (`light` for dark backgrounds). `public/favicon.svg` uses the same mark.
- **Colours:** pure white ground; green `#2F5C45`, logo dark green `#1C322D` (sidebar, dark sections), orange `#E8803F`, pale sage `#F3F6F1`, leaf `#A9CD80` for hand-drawn accents. Orange is a fill with dark text; use `clay-ink` for orange text.
- **Type:** Plus Jakarta Sans (headings and wordmark), DM Sans (everything else), IBM Plex Mono (handover codes and setting keys). Fonts are bundled.
- **Shapes:** pill buttons, rounded panels, and circle (`crop-plate`) and arch (`crop-arch`) photo crops.
- **Dashboard signature:** the handover trail (`JourneyTrail`), which shows where each batch of food is.
- **Signed-in screens** are quieter than the public site: the `.app` block at the end of `index.css` tightens corners, softens tags and sets one emerald accent (pale sage sidebar). Keep colour restrained: no tinted tiles or coloured icon chips. Change dashboard looks there, not in the global tokens.
- **Dashboard layout:** build pages from `components/ui/dashboard.jsx`: `Welcome` (home banner), `Figures` (stat tiles), `Board` (titled card), `Columns` (main plus side column), `Shortcuts`. Lists of food in transit use `HandoverRow`; filter bars use the `.toolbar` class.
- **Sign in / sign up:** `/login` and `/register` share one element (`AuthStage`) so the green panel can slide between them.
- **Chart colours:** Rescued `#16805A`, Prevented `#C9782F`, Lost `#8E3B6E`. Each also has its own line style and a table view.

## Rules to keep when editing

- Add request bodies to `lib/payloads.js` and a case to `tests/contract.test.js`.
- Show the API's `error.message`. Business-rule codes such as `RESERVED_FOR_ORG_RIDERS`, `DAILY_CAPACITY` and `TRIP_CHANGED` arrive in `error.details.code`, not `error.code`.
- Times are entered and shown in Pakistan time.
- Never show a pickup or delivery code the API did not send to this user.

## Limits that come from the back-end

- Donors see offers on their food but not NGO requests, and cannot accept or reject.
- NGOs cannot reserve a particular listing. They post a request and matching makes offers.
- Lists have no server-side paging (up to 200 rows; 50 notifications). Paging happens in the browser.
- Updates arrive by polling; there is no push.
- Areas are read-only. Categories can be added and edited, not deleted.
- There is no password reset or email verification.
- There is no public statistics endpoint, so the public site shows no figures.

## Not built

Admin screens for browsing other businesses' events and daily food records. The API allows admins to read them.

## Photographs

The photos in `src/assets/photos` are the team's supplied images. **Check that you have the right to use each one** before deploying publicly; some look like stock or social-media images. Replace any you cannot clear.

## Deploying (Vercel)

Set `VITE_API_URL` to the deployed API (ending `/api`), set the back-end's `CLIENT_URL` to the front-end's address, and send every path to `index.html` (a single-page-app rewrite).


## Design system, languages and themes (2026-12-20)
- **One design system for every page** (`src/index.css`): the FoodRescue greens and the logo orange, Plus Jakarta Sans / DM Sans , one radius scale, one card (`.panel`, `.panel-link` lifts on hover) and one button style. Motion: `.page-enter`, `.stagger`, `.fade-in`, `.pop-in`, `.skeleton`, dialog and progress transitions; all reduced when the device asks for less motion.
- **Dark mode**: a switch in every top bar (`components/ui/Preferences.jsx`, `context/PreferencesContext.jsx`, kept in the browser). English only: Urdu was added and then removed on 2026-12-20; screens still call `t('text', { n })`, which fills in the `{slots}`.
- **Shared parts:** `Figures` count up, `Loading` shows skeletons, `EmptyState` takes `tips`, `ProgressSteps` and `TaskProgress` show where a delivery is, `useApi` also refreshes when you come back to the tab.
- **New pages:** public `/partners` (Food Rescue Partners), rider `/rider/earnings`, admin command centre (live map, alerts) as the admin home. Restaurant, marquee and NGO dashboards redesigned (cook-this-much cards, live arrival times, rider pay).

### Design v2 (2026-12-20)
White cards on a tinted workspace; every portal home opens with a deep-green `Welcome` banner (slowly drifting light); `Figures` are stat cards with coloured icon badges; `Board`, `PageHeader` and charts take an icon; `Shortcuts` are tiles; documents show as picture tiles; `LiveTicker` (`components/domain/LiveTicker.jsx`) scrolls the latest delivered rescues on the home page, Partners page and each portal home. Rider sign-up asks for all documents together, including the vehicle papers.
