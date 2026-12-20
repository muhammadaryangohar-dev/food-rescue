// Admin command centre: one live map of the whole platform, the alerts only an administrator
// can clear, and the live figures. Built for the live demo: it refreshes itself every 20 s.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, Bike, CircleCheckBig, Clock3, Flag, Gauge, HandHeart, Info, Lock, Map as MapIcon, Package, Percent, Radio, RefreshCw, ShieldAlert, Shuffle, Truck, TriangleAlert, UserCheck, Users } from 'lucide-react';
import { adminApi, insightApi, listingApi, reportApi, requestApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { date, num, percent } from '../../lib/format.js';
import { Async, Button, CountUp, Figures, Loading, Notice, Status, Tag, Urgency, cx } from '../../components/ui/index.jsx';
import ChartPanel, { SERIES } from '../../components/domain/Chart.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';

const LIVE_MS = 20_000; // map, alerts from the live data and the active deliveries
const SLOW_MS = 60_000; // approvals, reports, riders on duty
const MAX_ROUTES = 6; // road lines for moving riders, capped
// A rider's road line is fetched again at most once a minute: each new rider position is a new
// OpenStreetMap request, and the server sends those one per second for everyone
const ROUTE_REFRESH_MS = 60_000;
const routeCache = new Map(); // task id -> { route, at }
const MAX_NGO_LOOKUPS = 8; // new NGO locations looked up per refresh

// NGO id -> [lat, lng], or null when the NGO has no map point. Requests do not carry the NGO's
// location, so each NGO is looked up once per session (NGOs do not move) or taken from a task.
const ngoSpots = new Map();

/** Everything the live map needs, in one refresh. */
async function loadLive() {
  const [listings, requests, tasks] = await Promise.all([
    listingApi.list({ status: 'OPEN' }),
    requestApi.list({ status: 'OPEN' }),
    taskApi.mine('OPEN,CLAIMED,PICKED_UP,LOCKED'),
  ]);
  // NGO map points come with the requests and the tasks (no extra lookups needed)
  for (const r of requests) {
    if (r.ngo?.id && r.ngo.latitude != null && r.ngo.longitude != null) ngoSpots.set(r.ngo.id, [r.ngo.latitude, r.ngo.longitude]);
  }
  for (const t of tasks) {
    const n = t.allocation?.request?.ngo;
    if (n?.id && n.latitude != null && n.longitude != null) ngoSpots.set(n.id, [n.latitude, n.longitude]);
  }
  const moving = tasks.filter((t) => ['CLAIMED', 'PICKED_UP'].includes(t.status) && t.collectorType !== 'NGO').slice(0, MAX_ROUTES);
  const unknown = [...new Set(requests.map((r) => r.ngo?.id).filter(Boolean))].filter((id) => !ngoSpots.has(id)).slice(0, MAX_NGO_LOOKUPS);
  const [routes] = await Promise.all([
    Promise.all(moving.map((task) => {
      const cached = routeCache.get(task.id);
      if (cached && Date.now() - cached.at < ROUTE_REFRESH_MS) return { task, route: cached.route };
      return taskApi.route(task.id).then((route) => { routeCache.set(task.id, { route, at: Date.now() }); return { task, route }; }, () => ({ task, route: cached?.route ?? null }));
    })),
    Promise.all(unknown.map((id) => adminApi.organisation(id).then(
      (o) => ngoSpots.set(id, o.latitude != null && o.longitude != null ? [o.latitude, o.longitude] : null),
      () => ngoSpots.set(id, null),
    ))),
  ]);
  return { listings, requests, tasks, routes, at: new Date() };
}

const shortMark = (n) => (n > 99 ? '99+' : String(n));
const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || 'R';

/** Pins and lines for the map, plus the counts shown above it. */
function mapLayers(live, t) {
  const markers = [];
  const paths = [];
  let pickups = 0;
  for (const l of live.listings) {
    if (l.latitude == null || l.longitude == null || l.quantities.remaining <= 0) continue;
    pickups += 1;
    markers.push({ lat: l.latitude, lng: l.longitude, kind: 'pickup', mark: shortMark(l.quantities.remaining), approximate: l.locationHidden, label: t('{donor}: {food}, {n} servings free', { donor: l.donorName, food: l.description, n: l.quantities.remaining }) });
  }
  // One drop-off pin per NGO, however many requests it has open
  const byNgo = new Map();
  for (const r of live.requests) {
    if (!r.ngo || r.quantities.remainingNeed <= 0) continue;
    const g = byNgo.get(r.ngo.id) ?? { name: r.ngo.name, count: 0, need: 0 };
    g.count += 1;
    g.need += r.quantities.remainingNeed;
    byNgo.set(r.ngo.id, g);
  }
  let drops = 0;
  for (const [id, g] of byNgo) {
    const spot = ngoSpots.get(id);
    if (!spot) continue;
    drops += 1;
    markers.push({ lat: spot[0], lng: spot[1], kind: 'drop', mark: shortMark(g.count), label: t('{ngo}: {n} open requests, {need} servings still needed', { ngo: g.name, n: g.count, need: g.need }) });
  }
  let riders = 0;
  for (const { task, route } of live.routes) {
    const a = route?.approach;
    if (!a?.rider || a.rider.latitude == null) continue;
    riders += 1;
    const name = task.volunteer?.name ?? t('Food Rider');
    markers.push({ lat: a.rider.latitude, lng: a.rider.longitude, kind: 'rider', mark: initials(name), label: t('{rider}: about {min} min to the {stop}', { rider: name, min: a.minutes ?? '?', stop: a.to === 'DROPOFF' ? t('NGO') : t('pickup') }) });
    // The map's default line colour is the rider blue, so no colour is passed here
    if (a.line?.length > 1) paths.push({ line: a.line, dashed: true });
  }
  return { markers, paths, pickups, drops, riders, hiddenNgos: [...byNgo.keys()].filter((id) => !ngoSpots.get(id)).length };
}

/** A "live" pill for the green banner: the time of the last refresh and a refresh button. */
function LiveBadge({ at, onRefresh, busy }) {
  const t = useT();
  return (
    <span className="inline-flex min-h-[2.5rem] items-center gap-2 rounded-full border border-white/25 bg-white/10 py-1 pr-1.5 pl-3.5 text-[0.82rem] font-semibold text-white/90">
      <span className="live-dot" aria-hidden />
      <span aria-live="polite">{at ? t('Live, updated {time}', { time: at.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }) : t('Connecting')}</span>
      <button type="button" onClick={onRefresh} disabled={busy} className="grid size-8 cursor-pointer place-items-center rounded-full text-white transition-colors hover:bg-white/15 disabled:opacity-50" aria-label={t('Refresh now')} title={t('Refresh now')}>
        <RefreshCw size={15} className={cx(busy && 'spin')} aria-hidden />
      </button>
    </span>
  );
}

/** A key number inside the green banner. */
function HeroFigure({ icon: Icon, label, value }) {
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-3 backdrop-blur-sm">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-white/15 text-white"><Icon size={17} strokeWidth={2} aria-hidden /></span>
      {/* the label comes first for screen readers; the number is shown on top */}
      <div className="flex min-w-0 flex-col-reverse">
        <dt className="mt-1 truncate text-[0.76rem] font-medium text-white/75">{label}</dt>
        <dd className="font-display text-[1.45rem] leading-none font-bold text-white tabular-nums">{value === undefined ? '-' : <CountUp value={value} />}</dd>
      </div>
    </div>
  );
}

/**
 * One alert: a count that links to the page where it is cleared. Calm (green) when it is zero,
 * orange when urgent, red badge for the other open items.
 */
function AlertCard({ to, icon: Icon, label, hint, count, urgent }) {
  const t = useT();
  const hot = count > 0;
  const tone = !hot ? 'green' : urgent ? 'clay' : 'violet';
  return (
    <li className="min-w-0">
      <Link to={to} className={cx('panel panel-link group flex h-full flex-col gap-3 p-4', hot && urgent && '!border-clay/50')}>
        <span className="flex items-start justify-between gap-3">
          <span className="icon-chip" data-tone={tone}><Icon size={18} strokeWidth={2} aria-hidden /></span>
          <span className={cx('font-display text-[1.75rem] leading-none font-bold tabular-nums', hot && urgent && 'text-clay-ink', !hot && 'text-ink-soft')}>{count === undefined ? '-' : <CountUp value={count} />}</span>
        </span>
        <span className="min-w-0">
          <span className="block text-[0.9rem] leading-snug font-semibold">{label}</span>
          <span className={cx('mt-0.5 inline-flex items-center gap-1.5 text-[0.78rem]', hot ? 'text-ink-soft' : 'text-green')}>
            {!hot && count !== undefined && <CircleCheckBig size={13} aria-hidden />}
            {hot ? hint : count === undefined ? t('Loading') : t('All clear')}
          </span>
        </span>
        <span className="text-green mt-auto inline-flex items-center gap-1 text-[0.8rem] font-semibold opacity-80 transition-opacity group-hover:opacity-100">
          {t('Open')}<ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </Link>
    </li>
  );
}

/** Deliveries on the road now, with the rider's distance in minutes when their phone shares it. */
function ActiveDeliveries({ live }) {
  const t = useT();
  const moving = live.tasks.filter((x) => ['CLAIMED', 'PICKED_UP'].includes(x.status));
  const eta = new Map(live.routes.map(({ task, route }) => [task.id, route?.approach]));
  return (
    <Board icon={Truck} tone="clay" title={t('On the road now')} description={t('Deliveries a rider has claimed or picked up')} pad={false} action={<BoardLink to="/admin/monitoring?tab=tasks">{t('All deliveries')}</BoardLink>}>
      {moving.length === 0 ? <BoardEmpty icon={Truck} title={t('No deliveries on the road')}>{t('Claimed and picked-up deliveries appear here with the rider and their time to the next stop.')}</BoardEmpty> : (
        <ul className="divide-line stagger divide-y">
          {moving.slice(0, 6).map((task) => {
            const a = eta.get(task.id);
            return (
              <li key={task.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-3.5 transition-colors hover:bg-sand/60">
                <span className="icon-chip sm" data-tone="blue"><Bike size={15} aria-hidden /></span>
                <span className="min-w-0 flex-1">
                  <Link className="link text-[0.92rem]" to={`/admin/tasks/${task.id}`}>#{task.id} {t('{n} servings', { n: task.allocation.quantity })}</Link>
                  <span className="text-ink-soft block text-[0.8rem]">{task.allocation.listing.organisation?.name} → {task.allocation.request.ngo.name}</span>
                </span>
                <span className="text-ink-soft inline-flex items-center gap-1.5 text-[0.82rem]"><Bike size={14} aria-hidden />{task.volunteer?.name ?? t('Food Rider')}</span>
                {a?.minutes != null ? <Tag tone="active" icon={Clock3}>{t('{min} min to the {stop}', { min: a.minutes, stop: a.to === 'DROPOFF' ? t('NGO') : t('pickup') })}</Tag> : <Status value={task.status} />}
              </li>
            );
          })}
        </ul>
      )}
    </Board>
  );
}

export function AdminOverview() {
  const t = useT();
  useTitle(t('Command centre'));
  const { user } = useAuth();
  const live = useApi(loadLive, [], { poll: LIVE_MS });
  const verifications = useApi(() => adminApi.verifications('PENDING'), [], { poll: SLOW_MS });
  const reports = useApi(() => reportApi.list('OPEN'), [], { poll: SLOW_MS });
  const riders = useApi(() => adminApi.users({ role: 'VOLUNTEER', active: 'true' }), [], { poll: SLOW_MS });
  const impact = useApi(() => insightApi.impact({ scope: 'all', days: 30 }), [], { poll: 120_000 });
  const [run, pending] = useAction();
  const [refreshing, setRefreshing] = useState(false);
  const [sweep, setSweep] = useState(null);

  const data = live.data;
  const urgent = data?.listings.filter((l) => l.nearExpiry && l.quantities.remaining > 0) ?? [];
  const locked = data?.tasks.filter((x) => x.status === 'LOCKED').length;
  const onRoad = data?.tasks.filter((x) => ['CLAIMED', 'PICKED_UP'].includes(x.status)).length;
  const waiting = data?.tasks.filter((x) => x.status === 'OPEN' && x.collectorType !== 'NGO').length;
  const onDuty = riders.data?.filter((u) => u.volunteerProfile?.onDuty).length;
  const today = impact.data?.trend?.at(-1)?.rescued;
  const layers = data && mapLayers(data, t);

  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([live.reload(), verifications.reload(), reports.reload()]);
    setRefreshing(false);
  };

  // Everything that waits for an administrator, added up for the banner
  const alertCounts = [data ? urgent.length : undefined, locked, verifications.data?.organisations.length, verifications.data?.volunteers.length, reports.data?.length];
  const waitingOnAdmin = alertCounts.every((n) => n !== undefined) ? alertCounts.reduce((s, n) => s + n, 0) : undefined;

  return (
    <>
      <Welcome hello={`${t(greeting())}, ${user.name.split(' ')[0]}`} title={t('Command centre')} description={t('Everything moving on FoodRescue right now: food waiting, NGOs in need and riders on the road.')}
        actions={(
          <>
            <LiveBadge at={data?.at} busy={refreshing} onRefresh={refresh} />
            <Button variant="accent" loading={!!pending} onClick={() => run(() => adminApi.sweep(), { success: t('Expiry sweep finished.'), onDone: async (r) => { setSweep(r); await live.reload(); } })}><RefreshCw size={16} aria-hidden />{t('Run expiry sweep')}</Button>
          </>
        )}>
        <dl className="grid grid-cols-2 gap-2.5 lg:grid-cols-4" aria-label={t('Right now')}>
          <HeroFigure icon={Package} label={t('Pickups waiting')} value={layers?.pickups} />
          <HeroFigure icon={HandHeart} label={t('NGOs in need')} value={layers?.drops} />
          <HeroFigure icon={Truck} label={t('On the road')} value={onRoad} />
          <HeroFigure icon={ShieldAlert} label={t('Waiting for you')} value={waitingOnAdmin} />
        </dl>
      </Welcome>
      {sweep && (
        <Notice tone="sand" className="pop-in mb-5" title={t('Sweep result')}>
          {Object.entries(sweep).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${v}`).join(' · ')}
        </Notice>
      )}

      <section aria-labelledby="alerts-title" className="mb-6">
        <div className="mb-3 flex items-center gap-2.5 px-1">
          <span className="icon-chip sm" data-tone="clay"><ShieldAlert size={15} aria-hidden /></span>
          <h2 id="alerts-title" className="text-[1rem]">{t('Needs an administrator')}</h2>
        </div>
        <ul className="stagger grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
          <AlertCard to="/admin/monitoring?tab=listings" icon={TriangleAlert} urgent label={t('Food close to safe time')} hint={t('Not yet offered in full')} count={data ? urgent.length : undefined} />
          <AlertCard to="/admin/monitoring?tab=tasks" icon={Lock} urgent label={t('Locked deliveries')} hint={t('Too many wrong codes: unlock them')} count={locked} />
          <AlertCard to="/admin/approvals" icon={BadgeCheck} label={t('Organisations to approve')} hint={t('Check the certificate, then approve')} count={verifications.data?.organisations.length} />
          <AlertCard to="/admin/approvals?kind=riders" icon={UserCheck} label={t('Food Riders to approve')} hint={t('CNIC, licence and vehicle papers')} count={verifications.data?.volunteers.length} />
          <AlertCard to="/admin/reports" icon={Flag} label={t('Open reports')} hint={t('Problems to resolve')} count={reports.data?.length} />
        </ul>
      </section>

      <h2 className="sr-only">{t('Live figures')}</h2>
      <Figures className="mb-6" items={[
        { label: t('Rescued today'), value: today === undefined ? '-' : num(today), note: t('servings delivered'), icon: CircleCheckBig, chip: 'green' },
        { label: t('Rescued, 30 days'), value: impact.data ? num(impact.data.totals.rescued) : '-', note: impact.data ? t('{n} verified deliveries', { n: num(impact.data.totals.deliveries) }) : undefined, icon: HandHeart, chip: 'clay' },
        { label: t('On the road'), value: onRoad === undefined ? '-' : num(onRoad), note: waiting ? t('{n} waiting for a rider', { n: waiting }) : t('deliveries in progress'), icon: Truck, chip: 'blue' },
        { label: t('Riders on duty'), value: onDuty === undefined ? '-' : num(onDuty), note: riders.data ? t('of {n} active riders', { n: riders.data.length }) : undefined, icon: Bike, chip: 'violet' },
        { label: t('Rescue rate'), value: impact.data ? percent(impact.data.totals.rescueRate) : '-', note: t('last 30 days'), icon: Percent, chip: 'green' },
      ]} />

      <Board className="mb-6" icon={MapIcon} tone="blue" title={t('Live map')} description={t('Food waiting for pickup, NGOs in need and riders on the road')}
        action={data && layers && (
          <ul className="flex flex-wrap gap-2" aria-label={t('On the map')}>
            <li><Tag tone="info" icon={Package}>{t('{n} pickups', { n: layers.pickups })}</Tag></li>
            <li><Tag tone="active" icon={HandHeart}>{t('{n} NGOs in need', { n: layers.drops })}</Tag></li>
            <li><Tag tone="neutral" icon={Radio}>{t('{n} riders sharing location', { n: layers.riders })}</Tag></li>
          </ul>
        )}>
        <Async query={live} loadingLabel={t('Loading the live map')}>
          {() => (
            <div className="fade-in">
              {layers.markers.length === 0
                ? <BoardEmpty icon={Package} title={t('Nothing on the map right now')}>{t('Open listings, open NGO requests and riders on a delivery appear here as soon as they exist.')}</BoardEmpty>
                : <div className="border-line overflow-hidden rounded-xl border"><LeafletMap markers={layers.markers} paths={layers.paths.length ? layers.paths : null} height={480} label={t('Live map of open food, NGO requests and riders')} /></div>}
              <p className="text-ink-soft mt-3 flex items-start gap-1.5 text-[0.78rem]">
                <Info size={13} className="mt-0.5 shrink-0" aria-hidden />
                <span>
                  {t('Refreshes every 20 seconds. Rider dots show riders whose phone shared its location in the last few minutes.')}
                  {layers.hiddenNgos > 0 && ` ${t('{n} NGOs with open requests have no map point yet.', { n: layers.hiddenNgos })}`}
                </span>
              </p>
            </div>
          )}
        </Async>
      </Board>

      <Columns aside={(
        <>
          <Board icon={TriangleAlert} tone="red" title={t('Close to safe time')} description={t('Open food not yet offered in full')} pad={false}>
            {!data ? <Loading lines={2} className="p-5" /> : urgent.length === 0 ? <BoardEmpty icon={CircleCheckBig} title={t('Nothing urgent right now')} /> : (
              <ul className="divide-line stagger divide-y">
                {urgent.slice(0, 6).map((l) => <li key={l.id} className="px-5 py-3"><p><Link className="link text-[0.93rem]" to={`/admin/listings/${l.id}`}>{t('{n} servings', { n: l.quantities.remaining })}: {l.description}</Link></p><div className="mt-1.5"><Urgency hoursLeft={l.hoursLeft} nearExpiry /></div></li>)}
              </ul>
            )}
          </Board>
          <Shortcuts title={t('Quick actions')} items={[
            { to: '/admin/matching', icon: Shuffle, label: t('Matching'), hint: t('Run or compare weights') },
            { to: '/admin/users', icon: Users, label: t('Users'), hint: t('Accounts and access') },
            { to: '/admin/reliability', icon: Gauge, label: t('Reliability'), hint: t('NGOs and riders') },
          ]} />
        </>
      )}>
        {data ? <ActiveDeliveries live={data} /> : <Loading lines={3} />}
        <Async query={impact}>
          {(d) => <ChartPanel title={t('Last 30 days')} data={d.trend} xKey="period" formatX={(v) => date(`${v}T00:00:00Z`).replace(/ \d{4}$/, '')} series={[SERIES.rescued, SERIES.prevented, SERIES.lost]} />}
        </Async>
        <p className="px-1"><BoardLink to="/admin/impact">{t('Full impact and fairness')}</BoardLink></p>
      </Columns>
    </>
  );
}
