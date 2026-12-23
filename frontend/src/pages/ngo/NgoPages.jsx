// NGO screens: overview, food discovery, requests ("why wasn't I matched?") and deliveries.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity, Bike, CalendarClock, ClipboardList, Clock3, Gauge, HandHeart, Info, ListChecks, MapPin, PackageSearch, Pencil, Plus, Route, Search, Soup, Store, Trophy, Truck, UtensilsCrossed, Wallet,
} from 'lucide-react';
import { allocationApi, insightApi, listingApi, publicApi, reliabilityApi, requestApi, riderApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { changedFields, requestBody } from '../../lib/payloads.js';
import { dateTime, fromLocalInput, num, servings, toLocalInput } from '../../lib/format.js';
import { NGO_TYPE_LABEL } from '../../lib/constants.js';
import { OWED_STATES, PAY_STATE, groupRides } from '../../lib/pay.js';
import { isWhole } from '../../lib/validate.js';
import {
  Async, Button, ButtonLink, ConfirmDialog, DataTable, EmptyState, Facts, Field, FormError, Input, Modal, Notice, PageHeader, Panel,
  Figures, QuantityBar, SearchInput, Select, Skeleton, Status, Tabs, Tag, Textarea, Urgency, Pagination, usePages, cx,
} from '../../components/ui/index.jsx';
import { Board, BoardEmpty, BoardLink, Columns, QuietRow, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';
import { CommandBanner, Glance } from '../admin/CommandCentre.jsx';
import { HandoverRow } from '../../components/domain/Handover.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { OfferActions } from '../../components/domain/Offers.jsx';
import { Deadline, FromEvent, Reliability, ScoreBreakdown, VerificationNotice, useCategories } from '../../components/domain/Common.jsx';
import { LiveEta, MAX_LIVE_ETAS, MiniProgress, RankBadge, RiderPayBoard, hasLiveRider, useUnpaidRides } from './NgoWidgets.jsx';
import { FilterBar, FormSection, HeroStats, SectionTitle } from './NgoKit.jsx';

const MAX_SERVINGS = 100000;

// English with {slots} filled in: the default when no translator is passed
const plain = (text, vars) => (vars ? Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), text) : text);

/** The servings field of a request: empty, decimal and out-of-range values get their own message. */
function quantityProblem(value, min, capacity, t = plain) {
  if (String(value ?? '').trim() === '') return t('Enter the number of servings');
  if (!Number.isInteger(Number(value))) return t('Enter a whole number of servings');
  if (Number(value) < min) return min > 1 ? t('At least {n} servings: that much is already offered or delivered', { n: min }) : t('Request at least 1 serving');
  if (capacity && Number(value) > capacity) return t('Request cannot exceed your daily capacity of {n} servings', { n: capacity });
  if (!isWhole(value, min, MAX_SERVINGS)) return t('At most {n} servings', { n: MAX_SERVINGS });
  return null;
}

const requestParts = (q, t = (s) => s) => [
  { label: t('delivered'), value: q.delivered, className: 'bg-green' },
  { label: t('offered or coming'), value: q.inProgress, className: 'bg-clay' },
  { label: t('still needed'), value: q.remainingNeed, className: 'bg-sand-deep' },
];

// ---------------------------------------------------------------- overview

/** Rider line for a delivery: who is bringing it. */
const collectorLine = (x, t) => (x.collectorType === 'NGO' ? t('Your team is collecting') : x.volunteer ? `${t('Rider')}: ${x.volunteer.name}${x.volunteer.phone ? `, ${x.volunteer.phone}` : ''}` : t('Waiting for a Food Rider'));

/**
 * Deliveries grouped for display: the stops of one pooled trip (same tripKey) become one group,
 * every other delivery is a group of its own. Keeps the order of the first stop of each group.
 */
function groupTrips(tasks) {
  const groups = [];
  const byKey = new Map();
  for (const x of tasks) {
    if (x.tripKey && byKey.has(x.tripKey)) { byKey.get(x.tripKey).push(x); continue; }
    const g = [x];
    if (x.tripKey) byKey.set(x.tripKey, g);
    groups.push(g);
  }
  return groups;
}

/**
 * A pooled trip in one card: one rider, one delivery code for every stop, and each kitchen's
 * food listed underneath (the NGO still counts each kitchen's food on its own task page).
 */
function TripCard({ stops, live }) {
  const t = useT();
  const first = stops[0];
  const total = stops.reduce((n, x) => n + x.allocation.quantity, 0);
  const code = stops.map((x) => x.codes?.deliveryCode).find(Boolean);
  const arrived = stops.some((x) => x.handoverStep === 'AT_NGO');
  const kitchens = new Set(stops.map((x) => x.allocation.listing.organisation?.name ?? x.id)).size;
  return (
    <li className="@container">
      <div className="bg-sand/40 border-green/30 m-3 overflow-hidden rounded-xl border">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-4">
          <p className="w-12 shrink-0 self-start pt-0.5 text-center">
            <span className="font-display block text-[1.45rem] leading-none font-semibold tabular-nums">{total}</span>
            <span className="text-ink-soft text-[0.68rem]">{t('servings')}</span>
          </p>
          <div className="min-w-0 flex-1 basis-40">
            <h3 className="flex items-center gap-2 text-[0.93rem] leading-snug"><span className="icon-chip sm" data-tone="green"><Route size={14} aria-hidden /></span>{t('Pooled trip from {n} kitchens', { n: kitchens })}</h3>
            <p className="text-ink-soft mt-1 text-[0.79rem]">{collectorLine(first, t)}</p>
            <div className="mt-2"><JourneyTrail compact status={first.allocation.status} task={first} /></div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <Status value={first.status} label={first.status === 'OPEN' ? t('No rider yet') : undefined} />
              <Urgency hoursLeft={Math.min(...stops.map((x) => x.hoursLeft ?? Infinity))} nearExpiry={stops.some((x) => x.nearExpiry)} />
              {arrived ? <Tag tone="warn">{t('Rider is here: read the code')}</Tag> : live.has(first.id) && <LiveEta taskId={first.id} />}
            </div>
          </div>
          {code && (
            <div className="code-surface rounded-md border px-3.5 py-1.5 text-center">
              <p className="text-ink-soft text-[0.68rem] font-medium">{t('One delivery code for all {n} stops', { n: stops.length })}</p>
              <p className="font-mono text-[1.2rem] font-semibold tracking-[0.18em]" aria-label={code.split('').join(' ')}>{code}</p>
            </div>
          )}
        </div>
        <ul className="divide-line border-line divide-y border-t">
          {stops.map((x) => (
            <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5">
              <span className="w-12 shrink-0 text-center text-[0.95rem] font-semibold tabular-nums">{x.allocation.quantity}</span>
              <span className="min-w-0 flex-1 text-[0.86rem]"><strong>{x.allocation.listing.description}</strong> <span className="text-ink-soft">{t('from {name}', { name: x.allocation.listing.organisation?.name ?? '-' })}</span></span>
              <Link className="text-green hover:text-green-deep text-[0.8rem] font-semibold whitespace-nowrap hover:underline" to={`/ngo/tasks/${x.id}`}>{t('Track')}</Link>
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

/**
 * Deliveries coming in, a pooled trip as one card. The first `liveLimit` with a rider on the road
 * show a live arrival time; `limit` caps the number of cards (a trip counts once).
 */
function IncomingList({ tasks, liveLimit = 0, limit = Infinity }) {
  const t = useT();
  const groups = groupTrips(tasks).slice(0, limit);
  const live = new Set(groups.map((g) => g[0]).filter(hasLiveRider).slice(0, liveLimit).map((x) => x.id));
  return (
    <ul className="divide-line stagger divide-y">
      {groups.map((g) => (g.length > 1 ? <TripCard key={`trip-${g[0].tripKey}`} stops={g} live={live} /> : (
        <HandoverRow
          key={g[0].id}
          quantity={g[0].allocation.quantity}
          title={t('From {name}', { name: g[0].allocation.listing.organisation?.name ?? '-' })}
          subtitle={g[0].allocation.listing.description}
          meta={collectorLine(g[0], t)}
          trail={<JourneyTrail compact status={g[0].allocation.status} task={g[0]} />}
          code={g[0].codes.deliveryCode}
          kind="delivery"
          to={`/ngo/tasks/${g[0].id}`}
          linkLabel={g[0].collectorType === 'NGO' ? t('Collect and enter codes') : t('Track delivery')}
        >
          <Status value={g[0].status} label={g[0].status === 'OPEN' ? t('No rider yet') : undefined} />
          <Urgency hoursLeft={g[0].hoursLeft} nearExpiry={g[0].nearExpiry} />
          {g[0].handoverStep === 'AT_NGO' ? <Tag tone="warn">{t('Rider is here: read the code')}</Tag> : live.has(g[0].id) && <LiveEta taskId={g[0].id} />}
        </HandoverRow>
      )))}
    </ul>
  );
}

const incoming = (tasks) => tasks.filter((x) => ['OPEN', 'CLAIMED', 'PICKED_UP', 'LOCKED'].includes(x.status));

function CodeHint() {
  const t = useT();
  return <p className="border-line text-ink-soft border-t px-4 py-2.5 text-[0.82rem] sm:px-5">{t('A delivery code appears when the rider presses "I have arrived" at your door. Read it to them after checking the food; it lasts 10 minutes.')}</p>;
}

/** Placeholder rows while deliveries or offers load. */
function RowsSkeleton({ rows = 3, label }) {
  return (
    <div className="divide-line divide-y" role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4" style={{ opacity: 1 - i * 0.22 }}>
          <Skeleton className="size-11 !rounded-full" />
          <div className="grid flex-1 gap-2"><Skeleton className="h-4 w-3/5" /><Skeleton className="h-3 w-2/5" /></div>
          <Skeleton className="h-9 w-24" />
        </div>
      ))}
    </div>
  );
}

/** The card beside the banner: the reliability score, the level and what it is made of. */
function ReliabilityCard({ data }) {
  const t = useT();
  return (
    <Board icon={Gauge} tone="violet" title={t('Reliability')} description={t('How often you answer offers in time')} className="h-full">
      {!data ? <Skeleton className="h-24 w-full" /> : (
        <div className="flex h-full flex-col justify-center">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-display text-[2.6rem] leading-none font-semibold tabular-nums">{data.score ?? t('New')}{data.score !== null && <span className="text-ink-soft text-lg font-medium"> / 100</span>}</p>
            <Status value={data.level} />
          </div>
          {data.score !== null && <div className="bg-sand-deep/60 mt-3 h-2 overflow-hidden rounded-full" role="img" aria-label={`${data.score} / 100`}><span className="bg-green block h-full rounded-full" style={{ width: `${Math.max(2, data.score)}%` }} /></div>}
          <p className="text-ink-soft mt-3 text-[0.85rem]">{data.explanation}</p>
        </div>
      )}
    </Board>
  );
}

export function NgoOverview() {
  useTitle('Overview');
  const t = useT();
  const { user } = useAuth();
  const offers = useApi(() => allocationApi.list({ status: 'PROPOSED' }), [], { poll: 20_000 });
  const tasks = useApi(() => taskApi.mine(), [], { poll: 30_000 });
  const requests = useApi(() => requestApi.list({ status: 'OPEN' }), [], { poll: 45_000 });
  const reliability = useApi(() => reliabilityApi.mine(), []);
  const week = useApi(() => insightApi.impact({ scope: 'mine', days: 7 }), []);
  const pay = useUnpaidRides();
  const org = user.organisation;
  const score = reliability.data;
  const toAnswer = offers.data?.length;
  const payDue = pay.data ? (pay.data.rides.length > 0 ? 1 : 0) : undefined;
  const needsYou = toAnswer !== undefined && payDue !== undefined ? toAnswer + payDue : undefined;

  return (
    <>
      <div className="@container mb-6">
        <div className="grid gap-5 @5xl:grid-cols-[minmax(0,1fr)_21rem]">
          <CommandBanner
            className="!mb-0"
            hello={`${t(greeting())}, ${user.name.split(' ')[0]}`}
            kicker={t("What's coming your way")}
            statement={needsYou === undefined ? t('Gathering the latest') : needsYou === 0 ? t('All clear. Nothing is waiting on you.') : `${needsYou} ${needsYou === 1 ? t('thing needs') : t('things need')} ${t('you right now.')}`}
            action={user.verified && <ButtonLink to="/ngo/requests/new" variant="accent"><Plus size={16} aria-hidden />{t('Request food')}</ButtonLink>}
            figures={[
              { label: t('Open requests'), value: requests.data?.length },
              { label: t('Servings a day'), value: org.dailyCapacity ?? undefined },
              { label: t('Deliveries, 7 days'), value: week.data ? week.data.totals.deliveries : undefined },
              { label: t('Offers to answer'), value: toAnswer },
            ]}
            label={t('Right now')}
            side={false} />
          <ReliabilityCard data={score} />
        </div>
      </div>
      <VerificationNotice />

      <Glance title={t('Last 7 days')} items={[
        { label: t('People fed, 7 days'), value: week.data ? num(week.data.totals.rescued) : '-', note: t('servings received (one serving feeds one person)') },
        { label: t('Food coming'), value: tasks.data ? incoming(tasks.data).length : '-', note: t('deliveries in progress') },
        { label: t('Rider pay due'), value: pay.data ? `Rs ${num(pay.data.unpaidRs)}` : '-', note: pay.data ? t('{n} ride(s) to pay', { n: pay.data.rides.length }) : '' },
      ]} />

      <Columns aside={(
        <>
          <Shortcuts title={t('Quick actions')} items={[
            user.verified && { to: '/ngo/requests/new', icon: Plus, label: t('Request food'), hint: t('Matching looks for it straight away'), tone: 'clay' },
            { to: '/ngo/food', icon: PackageSearch, label: t('Available food'), hint: t('See open surplus'), tone: 'green' },
            { to: '/ngo/restaurants', icon: Store, label: t('Donating restaurants and marquees'), hint: t('Who gives the most food'), tone: 'blue' },
            { to: '/ngo/riders', icon: Bike, label: t('Food Riders'), hint: t('Applications and your team'), tone: 'violet' },
            { to: '/ngo/impact', icon: Activity, label: t('Impact and fairness'), hint: t('What you have received'), tone: 'green' },
          ]} />
          <RiderPayBoard query={pay} />
        </>
      )}>
        <Board title={t('Waiting for your answer')} description={t('Offers expire if nobody answers, and ignored offers lower your reliability score.')} icon={ListChecks} tone="clay" pad={false} action={<BoardLink to="/ngo/offers">{t('All offers')}</BoardLink>}>
          {offers.loading ? <RowsSkeleton label={t('Loading')} /> : (
            <Async query={offers}>
              {(list) => (list.length === 0 ? <QuietRow icon={ListChecks} title={t('No offers to answer')}>{t('New offers appear here as soon as food matches one of your requests.')}</QuietRow> : (
                <ul className="divide-line stagger divide-y">
                  {list.map((a) => (
                    <li key={a.id} className="px-4 py-4 sm:px-5">
                      <div className="flex flex-wrap items-center justify-between gap-4">
                        <div className="flex min-w-0 flex-1 basis-60 items-start gap-3">
                          <span className="icon-chip max-sm:hidden" data-tone="clay"><Soup size={18} aria-hidden /></span>
                          <div className="min-w-0">
                            <h3 className="text-[0.98rem]">{t('{n} of {food}', { n: servings(a.quantity), food: a.listing.category?.name?.toLowerCase() ?? '' })}</h3>
                            <p className="text-sm">{a.listing.description}</p>
                            <p className="text-ink-soft mt-0.5 text-[0.82rem]">{t('From {name}, {area} · safe until {when}', { name: a.listing.organisation?.name ?? '-', area: a.listing.area, when: dateTime(a.listing.safeUntil) })}</p>
                            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"><Deadline at={a.responseDeadline} prefix={`${t('Answer')} `} /><span className="text-ink-soft" aria-hidden>·</span><Link className="link" to={`/ngo/offers/${a.id}`}>{t('Why was this matched?')}</Link></p>
                          </div>
                        </div>
                        <OfferActions allocation={a} role="NGO" onDone={async () => { await offers.reload(); await tasks.reload(); }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ))}
            </Async>
          )}
        </Board>

        <Board title={t('Incoming food')} description={t('Arrival times refresh every 20 seconds while a rider is on the road.')} icon={Truck} tone="blue" pad={false} action={<BoardLink to="/ngo/deliveries">{t('All deliveries')}</BoardLink>}>
          {tasks.loading ? <RowsSkeleton label={t('Loading deliveries')} /> : (
            <Async query={tasks}>
              {(all) => (incoming(all).length ? <><IncomingList tasks={incoming(all)} limit={4} liveLimit={MAX_LIVE_ETAS} /><CodeHint /></> : <QuietRow icon={Truck} title={t('Nothing on its way')}>{t('Accepted offers appear here with a live arrival time and the delivery code.')}</QuietRow>)}
            </Async>
          )}
        </Board>

        <Board title={t('Open requests')} icon={ClipboardList} tone="violet" pad={false} action={<BoardLink to="/ngo/requests">{t('All')}</BoardLink>}>
          {requests.loading ? <RowsSkeleton rows={2} label={t('Loading')} /> : (
            <Async query={requests}>
              {(list) => (list.length === 0 ? <QuietRow icon={ClipboardList} title={t('No open requests')} action={user.verified && <ButtonLink to="/ngo/requests/new" size="sm">{t('Request food')}</ButtonLink>}>{t('Ask for food so matching can find it for you.')}</QuietRow> : (
                <ul className="divide-line stagger divide-y">
                  {list.slice(0, 4).map((r) => (
                    <li key={r.id} className="px-4 py-3.5 sm:px-5">
                      <p><Link className="link text-[0.93rem]" to={`/ngo/requests/${r.id}`}>{r.requestedQuantity} × {r.category.name}</Link></p>
                      <p className="text-ink-soft mb-2 text-[0.8rem]">{t('by {when}', { when: dateTime(r.requiredBy) })}</p>
                      <QuantityBar label={r.category.name} total={r.requestedQuantity} parts={requestParts(r.quantities, t)} />
                    </li>
                  ))}
                </ul>
              ))}
            </Async>
          )}
        </Board>
      </Columns>
    </>
  );
}

// ---------------------------------------------------------------- discovery

function FoodList({ listings }) {
  const t = useT();
  const { slice, ...paging } = usePages(listings, 12);
  return (
    <>
      <ul className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {slice.map((l) => (
          <li key={l.id}>
            <Link to={`/ngo/food/${l.id}`} className={cx('panel group flex h-full flex-col gap-3 p-4 sm:p-5', l.nearExpiry && 'border-danger/40')}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="icon-chip sm" data-tone={l.nearExpiry ? 'red' : 'green'}><UtensilsCrossed size={15} aria-hidden /></span>
                  <div className="min-w-0">
                    <p className="font-display group-hover:text-green line-clamp-2 text-[1rem] font-semibold transition-colors">{l.description}</p>
                    <p className="text-ink-soft truncate text-[0.82rem]">{l.category.name}</p>
                  </div>
                </div>
                <p className="bg-green-soft text-green-deep shrink-0 rounded-xl px-2.5 py-1.5 text-center">
                  <span className="font-display block text-xl leading-none font-semibold tabular-nums">{l.quantities.remaining}</span>
                  <span className="text-[0.68rem] font-semibold">{t('servings free')}</span>
                </p>
              </div>
              <p className="text-ink-soft flex items-center gap-1.5 text-[0.82rem]"><Store size={14} aria-hidden /><span className="truncate">{l.donorName}</span><span aria-hidden>·</span><MapPin size={14} aria-hidden /><span className="truncate">{l.area}</span></p>
              <div className="border-line mt-auto flex flex-wrap items-center gap-2 border-t pt-3">
                <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} /><FromEvent listing={l} />
                <span className="text-ink-soft ml-auto inline-flex items-center gap-1 text-[0.78rem]"><Clock3 size={13} aria-hidden />{t('Collect by {when}', { when: dateTime(l.collectionDeadline) })}</span>
              </div>
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-4"><Pagination {...paging} onChange={paging.setPage} /></div>
    </>
  );
}

export function Discover() {
  useTitle('Available food');
  const t = useT();
  const [params, setParams] = useSearchParams();
  const categoryId = params.get('category') ?? '';
  const [area, setArea] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('list');
  const categories = useCategories();
  const query = useApi(() => listingApi.list({ categoryId }), [categoryId], { poll: 40_000 });

  return (
    <>
      <PageHeader icon={PackageSearch} title={t('Available food')} description={t("Open surplus across the platform. You don't claim a listing directly: request its food type, and matching offers food by freshness, distance, need and fairness.")} />
      <VerificationNotice />
      <Async query={query} loadingLabel={t('Looking for food')}>
        {(listings) => {
          const areas = [...new Set(listings.map((l) => l.area))].sort();
          const needle = search.trim().toLowerCase();
          const rows = listings
            .filter((l) => (!area || l.area === area) && (!needle || `${l.description} ${l.donorName}`.toLowerCase().includes(needle)))
            .sort((a, b) => Number(b.nearExpiry) - Number(a.nearExpiry) || new Date(a.safeUntil) - new Date(b.safeUntil));
          return (
            <>
              <FilterBar>
                <SearchInput value={search} onChange={setSearch} placeholder={t('Search food or donor')} label={t('Search')} />
                <Select className="sm:!w-56" aria-label={t('Category')} value={categoryId} onChange={(e) => setParams(e.target.value ? { category: e.target.value } : {}, { replace: true })} placeholder={t('All categories')} options={(categories.data ?? []).map((c) => [String(c.id), c.name])} />
                <Select className="sm:!w-48" aria-label={t('Area')} value={area} onChange={(e) => setArea(e.target.value)} placeholder={t('All areas')} options={areas.map((a) => [a, a])} />
                <div className="toolbar-end"><Tabs label={t('View')} value={view} onChange={setView} options={[['list', t('List')], ['map', t('Map')]]} /></div>
              </FilterBar>
              {rows.length === 0 ? (
                <EmptyState icon={PackageSearch} title={t('No food matches right now')} action={<ButtonLink to={`/ngo/requests/new${categoryId ? `?category=${categoryId}` : ''}`}>{t('Request this food instead')}</ButtonLink>}
                  tips={[t('New food is listed through the day, most of it after lunch and dinner.'), t('A request keeps looking for you, even while this page is closed.'), (area || needle) && t('Clear the search or the area filter to see more.')].filter(Boolean)}>
                  {t('New food is listed through the day. A request keeps looking for you.')}
                </EmptyState>
              ) : view === 'map' ? (
                <div className="panel fade-in p-3 sm:p-4">
                  <LeafletMap height={460} label={t('Where food is available')} markers={rows.map((l) => ({ lat: l.latitude, lng: l.longitude, label: `${l.quantities.remaining} ${t('servings')}: ${l.description} (${l.area})`, approximate: l.locationHidden, kind: 'pickup' }))} />
                  <p className="text-ink-soft mt-3 flex items-center gap-1.5 px-1 text-sm"><Info size={14} className="shrink-0" aria-hidden />{t('Circles show the area only. Exact addresses appear after you accept an offer.')}</p>
                </div>
              ) : <FoodList key={`${categoryId}${area}${needle}`} listings={rows} />}
            </>
          );
        }}
      </Async>
    </>
  );
}

export function FoodDetail() {
  const { id } = useParams();
  const t = useT();
  useTitle(t('Food details'));
  const { user } = useAuth();
  const query = useApi(() => listingApi.get(id), [id], { poll: 40_000 });
  return (
    <Async query={query}>
      {(l) => (
        <>
          <PageHeader icon={UtensilsCrossed} back={['/ngo/food', t('Available food')]} title={l.description} description={`${l.donorName} · ${l.area}`}
            actions={user.verified && l.status === 'OPEN' && <ButtonLink to={`/ngo/requests/new?category=${l.categoryId}`} variant="accent">{t('Request {food}', { food: l.category.name.toLowerCase() })}</ButtonLink>} />
          <div className="mb-5 flex flex-wrap gap-2"><Status value={l.status} />{l.status === 'OPEN' && <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} />}<FromEvent listing={l} /></div>
          <div className="grid items-stretch gap-5 lg:grid-cols-2">
            <Board title={t('Food details')} icon={Soup}>
              <Facts items={[
                [t('Category'), l.category.name], [t('Servings still free'), l.quantities.remaining], [t('Prepared'), dateTime(l.preparedAt)], [t('Safe until'), dateTime(l.safeUntil)],
                [t('Collect by'), dateTime(l.collectionDeadline)], [t('Dietary information'), l.dietaryInfo], [t('Handling notes'), l.handlingNotes],
                [t('Pickup'), l.locationHidden ? t('{area}. The exact address is shown after you accept an offer.', { area: l.area }) : `${l.address}, ${l.area}`],
              ]} />
              <Notice tone="sand" className="mt-5">{t('A request does not reserve this listing. The matching engine chooses which NGO is offered which food.')}</Notice>
            </Board>
            <Board title={t('Pickup area')} icon={MapPin} tone="blue">
              <LeafletMap markers={[{ lat: l.latitude, lng: l.longitude, label: `${l.donorName}, ${l.area}`, approximate: l.locationHidden, mark: 'P', kind: 'pickup' }]} height={320} label={t('Pickup area')} />
            </Board>
          </div>
          {l.allocations.length > 0 && (
            <SectionTitle icon={ListChecks} tone="clay" title={t('Offered to you')} className="mt-6">
              <DataTable rows={l.allocations} columns={[
                { header: t('Offer'), cell: (a) => <Link className="link" to={`/ngo/offers/${a.id}`}>#{a.id}</Link> },
                { header: t('Servings'), cell: (a) => a.quantity }, { header: t('Status'), cell: (a) => <Status value={a.status} /> },
              ]} />
            </SectionTitle>
          )}
        </>
      )}
    </Async>
  );
}


// ---------------------------------------------------------------- requests

export function Requests() {
  useTitle('Our requests');
  const t = useT();
  const { user } = useAuth();
  const query = useApi(() => requestApi.list(), [], { poll: 40_000 });
  const [tab, setTab] = useState('OPEN');
  return (
    <>
      <PageHeader icon={ClipboardList} title={t('Our requests')} description={t('What you asked for, and how much of it has been found.')} actions={user.verified && <ButtonLink to="/ngo/requests/new"><Plus size={17} aria-hidden />{t('New request')}</ButtonLink>} />
      <VerificationNotice />
      <Async query={query} loadingLabel={t('Loading')}>
        {(all) => {
          const rows = all.filter((r) => tab === 'ALL' || r.status === tab);
          const count = (s) => all.filter((r) => r.status === s).length;
          const open = all.filter((r) => r.status === 'OPEN');
          return (
            <>
              <Figures className="mb-6" items={[
                { label: t('Open requests'), value: open.length, note: t('matching is looking for these'), icon: ClipboardList, chip: 'violet' },
                { label: t('Servings still needed'), value: num(open.reduce((n, r) => n + r.quantities.remainingNeed, 0)), note: t('across open requests'), icon: Search, chip: 'clay' },
                { label: t('Servings delivered'), value: num(all.reduce((n, r) => n + r.quantities.delivered, 0)), note: t('across all requests'), icon: HandHeart, chip: 'green' },
                { label: t('Fulfilled'), value: count('FULFILLED'), note: t('requests fully delivered'), icon: Trophy, chip: 'blue' },
              ]} />
              <div className="mb-4"><Tabs label={t('Filter')} value={tab} onChange={setTab} options={[['OPEN', t('Open'), count('OPEN')], ['FULFILLED', t('Fulfilled'), count('FULFILLED')], ['EXPIRED', t('Expired'), count('EXPIRED')], ['CANCELLED', t('Cancelled'), count('CANCELLED')], ['ALL', t('All'), all.length]]} /></div>
              <DataTable key={tab} rows={rows} empty={(
                <EmptyState icon={ClipboardList} title={t('No requests here')} action={tab === 'OPEN' && user.verified && <ButtonLink to="/ngo/requests/new" size="sm">{t('New request')}</ButtonLink>}
                  tips={tab === 'OPEN' ? [t('A request says what food you need, how much and by when.'), t('Matching offers you food by freshness, distance, need and fairness.')] : undefined} />
              )} columns={[
                { header: t('Food'), cell: (r) => (<><Link className="link font-semibold" to={`/ngo/requests/${r.id}`}>{r.category.name}</Link>{r.notes && <p className="text-ink-soft line-clamp-2 max-w-[40ch] text-sm">{r.notes}</p>}</>) },
                { header: t('Needed by'), cell: (r) => dateTime(r.requiredBy) },
                { header: t('Requested'), align: 'right', cell: (r) => r.requestedQuantity },
                { header: t('Delivered'), align: 'right', cell: (r) => r.quantities.delivered },
                { header: t('Still needed'), align: 'right', cell: (r) => r.quantities.remainingNeed },
                { header: t('Progress'), cell: (r) => <MiniProgress request={r} /> },
                { header: t('Status'), cell: (r) => (<span className="flex flex-wrap gap-1"><Status value={r.status} />{r.status === 'OPEN' && r.reallocationPending && <Tag tone="warn">{t('Looking again')}</Tag>}</span>) },
              ]} />
            </>
          );
        }}
      </Async>
    </>
  );
}


export function NewRequest() {
  const t = useT();
  useTitle(t('Request food'));
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const categories = useCategories();
  const [f, setF] = useState(() => ({ categoryId: params.get('category') ?? '', requestedQuantity: '', requiredBy: toLocalInput(Date.now() + 5 * 3_600_000), notes: '' }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((v) => ({ ...v, [k]: e.target.value })) });
  const capacity = user.organisation.dailyCapacity;

  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (!f.categoryId) found.categoryId = t('Choose a category');
    const quantity = quantityProblem(f.requestedQuantity, 1, capacity, t);
    if (quantity) found.requestedQuantity = quantity;
    if (!fromLocalInput(f.requiredBy) || new Date(fromLocalInput(f.requiredBy)) <= new Date()) found.requiredBy = t('Required-by time must be in the future');
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    run(() => requestApi.create(requestBody(f)), {
      success: t('Request posted. Matching has started.'),
      onDone: (r) => navigate(`/ngo/requests/${r.id}`),
      onError: (err) => { setError(err); setErrors(err.fieldErrors); return true; },
    });
  };

  return (
    <>
      <PageHeader icon={Plus} back={['/ngo/requests', t('Our requests')]} title={t('Request food')} description={t('Your daily capacity is {n} servings. All requests needed on the same day count towards it.', { n: capacity })} />
      <VerificationNotice />
      <Columns aside={(
        <Board title={t('How matching works')} icon={Info} tone="blue">
          <ul className="grid gap-3 text-[0.88rem]">
            {[
              [Soup, t('Choose the type of food and how many servings you need.')],
              [Route, t('Matching offers you food by freshness, distance, need and fairness.')],
              [Clock3, t('Answer each offer before it runs out; a Food Rider then brings it.')],
            ].map(([Icon, text]) => (
              <li key={text} className="flex items-start gap-2.5"><span className="icon-chip sm" data-tone="green"><Icon size={15} aria-hidden /></span><span className="pt-1.5">{text}</span></li>
            ))}
          </ul>
        </Board>
      )}>
        <Board title={t('Your request')} description={t('Matching starts as soon as you post it.')} icon={ClipboardList} tone="violet">
          <form onSubmit={submit} noValidate className="grid gap-6">
            <FormError error={error} />
            <FormSection icon={Soup} title={t('What you need')}>
              <Field label={t('Type of food')} error={errors.categoryId && t(errors.categoryId)} className="sm:col-span-2"><Select {...bind('categoryId')} placeholder={t('Choose one')} options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
              <Field label={t('Servings needed')} hint={capacity ? t('Up to {n} a day', { n: capacity }) : undefined} error={errors.requestedQuantity && t(errors.requestedQuantity)}><Input type="number" min={1} max={capacity || MAX_SERVINGS} step={1} inputMode="numeric" {...bind('requestedQuantity')} /></Field>
              <Field label={t('Needed by')} hint={t('Pakistan time')} error={errors.requiredBy && t(errors.requiredBy)}><Input type="datetime-local" {...bind('requiredBy')} /></Field>
            </FormSection>
            <FormSection icon={Pencil} tone="clay" title={t('Anything else')} description={t('For example: halal only, no spicy food, a gate number.')}>
              <Field label={t('Notes')} optional className="sm:col-span-2"><Textarea {...bind('notes')} maxLength={500} /></Field>
            </FormSection>
            <div className="border-line flex flex-wrap items-center justify-end gap-3 border-t pt-5">
              <ButtonLink to="/ngo/requests" variant="quiet">{t('Go back')}</ButtonLink>
              <Button type="submit" size="lg" loading={!!pending} disabled={!user.verified}>{t('Post request')}</Button>
            </div>
          </form>
        </Board>
      </Columns>
    </>
  );
}

function EditRequest({ request, onClose, onDone }) {
  const t = useT();
  const hasOffers = request.quantities.covered > 0;
  const start = { requestedQuantity: String(request.requestedQuantity), requiredBy: toLocalInput(request.requiredBy), notes: request.notes ?? '' };
  const { user } = useAuth();
  const capacity = user.organisation?.dailyCapacity;
  const min = Math.max(1, request.quantities.covered);
  const [f, setF] = useState(start);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const bind = (k) => ({ value: f[k], onChange: (e) => { setF((v) => ({ ...v, [k]: e.target.value })); setErrors((x) => ({ ...x, [k]: undefined })); } });
  const submit = (e) => {
    e.preventDefault();
    const changes = changedFields(start, f);
    if (!Object.keys(changes).length) return onClose();
    const found = {};
    if ('requestedQuantity' in changes) {
      const quantity = quantityProblem(f.requestedQuantity, min, capacity, t);
      if (quantity) found.requestedQuantity = quantity;
    }
    if ('requiredBy' in changes) {
      const at = fromLocalInput(f.requiredBy);
      if (!at) found.requiredBy = t('Enter the date and time');
      else if (new Date(at) <= new Date()) found.requiredBy = t('Needed-by time must be in the future');
    }
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return undefined;
    if ('requestedQuantity' in changes) changes.requestedQuantity = Number(changes.requestedQuantity);
    if ('requiredBy' in changes) changes.requiredBy = fromLocalInput(changes.requiredBy);
    if ('notes' in changes) changes.notes = changes.notes.trim();
    return run(() => requestApi.update(request.id, changes), { success: t('Request updated.'), onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); setErrors(err.fieldErrors ?? {}); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={t('Edit request')}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        {hasOffers && <Notice tone="warn">{t('This request has offers, so the needed-by time is locked and the quantity cannot drop below {n}.', { n: request.quantities.covered })}</Notice>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Servings needed')} error={errors.requestedQuantity && t(errors.requestedQuantity)}><Input type="number" min={min} max={capacity || MAX_SERVINGS} step={1} inputMode="numeric" {...bind('requestedQuantity')} /></Field>
          <Field label={t('Needed by')} hint={t('Pakistan time')} error={errors.requiredBy && t(errors.requiredBy)}><Input type="datetime-local" {...bind('requiredBy')} disabled={hasOffers} /></Field>
          <Field label={t('Notes')} optional className="sm:col-span-2"><Textarea {...bind('notes')} maxLength={500} /></Field>
        </div>
        <div className="border-line flex flex-wrap justify-end gap-2 border-t pt-4"><Button variant="quiet" onClick={onClose}>{t('Go back')}</Button><Button type="submit" loading={!!pending}>{t('Save changes')}</Button></div>
      </form>
    </Modal>
  );
}

function MatchDecisions({ requestId, base }) {
  const t = useT();
  const query = useApi(() => requestApi.matchDecisions(requestId), [requestId], { poll: 45_000 });
  return (
    <Board title={t("Why wasn't I matched?")} description={t("Every listing the latest matching run looked at for this request, and why it was or wasn't offered.")} icon={Search} tone="blue" pad={false} action={<Button variant="quiet" size="sm" onClick={query.reload}>{t('Refresh')}</Button>}>
      <div className="p-4 sm:p-5">
      <Async query={query} loadingLabel={t('Loading match decisions')}>
        {(data) => (data.decisions.length === 0 ? (
          <EmptyState compact title={t('No matching decisions yet')}>{data.message ?? t('No food of this type was considered in the latest run.')}</EmptyState>
        ) : (
          <>
            <p className="bg-sand mb-4 flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm"><CalendarClock size={16} className="text-green mt-0.5 shrink-0" aria-hidden />{t('Latest run {when}: {considered} considered, {eligible} eligible, {need} servings still needed.', { when: dateTime(data.runAt), considered: data.considered, eligible: data.eligible, need: data.remainingNeed })}</p>
            <ul className="border-line divide-line stagger divide-y overflow-hidden rounded-xl border">
              {data.decisions.map((d) => (
                <li key={d.listing.id} className="p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><p className="font-semibold">{d.listing.description}</p><p className="text-sm text-ink-soft">{d.listing.category} · {d.listing.area} · {t('safe until {when}', { when: dateTime(d.listing.safeUntil) })}</p></div>
                    {/* The badge follows the server's status, so it always agrees with the text (item 26) */}
                    <Status value={d.status ?? (d.offer ? 'OFFERED' : d.eligible ? 'ELIGIBLE' : 'NOT_OFFERED')} />
                  </div>
                  <p className="mt-2">{d.summary}</p>
                  {d.previousOffer && <p className="text-ink-soft text-sm">{t('An earlier offer of this food was {status}.', { status: t(d.previousOffer.status.toLowerCase()) })}</p>}
                  {d.scoreBreakdown && (
                    <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold text-green">{t('Score breakdown')}</summary><div className="mt-3 max-w-md"><ScoreBreakdown breakdown={d.scoreBreakdown} score={d.score} /></div></details>
                  )}
                  {base === '/admin' && <Link className="link mt-1 inline-block text-sm" to={`/admin/listings/${d.listing.id}`}>{t('View listing')}</Link>}
                </li>
              ))}
            </ul>
          </>
        ))}
      </Async>
      </div>
    </Board>
  );
}

export function RequestDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = basePath(user);
  const t = useT();
  useTitle(t('Request #{id}', { id }));
  const query = useApi(() => requestApi.get(id), [id], { poll: 30_000 });
  const [dialog, setDialog] = useState(null);
  const [run, pending] = useAction();
  return (
    <Async query={query} loadingLabel={t('Loading request')}>
      {(r) => (
        <>
          <PageHeader icon={ClipboardList} back={[user.role === 'ADMIN' ? '/admin/monitoring?tab=requests' : '/ngo/requests', t('Requests')]} title={t('{n} servings of {food}', { n: r.requestedQuantity, food: r.category.name.toLowerCase() })} description={`${r.ngo.name} · ${t('needed by {when}', { when: dateTime(r.requiredBy) })}`}
            actions={r.status === 'OPEN' && (<><Button variant="quiet" onClick={() => setDialog('edit')}>{t('Edit')}</Button><Button variant="danger" onClick={() => setDialog('cancel')}>{t('Cancel request')}</Button></>)} />
          <div className="mb-4 flex flex-wrap gap-2"><Status value={r.status} />{r.status === 'OPEN' && r.reallocationPending && <Tag tone="warn">{t('Looking for replacement food')}</Tag>}</div>
          <Columns aside={(
            <Board title={t('Request details')} icon={ClipboardList} tone="violet">
              <Facts columns={1} items={[[t('NGO'), r.ngo.name], [t('Category'), r.category.name], [t('Servings requested'), r.requestedQuantity], [t('Needed by'), dateTime(r.requiredBy)], [t('Notes'), r.notes]]} />
            </Board>
          )}>
            <Board title={t('How much has been found')} icon={Gauge}><QuantityBar label={t('Servings')} total={r.requestedQuantity} parts={requestParts(r.quantities, t)} /></Board>
            <Board title={t('Offers for this request')} icon={ListChecks} tone="clay" pad={false}>
              {r.allocations.length === 0 ? <BoardEmpty icon={ListChecks} title={t('No offers yet')}>{t('See below for what matching has looked at.')}</BoardEmpty> : (
                <ul className="divide-line divide-y">
                  {r.allocations.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                      <div className="min-w-0 flex-1 basis-52">
                        <Link className="link" to={`${base}/offers/${a.id}`}>{t('{n} servings', { n: a.quantity })}: {a.listing.description}</Link>
                        <p className="text-ink-soft text-sm">{a.listing.area} · {a.status === 'PROPOSED' ? <Deadline at={a.responseDeadline} prefix={`${t('answer')} `} /> : t('safe until {when}', { when: dateTime(a.listing.safeUntil) })}</p>
                      </div>
                      <Status value={a.status} label={a.status === 'PROPOSED' && user.role === 'NGO' ? t('Awaiting your answer') : undefined} />
                      <OfferActions size="sm" allocation={a} role={user.role} onDone={query.reload} />
                      {a.task && a.task.status !== 'CANCELLED' && <Link className="btn btn-quiet btn-sm" to={`${base}/tasks/${a.task.id}`}>{t('Open task')}</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </Board>
            <MatchDecisions key={r.allocations.length} requestId={r.id} base={base} />
          </Columns>
          {dialog === 'edit' && <EditRequest request={r} onClose={() => setDialog(null)} onDone={query.reload} />}
          <ConfirmDialog open={dialog === 'cancel'} onClose={() => setDialog(null)} title={t('Cancel this request?')} confirmLabel={t('Cancel request')} danger pending={!!pending} reason={{ label: t('Reason') }}
            onConfirm={(reason) => run(() => requestApi.cancel(r.id, reason), { success: t('Request cancelled.'), onDone: query.reload })}>
            {t('Offers that are not picked up yet are cancelled. This is not possible while food is already on its way.')}
          </ConfirmDialog>
        </>
      )}
    </Async>
  );
}


// ---------------------------------------------------------------- deliveries

export function Deliveries() {
  useTitle('Deliveries');
  const t = useT();
  const query = useApi(() => taskApi.mine(), [], { poll: 25_000 });
  const [tab, setTab] = useState('incoming');
  return (
    <>
      <PageHeader icon={Truck} title={t('Deliveries')} description={t('Food on its way to you. The delivery code appears when the rider arrives; read it to them, then confirm how many servings you received.')} />
      {query.loading ? <Panel pad={false}><RowsSkeleton rows={4} label={t('Loading deliveries')} /></Panel> : (
        <Async query={query} loadingLabel={t('Loading deliveries')}>
          {(all) => {
            const current = incoming(all);
            const past = all.filter((x) => ['DELIVERED', 'CANCELLED'].includes(x.status));
            const onRoad = current.filter(hasLiveRider).length;
            return (
              <>
                <Figures className="mb-6" items={[
                  { label: t('Food coming'), value: current.length, note: t('deliveries in progress'), icon: Truck, chip: 'blue' },
                  { label: t('Riders on the road'), value: onRoad, note: t('with a live arrival time'), icon: Bike, chip: 'green' },
                  { label: t('Delivered'), value: past.filter((x) => x.status === 'DELIVERED').length, note: t('in your history'), icon: HandHeart, chip: 'violet' },
                ]} />
                <div className="toolbar">
                  <Tabs label={t('Filter')} value={tab} onChange={setTab} options={[['incoming', t('Incoming'), current.length], ['past', t('History'), past.length]]} />
                  {tab === 'incoming' && onRoad > 0 && <p className="toolbar-end text-ink-soft inline-flex items-center gap-2 text-[0.82rem]">{t('Live arrival times refresh every 20 seconds (first {n} riders).', { n: Math.min(onRoad, MAX_LIVE_ETAS) })}</p>}
                </div>
                {tab === 'incoming' && (current.length ? <Panel pad={false} className="fade-in overflow-hidden"><IncomingList tasks={current} liveLimit={MAX_LIVE_ETAS} /><CodeHint /></Panel> : (
                  <EmptyState icon={Truck} title={t('Nothing on its way')} action={<ButtonLink to="/ngo/offers" size="sm">{t('See offers')}</ButtonLink>}
                    tips={[t('Accept an offer and its delivery appears here.'), t('You see the rider, a live arrival time and the delivery code when they arrive.')]}>
                    {t('Accept an offer and its delivery appears here.')}
                  </EmptyState>
                ))}
                {tab === 'past' && (
                  <DataTable rows={past} empty={<EmptyState compact title={t('No past deliveries')} />} columns={[
                    { header: t('Food'), cell: (x) => <Link className="link font-semibold" to={`/ngo/tasks/${x.id}`}>{x.allocation.listing.description}</Link> },
                    { header: t('Donor'), cell: (x) => x.allocation.listing.organisation?.name },
                    { header: t('Servings'), align: 'right', cell: (x) => x.handovers.find((h) => h.type === 'DELIVERY')?.quantity ?? 0 },
                    { header: t('Your count'), cell: (x) => { const d = x.handovers.find((h) => h.type === 'DELIVERY'); return !d ? '-' : d.receiverQuantity !== null ? d.receiverQuantity : <Link className="link" to={`/ngo/tasks/${x.id}`}>{t('Confirm count')}</Link>; } },
                    { header: t('Collected by'), cell: (x) => (x.collectorType === 'NGO' ? t('Your team') : x.volunteer?.name ?? '-') },
                    { header: t('Result'), cell: (x) => <Status value={x.allocation.status} /> },
                  ]} />
                )}
              </>
            );
          }}
        </Async>
      )}
    </>
  );
}

// ---------------------------------------------------------------- rider pay (item 25)

export function RiderPayouts() {
  useTitle('Rider pay');
  const t = useT();
  const [paid, setPaid] = useState('false');
  const query = useApi(() => riderApi.payouts(paid === 'all' ? undefined : paid === 'true'), [paid]);
  const [selected, setSelected] = useState([]); // group keys
  const [run, pending] = useAction();
  const toggle = (key) => setSelected((list) => (list.includes(key) ? list.filter((x) => x !== key) : [...list, key]));
  const fareText = (x) => (x.toKm ? t('{from}-{to} km: Rs {rs}', { from: x.fromKm, to: x.toKm, rs: x.rs }) : t('over {from} km: Rs {rs} + Rs {extra}/km', { from: x.fromKm, rs: x.rs, extra: x.perExtraKm }));
  return (
    <>
      <PageHeader icon={Wallet} title={t('Rider pay')} description={t('You pay your riders for every completed delivery, by distance. Mark rides as paid once you have paid them (outside the app); the rider then confirms the money arrived.')} />
      <div className="mb-4"><Tabs label={t('Filter')} value={paid} onChange={(v) => { setPaid(v); setSelected([]); }} options={[['false', t('To pay')], ['true', t('Paid')], ['all', t('All')]]} /></div>
      <Async query={query} loadingLabel={t('Loading rides')}>
        {(data) => {
          const items = groupRides(data.rides);
          const chosen = items.filter((g) => selected.includes(g.key));
          const chosenIds = chosen.flatMap((g) => g.idsIn(OWED_STATES));
          const chosenRs = chosen.reduce((s, g) => s + g.rides.filter((r) => OWED_STATES.includes(r.payState)).reduce((x, r) => x + r.fareRs, 0), 0);
          const owed = items.filter((g) => g.owed);
          const disputed = items.filter((g) => g.payState === 'DISPUTED');
          return (
            <>
              <Figures className="mb-4" items={[
                { label: t('Still to pay'), value: `Rs ${num(data.unpaidRs)}`, icon: Wallet, chip: 'clay', tone: data.unpaidRs > 0 ? 'warn' : undefined },
                { label: t('Rides to pay'), value: owed.length, note: disputed.length ? t('{n} the rider says not paid', { n: disputed.length }) : undefined, icon: Truck, chip: 'blue' },
                { label: t('Riders waiting'), value: new Set(owed.map((g) => g.rider?.name)).size, icon: Bike, chip: 'violet' },
              ]} />
              {disputed.length > 0 && (
                <Notice tone="warn" className="mb-4" title={t('{n} payment(s) the rider says did not arrive', { n: disputed.length })}>
                  {t('Check your payment record. If you paid, contact the rider; if not, pay and mark the ride paid again. The admin can also settle it.')}
                </Notice>
              )}
              <div className="panel mb-5 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                <span className="inline-flex items-center gap-2 text-[0.85rem] font-semibold"><span className="icon-chip sm" data-tone="green"><Route size={15} aria-hidden /></span>{t('Fare by distance')}</span>
                <div className="flex flex-wrap gap-1.5">{data.fareTable.map((x) => <Tag key={x.fromKm} tone="neutral" icon={false}>{fareText(x)}</Tag>)}</div>
                {data.tripExtraPickupRs > 0 && <span className="text-ink-soft text-[0.82rem]">{t('Pooled trip: one fare for the whole route + Rs {rs} per extra pickup', { rs: num(data.tripExtraPickupRs) })}</span>}
              </div>
              <DataTable rows={items} rowKey={(g) => g.key} empty={(
                <EmptyState compact icon={Wallet} title={paid === 'false' ? t('All riders are paid') : t('No rides here')}
                  tips={paid === 'false' ? [t('Each completed ride appears here with its fare, worked out from the distance.')] : undefined} />
              )} columns={[
                { header: '', cell: (g) => (g.owed ? <input type="checkbox" className="size-4" aria-label={t('Select {ride}', { ride: g.isTrip ? t('pooled trip') : t('ride {n}', { n: g.taskIds[0] }) })} checked={selected.includes(g.key)} onChange={() => toggle(g.key)} /> : null) },
                { header: t('Rider'), cell: (g) => (g.rider ? <><span className="font-semibold">{g.rider.name}</span>{g.rider.phone && <span className="text-ink-soft block text-[0.82rem]">{g.rider.phone}</span>}</> : '-') },
                { header: t('Ride'), cell: (g) => (g.isTrip ? (
                  <><span className="inline-flex items-center gap-1.5 font-semibold"><Route size={14} aria-hidden />{t('Pooled trip, {n} pickups', { n: g.rides.length })}</span>
                    <span className="block text-[0.82rem]">{g.rides.map((r, i) => <span key={r.taskId}>{i > 0 && ', '}<Link className="link" to={`/ngo/tasks/${r.taskId}`}>{r.from}</Link></span>)}</span></>
                ) : <Link className="link" to={`/ngo/tasks/${g.taskIds[0]}`}>{g.from[0]} ({g.rides[0].area})</Link>) },
                { header: t('Delivered'), cell: (g) => dateTime(g.deliveredAt) },
                { header: t('Distance'), align: 'right', cell: (g) => (g.distanceKm == null ? '-' : `${g.distanceKm} km`) },
                { header: t('Fare'), align: 'right', cell: (g) => <span className="font-semibold">Rs {num(g.fareRs)}</span> },
                { header: t('Status'), cell: (g) => (
                  <>
                    <Tag tone={(PAY_STATE[g.payState] ?? PAY_STATE.TO_PAY).tone}>{t((PAY_STATE[g.payState] ?? PAY_STATE.TO_PAY).label)}</Tag>
                    {g.payState === 'DISPUTED' && g.disputeReason && <span className="text-danger mt-1 block max-w-[16rem] text-[0.8rem]">&ldquo;{g.disputeReason}&rdquo;</span>}
                  </>
                ) },
              ]} />
              {chosenIds.length > 0 && (
                <div className="panel pop-in border-green/40 sticky bottom-4 mt-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-[var(--shadow-lift)]">
                  <p className="inline-flex items-center gap-2 text-[0.92rem]"><span className="icon-chip sm" data-tone="green"><Wallet size={15} aria-hidden /></span>{t('{n} selected', { n: chosen.length })} · <strong>Rs {num(chosenRs)}</strong></p>
                  <Button loading={!!pending} onClick={() => run(() => riderApi.markPaid(chosenIds), { success: (r) => t('Rs {rs} marked as paid. The rider will confirm it arrived.', { rs: r.totalRs }), onDone: async () => { setSelected([]); await query.reload(); } })}>
                    {t('Mark as paid')}
                  </Button>
                </div>
              )}
            </>
          );
        }}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- registered restaurants (item 21)

/**
 * Businesses that donate, shown so NGOs (and their communities) know and thank them.
 * "Most food given" ranks by servings rescued; "Nearest" keeps the server's distance order.
 */
export function RegisteredRestaurants() {
  useTitle('Restaurants');
  const t = useT();
  const { user } = useAuth();
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const [order, setOrder] = useState('given');
  const org = user.organisation;
  const query = useApi(() => publicApi.restaurants({ type, q: search.trim() || undefined, lat: org?.latitude ?? undefined, lng: org?.longitude ?? undefined }), [type, search]);
  return (
    <>
      <PageHeader icon={Store} title={t('Donating restaurants and marquees')} description={t('Verified, licensed businesses that give their surplus food on FoodRescue. The ones that give the most are listed first: thank them, and tell your community.')} />
      <FilterBar>
        <SearchInput value={search} onChange={setSearch} placeholder={t('Search by name')} label={t('Search')} />
        <Select className="sm:!w-56" aria-label={t('Type')} value={type} onChange={(e) => setType(e.target.value)} placeholder={t('Restaurants and marquees')} options={[['RESTAURANT', t('Restaurants')], ['MARQUEE_CATERER', t('Marquees / caterers')]]} />
        <div className="toolbar-end"><Tabs label={t('Order')} value={order} onChange={setOrder} options={[['given', t('Most food given')], ['near', t('Nearest')]]} /></div>
      </FilterBar>
      <Async query={query} loadingLabel={t('Loading restaurants and marquees')}>
        {(data) => {
          const ranked = [...data.restaurants].sort((a, b) => b.servingsRescued - a.servingsRescued);
          const rankOf = new Map(ranked.filter((r) => r.servingsRescued > 0).map((r, i) => [r.id ?? r.name, i + 1]));
          const rows = order === 'given' ? ranked : data.restaurants;
          if (!rows.length) return <EmptyState icon={Store} title={t('No businesses match')} tips={[t('Check the spelling, or clear the search.')]} />;
          return (
            <>
              {data.totalServingsRescued != null && (
                <Figures className="mb-5" items={[
                  { label: t('Donating businesses'), value: data.count ?? rows.length, note: t('verified and licensed'), icon: Store, chip: 'blue' },
                  { label: t('Servings they gave'), value: num(data.totalServingsRescued), note: t('delivered to NGOs and verified'), icon: HandHeart, chip: 'green' },
                ]} />
              )}
              <ul key={order} className="stagger grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {rows.map((r) => {
                  const rank = rankOf.get(r.id ?? r.name);
                  return (
                    <li key={r.id ?? r.name} className={cx('panel panel-link flex h-full items-start gap-3 p-4 sm:p-5', rank && rank <= 3 && 'border-clay/50 bg-[color-mix(in_srgb,var(--color-clay-soft)_35%,var(--color-surface))]')}>
                      {rank ? <RankBadge rank={rank} /> : <span className="bg-sand text-ink-soft grid size-8 shrink-0 place-items-center rounded-full" aria-hidden><Store size={15} /></span>}
                      <div className="min-w-0 flex-1">
                        <p className="font-display truncate text-[0.98rem] font-semibold" title={r.name}>{r.name}</p>
                        <p className="text-ink-soft truncate text-[0.8rem]">{r.type === 'RESTAURANT' ? t('Restaurant') : t('Marquee / caterer')} · {r.area}{r.city ? `, ${r.city}` : ''}</p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {r.servingsRescued > 0 ? <Tag tone="info" icon={HandHeart}>{t('{n} servings given', { n: num(r.servingsRescued) })}</Tag> : <Tag tone="neutral" icon={false}>{t('New donor')}</Tag>}
                          {r.distanceKm != null && <Tag tone="neutral" icon={MapPin}>{`${r.distanceKm} km`}</Tag>}
                          {rank === 1 && <Tag tone="active" icon={Trophy}>{t('Top donor')}</Tag>}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </>
          );
        }}
      </Async>
    </>
  );
}
