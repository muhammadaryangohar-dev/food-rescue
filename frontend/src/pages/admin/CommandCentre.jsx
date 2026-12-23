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
import { Async, Button, CountUp, Loading, Notice, Status, Tag, Urgency, cx } from '../../components/ui/index.jsx';
import { SERIES } from '../../components/domain/Chart.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, greeting } from '../../components/ui/dashboard.jsx';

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
      
      <span aria-live="polite">{at ? t('Live, updated {time}', { time: at.toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) }) : t('Connecting')}</span>
      <button type="button" onClick={onRefresh} disabled={busy} className="grid size-8 cursor-pointer place-items-center rounded-full text-white transition-colors hover:bg-white/15 disabled:opacity-50" aria-label={t('Refresh now')} title={t('Refresh now')}>
        <RefreshCw size={15} className={cx(busy && 'spin')} aria-hidden />
      </button>
    </span>
  );
}

/** A key number inside the green banner. */
const TREND = [
  { key: 'rescued', name: 'Rescued', color: '#6fdcaa' },
  { key: 'prevented', name: 'Prevented', color: '#f2a66a' },
  { key: 'lost', name: 'Lost', color: '#d98fb5' },
];

// Smooth line through the points (Catmull-Rom turned into Bezier curves)
function curve(pts) {
  if (pts.length < 2) return '';
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0].toFixed(1)} ${c1[1].toFixed(1)} ${c2[0].toFixed(1)} ${c2[1].toFixed(1)} ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }
  return d;
}

function TrendMini({ data, title, unit, t }) {
  const W = 400, H = 130;
  const max = Math.max(1, ...(data ?? []).flatMap((r) => TREND.map((s) => r[s.key] ?? 0)));
  const x = (i) => (data.length < 2 ? W / 2 : (i / (data.length - 1)) * W);
  const y = (v) => H - 6 - (v / max) * (H - 18);
  const pts = (k) => data.map((r, i) => [x(i), y(r[k] ?? 0)]);
  const ready = data && data.length > 0 && data.some((r) => TREND.some((s) => r[s.key] > 0));
  const label = (r) => date(`${r.period}T00:00:00Z`).replace(/ \d{4}$/, '');
  const total = (k) => (data ?? []).reduce((n, r) => n + (r[k] ?? 0), 0);
  return (
    <section className="cc-chart" aria-label={title}>
      <div className="cc-chart-head">
        <h2>{title} <span>{unit}</span></h2>
        <ul>
          {TREND.map((s) => (
            <li key={s.key}><i style={{ background: s.color }} aria-hidden />{t(s.name)}{ready && <b>{num(total(s.key))}</b>}</li>
          ))}
        </ul>
      </div>
      {ready ? (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${title}. ${TREND.map((s) => `${t(s.name)} ${total(s.key)}`).join(', ')}`}>
            <defs>
              <linearGradient id="cc-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor={TREND[0].color} stopOpacity="0.32" /><stop offset="1" stopColor={TREND[0].color} stopOpacity="0" /></linearGradient>
            </defs>
            {[0.33, 0.66, 1].map((g) => <line key={g} x1="0" x2={W} y1={H - 6 - g * (H - 18)} y2={H - 6 - g * (H - 18)} className="cc-grid" vectorEffect="non-scaling-stroke" />)}
            <path d={`${curve(pts('rescued'))} L${W} ${H} L0 ${H} Z`} fill="url(#cc-fill)" />
            {[...TREND].reverse().map((s) => <path key={s.key} d={curve(pts(s.key))} fill="none" stroke={s.color} strokeWidth={s.key === 'rescued' ? 2.6 : 1.8} strokeOpacity={s.key === 'rescued' ? 1 : 0.85} strokeLinecap="round" vectorEffect="non-scaling-stroke" />)}
          </svg>
          <div className="cc-chart-x" aria-hidden>
            {[0, Math.floor((data.length - 1) / 3), Math.floor(((data.length - 1) * 2) / 3), data.length - 1].map((i, k) => <span key={k}>{label(data[i])}</span>)}
          </div>
        </>
      ) : (
        <p className="cc-chart-empty">{data ? t('No activity in this period yet.') : t('Drawing chart')}</p>
      )}
    </section>
  );
}

export function CommandBanner({ hello, kicker, statement, live, action, figures, label, trend, chartTitle, unit, side, className }) {
  const t = useT();
  return (
    <header className={cx('cc-banner page-enter', side === false && 'cc-banner-solo', className ?? 'mb-6')} aria-label={kicker}>
      <div className="cc-intro">
        <p className="cc-hello">{hello}</p>
        <h1 className="cc-statement">{statement}</h1>
        <div className="cc-actions">{action}{live}</div>
        <dl className="cc-cards" aria-label={label}>
          {figures.map((f, i) => (
            <div key={f.label} className={cx('cc-card', i === figures.length - 1 && 'is-key')}>
              {/* the label comes first for screen readers; the number is shown on top */}
              <div className="flex flex-col-reverse">
                <dt className="cc-label">{f.label}</dt>
                <dd className="cc-value">{f.value === undefined ? '-' : <CountUp value={f.value} />}</dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
      {side === false ? null : side ?? <TrendMini data={trend} title={chartTitle} unit={unit} t={t} />}
    </header>
  );
}

/**
 * One alert: a count that links to the page where it is cleared. Calm (green) when it is zero,
 * orange when urgent, red badge for the other open items.
 */
function QueueRow({ to, icon: Icon, label, hint, count, urgent }) {
  const t = useT();
  const hot = count > 0;
  return (
    <li>
      <Link to={to} className="queue-row group">
        <span className="icon-chip sm" data-tone={!hot ? 'green' : urgent ? 'clay' : 'violet'}><Icon size={16} strokeWidth={2} aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[0.92rem] font-semibold">{label}</span>
          <span className={cx('flex items-center gap-1.5 truncate text-[0.8rem]', hot ? 'text-ink-soft' : 'text-green')}>
            {!hot && count !== undefined && <CircleCheckBig size={12} aria-hidden />}
            {hot ? hint : count === undefined ? t('Loading') : t('All clear')}
          </span>
        </span>
        <span className={cx('queue-count', hot && (urgent ? 'is-urgent' : 'is-hot'))}>{count === undefined ? '-' : <CountUp value={count} />}</span>
        <ArrowRight size={15} className="text-ink-soft transition-transform group-hover:translate-x-0.5" aria-hidden />
      </Link>
    </li>
  );
}

export function Glance({ title, items }) {
  return (
    <section className="glance panel mb-6" aria-label={title}>
      <dl style={{ '--n': items.length }}>
        {items.map((it) => (
          <div key={it.label}>
            <dt>{it.label}</dt>
            <dd>{it.value}</dd>
            {it.note && <p>{it.note}</p>}
          </div>
        ))}
      </dl>
    </section>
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

  const approvals = verifications.data ? verifications.data.organisations.length + verifications.data.volunteers.length : undefined;

  return (
    <>
      <CommandBanner
        hello={`${t(greeting())}, ${user.name.split(' ')[0]}`}
        kicker={t('Command centre')}
        statement={waitingOnAdmin === undefined ? t('Gathering the latest') : waitingOnAdmin === 0 ? t('All clear. Nothing is waiting on you.') : `${waitingOnAdmin} ${waitingOnAdmin === 1 ? t('thing needs') : t('things need')} ${t('you right now.')}`}
        live={<LiveBadge at={data?.at} busy={refreshing} onRefresh={refresh} />}
        action={<Button variant="accent" loading={!!pending} onClick={() => run(() => adminApi.sweep(), { success: t('Expiry sweep finished.'), onDone: async (r) => { setSweep(r); await live.reload(); } })}><RefreshCw size={16} aria-hidden />{t('Run expiry sweep')}</Button>}
        figures={[
          { icon: Package, label: t('Pickups waiting'), value: layers?.pickups, tone: 'mint' },
          { icon: HandHeart, label: t('NGOs in need'), value: layers?.drops, tone: 'peach' },
          { icon: Truck, label: t('On the road'), value: onRoad, tone: 'leaf' },
          { icon: BadgeCheck, label: t('To approve'), value: approvals, tone: 'sand' },
        ]}
        label={t('Right now')}
        trend={impact.data?.trend}
        chartTitle={t('Last 30 days')} unit={t('servings')} />
      {sweep && (
        <Notice tone="sand" className="pop-in mb-5" title={t('Sweep result')}>
          {Object.entries(sweep).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${v}`).join(' · ')}
        </Notice>
      )}





      <Glance title={t('Live figures')} items={[
        { label: t('Rescued today'), value: today === undefined ? '-' : num(today), note: t('servings delivered'), icon: CircleCheckBig, chip: 'green' },
        { label: t('Rescued, 30 days'), value: impact.data ? num(impact.data.totals.rescued) : '-', note: impact.data ? t('{n} verified deliveries', { n: num(impact.data.totals.deliveries) }) : undefined, icon: HandHeart, chip: 'clay' },
        { label: t('Waiting for a rider'), value: waiting === undefined ? '-' : num(waiting), note: onRoad ? t('{n} on the road', { n: onRoad }) : t('deliveries in progress'), icon: Truck, chip: 'blue' },
        { label: t('Riders on duty'), value: onDuty === undefined ? '-' : num(onDuty), note: riders.data ? t('of {n} active riders', { n: riders.data.length }) : undefined, icon: Bike, chip: 'violet' },
        { label: t('Rescue rate'), value: impact.data ? percent(impact.data.totals.rescueRate) : '-', note: t('last 30 days'), icon: Percent, chip: 'green' },
      ]} />

      <Columns className="mb-6" aside={(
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
        <Board icon={ShieldAlert} tone="clay" title={t('Needs an administrator')} description={waitingOnAdmin === undefined ? undefined : waitingOnAdmin === 0 ? t('Nothing is waiting on you') : t('{n} waiting on you', { n: waitingOnAdmin })} pad={false}>
          <ul className="divide-line stagger divide-y">
            <QueueRow to="/admin/monitoring?tab=listings" icon={TriangleAlert} urgent label={t('Food close to safe time')} hint={t('Not yet offered in full')} count={data ? urgent.length : undefined} />
            <QueueRow to="/admin/monitoring?tab=tasks" icon={Lock} urgent label={t('Locked deliveries')} hint={t('Too many wrong codes: unlock them')} count={locked} />
            <QueueRow to="/admin/approvals" icon={BadgeCheck} label={t('Organisations to approve')} hint={t('Check the certificate, then approve')} count={verifications.data?.organisations.length} />
            <QueueRow to="/admin/approvals?kind=riders" icon={UserCheck} label={t('Food Riders to approve')} hint={t('CNIC, licence and vehicle papers')} count={verifications.data?.volunteers.length} />
            <QueueRow to="/admin/reports" icon={Flag} label={t('Open reports')} hint={t('Problems to resolve')} count={reports.data?.length} />
          </ul>
        </Board>
      </Columns>
      <div className="mb-6">
  {data ? <ActiveDeliveries live={data} /> : <Loading lines={3} />}
      </div>
      <Board icon={MapIcon} tone="blue" title={t('Live map')} description={t('Food waiting for pickup, NGOs in need and riders on the road')}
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

    </>
  );
}
