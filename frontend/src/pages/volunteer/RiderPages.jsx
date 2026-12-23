// Food Rider screens (role VOLUNTEER), built for a phone held in one hand, often outdoors:
// big touch targets (48px or more), cards instead of tables, one clear next action.
// Design v2: a gradient welcome banner, white cards with icon badges, chips for the facts a
// rider scans (servings, route, pay, time) and calm entrance motion.
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Award, BadgeCheck, Bike, Building2, Check, ChevronRight, Clock3, Globe2, HandHeart, ListChecks, MapPin, PackageSearch,
  RefreshCw, Route as RouteIcon, ShieldCheck, Soup, Star, TriangleAlert, Wallet, X,
} from 'lucide-react';
import { reliabilityApi, riderApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { useLiveLocation } from '../../hooks/useLiveLocation.js';
import { DOCUMENT_LABEL, ORG_TYPE_LABEL, VEHICLE_LABEL, pickupPlace } from '../../lib/constants.js';
import { date, dateTime, km, num, time } from '../../lib/format.js';
import {
  Async, Button, Checkbox, ConfirmDialog, CountUp, EmptyState, Facts, Field, Figures, Input, Modal, Notice, Panel, ProgressSteps,
  SearchInput, Status, Tabs, Tag, Urgency, Pagination, usePages, cx,
} from '../../components/ui/index.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { Deadline, Reliability, VerificationNotice } from '../../components/domain/Common.jsx';
import { Stars } from '../../components/domain/RatingPanel.jsx';
import { Avatar, Board, Columns, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';
import { CommandBanner, Glance } from '../admin/CommandCentre.jsx';
import { claimProblem, taskMarkers } from '../shared/TaskDetail.jsx';
import { ArrivedButton } from '../../components/domain/Handover.jsx';
import { ReasonPicker, reasonBody, reasonProblem } from '../../components/domain/Documents.jsx';

/** The heading of every rider screen: an icon badge, the title and one line of help. */
export const Title = ({ children, description, action, icon: Icon }) => (
  <header className="page-enter mb-6">
    <div className="flex items-start justify-between gap-3">
      <div className="flex min-w-0 items-start gap-3.5">
        {Icon && <span className="icon-chip mt-0.5" data-tone="green"><Icon size={19} strokeWidth={2} aria-hidden /></span>}
        <div className="min-w-0">
          <h1 className="text-[1.55rem] leading-tight sm:text-[1.85rem]">{children}</h1>
          {description && <p className="text-ink-soft mt-1.5 max-w-[60ch]">{description}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  </header>
);

/** "{n} servings" that reads well in both languages. */
const useServings = () => {
  const t = useT();
  return (n) => (n === 1 ? t('1 serving') : t('{n} servings', { n: num(n) }));
};

/** A small rounded fact (distance, time) in a task card. */
const Chip = ({ icon: Icon, children }) => (
  <li className="bg-sand text-ink inline-flex min-w-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.8rem] font-medium">
    <Icon size={14} className="text-green shrink-0" aria-hidden /><span className="min-w-0 truncate">{children}</span>
  </li>
);

/** A section heading with an icon badge, used between the cards of a page. */
const SectionHead = ({ id, icon: Icon, tone = 'green', children, extra }) => (
  <div className="mb-3 flex items-center justify-between gap-3">
    <h2 id={id} className="flex items-center gap-2.5 text-[1.15rem]">
      <span className="icon-chip sm" data-tone={tone}><Icon size={16} strokeWidth={2} aria-hidden /></span>{children}
    </h2>
    {extra}
  </div>
);

// ---------------------------------------------------------------- live location (item 50)

// While on duty the phone's position is sent every 15 s (hooks/useLiveLocation.js); the
// restaurant and NGO see it only during the rider's active task.
export { useLiveLocation };

// ---------------------------------------------------------------- task progress

// The five moments a rider goes through. handoverStep comes from the server; the fallback
// (status, arrival times, handovers) covers older task views that lack it.
const REACHED = { GOING_TO_RESTAURANT: 1, AT_RESTAURANT: 2, GOING_TO_NGO: 3, AT_NGO: 4, DONE: 5 };
function taskSteps(task, t) {
  const labels = [t('Claimed'), t('Arrived at pickup'), t('Picked up'), t('Arrived at NGO'), t('Delivered')];
  let reached = REACHED[task.handoverStep];
  if (reached === undefined) {
    const pickedUp = task.status === 'PICKED_UP' || task.handovers?.some((h) => h.type === 'PICKUP');
    reached = task.status === 'DELIVERED' ? 5 : pickedUp ? (task.arrivedAtDropoffAt ? 4 : 3) : task.arrivedAtPickupAt ? 2 : task.status === 'OPEN' ? 0 : 1;
  }
  const ended = task.handoverStep === 'CANCELLED' || task.status === 'CANCELLED';
  return labels.map((label, i) => ({ label, state: i < reached ? 'done' : i === reached ? (ended ? 'ended' : 'current') : 'next' }));
}

function TaskProgress({ task, className }) {
  const t = useT();
  return <ProgressSteps className={className} steps={taskSteps(task, t)} label={t('Task progress')} />;
}

/** The one thing the rider should do next on this task. */
function nextAction(task, t) {
  if (task.status === 'LOCKED') return t('Locked: see why');
  if (task.status === 'CLAIMED' && task.codeStatus?.pickupBackup === 'ACTIVE') return t('Enter the backup code');
  if (task.handoverStep === 'AT_RESTAURANT') return t('Show pickup code');
  if (task.handoverStep === 'AT_NGO') return t('Enter delivery code');
  if (task.status === 'PICKED_UP') return t('Arrived at the NGO?');
  return t('Arrived at the {place}?', { place: pickupPlace(task) });
}

// ---------------------------------------------------------------- status

function StatusRow({ state, icon: Icon, title, children }) {
  const look = {
    done: ['bg-green text-cream', Check],
    wait: ['bg-warn-soft text-warn', Clock3],
    bad: ['bg-danger-soft text-danger', X],
  }[state];
  const Mark = look[1];
  return (
    <li className="flex items-center gap-3 py-3.5">
      <span className="icon-chip" data-tone={state === 'bad' ? 'red' : state === 'wait' ? 'clay' : 'green'}><Icon size={18} strokeWidth={2} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <div className="text-ink-soft text-sm">{children}</div>
      </div>
      <span className={cx('pop-in grid size-7 shrink-0 place-items-center rounded-full transition-colors duration-300', look[0])} aria-hidden><Mark size={15} /></span>
    </li>
  );
}

/** Where the rider stands: admin check, NGOs, missing documents, the next step (item 29). */
function StatusCard() {
  const t = useT();
  const query = useApi(() => riderApi.myStatus(), [], { poll: 60_000 });
  const st = query.data;
  if (!st) return null;
  const admin = st.adminCheck.status === 'VERIFIED' ? 'done' : st.adminCheck.status === 'REJECTED' ? 'bad' : 'wait';
  const title = st.canWork ? t('You can ride') : st.adminCheck.status !== 'VERIFIED' ? t('Waiting for the admin check') : t('Waiting for an NGO');
  return (
    <section className={cx('panel fade-in overflow-hidden', st.accountStatus === 'REJECTED' && '!border-danger')} aria-label={t('Your status')}>
      <header className="border-line flex items-center justify-between gap-3 border-b px-5 py-4">
        <div className="flex min-w-0 items-center gap-3">
          <span className="icon-chip sm" data-tone={st.canWork ? 'green' : st.accountStatus === 'REJECTED' ? 'red' : 'clay'}><ShieldCheck size={16} strokeWidth={2} aria-hidden /></span>
          <div className="min-w-0">
            <h2 className="text-[1.05rem]">{title}</h2>
            {st.nextStep && <p className="text-ink-soft text-[0.83rem]">{st.nextStep}</p>}
          </div>
        </div>
        {st.canWork ? <Tag tone="good">{t('Ready')}</Tag> : <Tag tone={st.accountStatus === 'REJECTED' ? 'bad' : 'warn'}>{t('Not yet')}</Tag>}
      </header>
      <div className="px-5 pb-4">
        <ul className="divide-line divide-y">
          <StatusRow state={admin} icon={ShieldCheck} title={t('Admin check')}>
            {admin === 'done' ? t('Passed') : admin === 'bad' ? t('Not passed') : t('Waiting, usually within 24 hours')}
            {st.adminCheck.reason ? ` (${st.adminCheck.reason})` : ''}
          </StatusRow>
          <StatusRow state={st.approvedNgos.length ? 'done' : 'wait'} icon={Building2} title={t('NGOs that approved you')}>
            {st.approvedNgos.length ? st.approvedNgos.map((n) => n.name).join(', ') : t('None yet')}
            {' · '}{t('places used {used} of {max}', { used: st.places.used, max: st.places.max })}
          </StatusRow>
        </ul>
        {st.missingDocuments.length > 0 && (
          <Notice tone="warn" className="mt-2" title={t('Still needed')}>
            {st.missingDocuments.map((d) => t(DOCUMENT_LABEL[d] ?? 'Driving licence number')).join(', ')}.{' '}
            <Link to="/rider/profile" className="font-bold underline">{t('Add them in your profile')}</Link>
          </Notice>
        )}
        {st.warnings.cancellations.level !== 'NONE' && (
          <Notice tone={st.warnings.cancellations.level === 'BLOCKED' ? 'bad' : 'warn'} className="mt-2">
            {t('Late cancellations: {n} in {days} days', { n: st.warnings.cancellations.lateInWindow, days: st.warnings.cancellations.windowDays })}
            {' '}({st.warnings.cancellations.level === 'BLOCKED' ? t('an NGO blocked you') : t('warning')})
          </Notice>
        )}
        {st.canApply && st.approvedNgos.length === 0 && <Link to="/rider/organisations" className="btn btn-primary btn-lg mt-3 w-full sm:w-auto"><Building2 size={18} aria-hidden />{t('Apply to NGOs')}</Link>}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- availability

/** The on/off duty switch. hero: drawn in white for the green welcome banner. */
function DutySwitch({ hero }) {
  const t = useT();
  const { user, refresh } = useAuth();
  const on = !!user.volunteerProfile.onDuty;
  const [run, pending] = useAction();
  const blocked = !on && !user.volunteerProfile.conductAcceptedAt;
  const toggle = () => run(() => riderApi.setDuty(!on), { success: on ? t('You are off duty.') : t('You are on duty. You can claim tasks now.'), onDone: refresh });
  return (
    <div className={cx('transition-colors duration-300',
      hero ? 'rounded-lg bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur-sm' : cx('panel p-4 sm:p-5', on && '!border-clay/50 !bg-clay-soft'))}>
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className={cx('font-display flex items-center gap-2.5 text-lg font-semibold', hero && 'text-white')}>
            <span aria-hidden className="relative flex size-3">
              <span className={cx('relative inline-flex size-3 rounded-full transition-colors duration-300', on ? (hero ? 'bg-clay' : 'bg-clay') : (hero ? 'bg-white/50' : 'bg-ink-soft'))} />
            </span>
            {on ? t("You're on duty") : t("You're off duty")}
          </p>
          <p className={cx('mt-1 text-sm', hero ? 'text-white/75' : 'text-ink-soft')}>{on ? t('You get task alerts and can claim.') : t('Switch on to claim tasks and get alerts.')}</p>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label={t('On duty')} onClick={toggle} disabled={!!pending || blocked}
          className={cx('relative h-12 w-[5.25rem] shrink-0 cursor-pointer rounded-full border-2 transition-colors duration-300 disabled:cursor-not-allowed disabled:opacity-60',
            hero ? (on ? 'border-clay bg-clay' : 'border-white/40 bg-white/10') : (on ? 'border-clay bg-clay' : 'border-ink-soft bg-[var(--color-surface)]'))}>
          <span aria-hidden className={cx('absolute top-1 left-1 size-9 rounded-full shadow transition-transform duration-300 ease-[var(--ease)]',
            on ? 'translate-x-8' : '', hero ? (on ? 'bg-white' : 'bg-white/70') : (on ? 'bg-[var(--color-surface)]' : 'bg-ink-soft'))} />
        </button>
      </div>
      {blocked && <p className={cx('mt-3 text-sm', hero && 'text-white/85')}>{t('Accept the code of conduct first.')} <Link to="/rider/profile" className={cx('font-bold underline', hero && 'text-white')}>{t('Open your profile')}</Link></p>}
    </div>
  );
}

// ---------------------------------------------------------------- task and trip cards

export function TaskCard({ task, action, progress }) {
  const t = useT();
  const servings = useServings();
  const { listing, request } = task.allocation;
  const fare = (task.fare?.estimateRs || task.fare?.rs) && (task.fare.rs ? `Rs ${num(task.fare.rs)}` : t('about Rs {rs}', { rs: num(task.fare.estimateRs) }));
  return (
    <Panel pad={false} className={cx('panel-link relative h-full overflow-hidden', task.nearExpiry && '!border-2 !border-danger', progress && !task.nearExpiry && '!border-green/35')}>
      {progress && <span aria-hidden className="from-green to-clay absolute inset-x-0 top-0 h-1 bg-gradient-to-r" />}
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="icon-chip" data-tone={task.nearExpiry ? 'red' : progress ? 'clay' : 'green'}><Soup size={19} strokeWidth={2} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl leading-tight font-bold">{servings(task.allocation.quantity)}</p>
            <p className="text-ink-soft truncate text-sm">{listing.category?.name}</p>
          </div>
          {fare && (
            <p className="bg-green-soft shrink-0 rounded-lg px-3 py-1.5 text-right">
              <span className="text-ink-soft block text-[0.68rem] font-semibold tracking-wide uppercase">{t('Pay')}</span>
              <span className="font-display text-green block font-bold tabular-nums">{fare}</span>
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {progress && <span className="text-green-deep inline-flex items-center gap-1.5 text-[0.78rem] font-semibold">{t('In progress')}</span>}
          <Urgency hoursLeft={task.hoursLeft} nearExpiry={task.nearExpiry} />
          {task.fromYourOrganisation && <Tag tone="good">{t('Your NGO')}</Tag>}
          {task.fitsYourVehicle === false && <Tag tone="bad">{t('Too big for your vehicle')}</Tag>}
          {task.status !== 'OPEN' && <Status value={task.status} />}
        </div>
        <ol className="border-sand-deep relative mt-4 space-y-3 border-l-2 border-dashed pl-5">
          <li className="relative"><span aria-hidden className="bg-green ring-green-soft absolute top-1.5 -left-[27px] size-3 rounded-full ring-4" /><span className="text-ink-soft block text-xs font-semibold tracking-wide uppercase">{t('Pickup')}</span><span className="font-semibold">{listing.organisation?.name}</span>, {listing.area}</li>
          <li className="relative"><span aria-hidden className="bg-clay ring-clay-soft absolute top-1.5 -left-[27px] size-3 rounded-full ring-4" /><span className="text-ink-soft block text-xs font-semibold tracking-wide uppercase">{t('Drop-off')}</span><span className="font-semibold">{request.ngo.name}</span>, {request.ngo.area}</li>
        </ol>
        <ul className="mt-4 flex flex-wrap gap-2">
          {task.distanceFromYouKm != null && <Chip icon={MapPin}>{t('{d} from you', { d: km(task.distanceFromYouKm) })}</Chip>}
          {task.distanceKm != null && <Chip icon={RouteIcon}>{km(task.distanceKm)} {task.distanceSource === 'ROAD' ? t('by road') : t('apart')}</Chip>}
          <Chip icon={Clock3}>{t('pick up by {time}', { time: dateTime(task.allocation.pickupDeadline) })}</Chip>
        </ul>
        {progress && <div className="bg-sand mt-4 rounded-lg px-2 py-3 sm:px-3"><TaskProgress task={task} /></div>}
        <div className="mt-4 flex flex-wrap gap-2">
          {action}
          <Link className="btn btn-quiet btn-lg flex-1" to={`/rider/tasks/${task.id}`}>{t('Details')} <ChevronRight size={16} aria-hidden /></Link>
        </div>
      </div>
    </Panel>
  );
}

/** Numbered stops joined by a line: pickups in green, the drop-off in orange. */
function StopNumber({ stop }) {
  return (
    <span className={cx('grid size-8 shrink-0 place-items-center rounded-full text-sm font-bold text-cream ring-4', stop.type === 'DROPOFF' ? 'bg-clay-ink ring-clay-soft' : 'bg-green ring-green-soft')}>{stop.order}</span>
  );
}

function TripCard({ trip, onClaim, claiming, busy, problem }) {
  const t = useT();
  const servings = useServings();
  return (
    <Panel pad={false} className={cx('panel-link h-full overflow-hidden', trip.nearExpiry && '!border-2 !border-danger')}>
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="icon-chip" data-tone="blue"><RouteIcon size={19} strokeWidth={2} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <p className="font-display text-xl leading-tight font-bold">{t('{servings} to {ngo}', { servings: servings(trip.totalServings), ngo: trip.ngo.name })}</p>
            <p className="text-ink-soft mt-0.5 text-sm">{trip.categories.join(' + ')}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Tag tone="info" icon={RouteIcon}>{t('{n} pickups, 1 drop-off', { n: trip.taskIds.length })}</Tag>
          {trip.fullMeal && <Tag tone="active" icon={false}>{t('Full meal')}</Tag>}
          {trip.nearExpiry && <Tag tone="bad">{t('Urgent food')}</Tag>}
          {trip.fitsYourVehicle === false && <Tag tone="bad">{t('Too big for your vehicle')}</Tag>}
        </div>
        {trip.totalKm !== null && <ul className="mt-3 flex flex-wrap gap-2"><Chip icon={Clock3}>{t('About {km} km, {min} min between stops', { km: trip.totalKm, min: trip.totalMinutes })}</Chip></ul>}
        <ol className="stagger relative mt-4">
          {trip.stops.map((s, i) => (
            <li key={s.order} className="relative flex gap-3 pb-4 last:pb-0">
              {i < trip.stops.length - 1 && <span aria-hidden className="bg-line absolute top-9 bottom-1 left-[15px] w-0.5 rounded-full" />}
              <StopNumber stop={s} />
              <div className="min-w-0 pt-0.5">
                <p className="font-semibold">{s.type === 'DROPOFF' ? t('Drop off: {ngo}', { ngo: s.ngoName }) : s.donorName}</p>
                <p className="text-ink-soft text-sm">{s.area}{s.type === 'PICKUP' && ` · ${s.servings} × ${s.category} · ${t('by {time}', { time: time(s.collectBy) })}`}{s.legKm > 0 && ` · ${t('{km} km on', { km: s.legKm })}`}</p>
              </div>
            </li>
          ))}
        </ol>
        {problem && <Notice tone="warn" className="pop-in mt-3" role="alert">{problem}</Notice>}
        <Button className="mt-5 w-full" size="lg" loading={claiming} disabled={busy || trip.fitsYourVehicle === false} onClick={onClaim}>{t('Claim whole trip')}</Button>
        <p className="text-ink-soft mt-2 text-center text-sm">{t('All stops are claimed together, and you can hold no other task.')}</p>
      </div>
    </Panel>
  );
}

/**
 * A pooled trip at the NGO (testing issue 7): one "I have arrived", one delivery code for
 * every stop, and the servings handed over for each restaurant on one screen.
 */
function TripDelivery({ trip, onDone }) {
  const t = useT();
  const collected = trip.stops.filter((s) => s.type === 'PICKUP' && s.task.status === 'PICKED_UP').map((s) => s.task);
  // The stops that share the live code (a stop whose food ran past its safe time gets none)
  const live = collected.filter((task) => task.codeStatus?.delivery === 'ACTIVE');
  const stops = live.length ? live : collected;
  const pickedUp = (task) => task.allocation.quantity - (task.allocation.lostQuantity ?? 0);
  const [code, setCode] = useState('');
  const [counts, setCounts] = useState({});
  const [reasons, setReasons] = useState({});
  const [problem, setProblem] = useState(null);
  const [run, pending] = useAction();
  if (collected.length === 0) return null;
  const state = live.length ? 'ACTIVE' : collected.some((task) => task.arrivedAtDropoffAt) ? 'EXPIRED' : 'NONE';
  if (state === 'NONE') {
    return (
      <div className="mt-3 grid gap-2">
        <ArrivedButton taskId={stops[0].id} stop="DROPOFF" onDone={onDone} />
        <p className="text-ink-soft text-sm">{t('One delivery code covers all {n} stops.', { n: stops.length })}</p>
      </div>
    );
  }
  const countOf = (task) => counts[task.id] ?? String(pickedUp(task));
  const submit = (e) => {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setProblem({ field: 'code', message: t('The code has 6 digits') });
    const items = [];
    for (const task of stops) {
      const raw = String(countOf(task)).trim();
      const q = raw === '' ? NaN : Number(raw);
      const name = task.allocation.listing.organisation?.name ?? `#${task.id}`;
      if (!Number.isInteger(q) || q < 0 || q > pickedUp(task)) return setProblem({ field: task.id, message: t('{name}: enter a whole number from 0 to {max}', { name, max: pickedUp(task) }) });
      const short = q < pickedUp(task);
      const why = short ? reasonProblem(reasons[task.id]) : null;
      if (why) return setProblem({ field: task.id, message: `${name}: ${t(why)}` });
      items.push({ taskId: task.id, quantity: q, ...(short ? reasonBody(reasons[task.id]) : {}) });
    }
    setProblem(null);
    return run(() => taskApi.deliverTrip(code, items), {
      success: t('Delivery confirmed for all {n} stops. Thank you.', { n: items.length }),
      onDone: async () => { setCode(''); await onDone?.(); },
      onError: async (err) => {
        if (err.code === 'WRONG_CODE') { setProblem({ field: 'code', message: err.message }); setCode(''); return true; }
        if (err.details?.taskId) { setProblem({ field: err.details.taskId, message: err.message }); return true; }
        if (err.status === 423 || err.status === 410) await onDone?.();
        return false;
      },
    });
  };
  return (
    <form onSubmit={submit} noValidate className="border-line mt-3 grid gap-4 border-t pt-4">
      {state === 'EXPIRED' ? (
        <Notice tone="warn">{t('The delivery code has run out.')} <ArrivedButton taskId={stops[0].id} stop="DROPOFF" onDone={onDone} again /></Notice>
      ) : (
        <Field label={t('Delivery code')} hint={t('Ask the NGO for the 6-digit code. It covers all {n} stops.', { n: stops.length })} error={problem?.field === 'code' ? problem.message : null}>
          <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="!h-14 text-center font-mono !text-2xl tracking-[0.35em]" />
        </Field>
      )}
      <p className="text-sm font-semibold">{t('Servings handed over at each pickup')}</p>
      {stops.map((task) => {
        const raw = countOf(task);
        const short = raw !== '' && Number(raw) < pickedUp(task);
        return (
          <div key={task.id} className="bg-sand border-line grid gap-3 rounded-lg border p-3">
            <Field label={t('{name} (picked up {n})', { name: task.allocation.listing.organisation?.name ?? `#${task.id}`, n: pickedUp(task) })} error={problem?.field === task.id ? problem.message : null}>
              <Input type="number" inputMode="numeric" min={0} max={pickedUp(task)} value={raw} onChange={(e) => setCounts((c) => ({ ...c, [task.id]: e.target.value }))} />
            </Field>
            {short && <ReasonPicker list="handoverShortfall" value={reasons[task.id] ?? {}} onChange={(r) => setReasons((all) => ({ ...all, [task.id]: r }))} label={t('Why less?')} />}
          </div>
        );
      })}
      <Button type="submit" size="lg" loading={!!pending} disabled={state !== 'ACTIVE'}>{t('Confirm delivery of all stops')}</Button>
    </form>
  );
}

function ActiveTrip({ trip, onDone }) {
  const t = useT();
  const servings = useServings();
  const markers = [];
  const pickups = trip.stops.filter((s) => s.type === 'PICKUP');
  pickups.forEach((s) => markers.push({ ...taskMarkers(s.task, t)[0], mark: String(s.order) }));
  if (pickups[0]) markers.push({ ...taskMarkers(pickups[0].task, t)[1], mark: String(trip.stops.length) });
  const next = pickups.find((s) => s.task.status !== 'PICKED_UP');
  const pct = pickups.length ? Math.round((trip.pickedUp / pickups.length) * 100) : 0;
  return (
    <Panel pad={false} className="relative overflow-hidden !border-green/35">
      <span aria-hidden className="from-green to-clay absolute inset-x-0 top-0 h-1 bg-gradient-to-r" />
      <div className="p-4 sm:p-5">
        <div className="flex items-start gap-3">
          <span className="icon-chip" data-tone="clay"><RouteIcon size={19} strokeWidth={2} aria-hidden /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-green-deep inline-flex items-center gap-1.5 text-[0.78rem] font-semibold">{t('Your trip')}</span>
              {trip.fullMeal && <Tag tone="info" icon={false}>{t('Full meal')}</Tag>}
            </div>
            <p className="font-display mt-1 text-xl leading-tight font-bold">{t('{servings} to {ngo}', { servings: servings(trip.totalServings), ngo: trip.ngo.name })}</p>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between gap-3 text-sm">
          <span className="font-semibold">{t('{done} of {all} pickups done', { done: trip.pickedUp, all: pickups.length })}</span>
          <span className="text-ink-soft tabular-nums">{pct}%</span>
        </div>
        <div className="bg-sand mt-2 mb-4 h-2.5 overflow-hidden rounded-full" aria-hidden><div className="steps-bar from-green to-clay h-full rounded-full bg-gradient-to-r" style={{ width: `${pct}%` }} /></div>
        <div className="border-line overflow-hidden rounded-lg border"><LeafletMap markers={markers} route height={300} label={t('Trip stops')} /></div>
        <ol className="stagger mt-4 grid gap-2">
          {trip.stops.map((s) => {
            if (s.type === 'DROPOFF') {
              return (
                <li key={s.order} className="border-sand-deep flex gap-3 rounded-lg border border-dashed p-3">
                  <StopNumber stop={s} />
                  <div className="min-w-0">
                    <p className="font-semibold">{t('Drop off: {ngo}', { ngo: s.ngoName })}</p>
                    <p className="text-sm">{s.address ? `${s.address}, ` : ''}{s.area}</p>
                    {!next && <p className="text-green mt-1 text-sm font-semibold">{t('All collected. At the NGO, press "I have arrived" once: one delivery code covers every stop.')}</p>}
                    {!next && <TripDelivery trip={trip} onDone={onDone} />}
                  </div>
                </li>
              );
            }
            const task = s.task;
            const isNext = next?.order === s.order;
            return (
              <li key={s.order}>
                <Link to={`/rider/tasks/${task.id}`} className={cx('flex min-h-14 items-center gap-3 rounded-lg border p-3 transition-colors duration-200', isNext ? 'border-green bg-green-soft ring-green-soft ring-2' : 'border-line hover:bg-sand')}>
                  <StopNumber stop={s} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{task.allocation.listing.organisation?.name}{isNext && ` (${t('next')})`}</span>
                    <span className="block truncate text-sm">{task.allocation.listing.address ?? task.allocation.listing.area}</span>
                    <span className="text-ink-soft block text-sm">{servings(task.allocation.quantity)}{task.status === 'CLAIMED' && task.claimDeadline && ` · ${t('by {time}', { time: time(task.claimDeadline) })}`}</span>
                  </span>
                  <Status value={task.status} label={task.status === 'PICKED_UP' ? t('Collected') : undefined} />
                  <ChevronRight size={18} className="text-ink-soft shrink-0" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ol>
      </div>
    </Panel>
  );
}

/** Active work: trips (2+ tasks to one NGO) drawn as routes, the rest as single tasks. */
function useActiveWork() {
  return useApi(async () => {
    const [tasks, trips] = await Promise.all([taskApi.mine('CLAIMED,PICKED_UP,LOCKED'), taskApi.myTrips()]);
    const routes = trips.filter((t) => t.taskIds.length > 1);
    const inRoute = new Set(routes.flatMap((t) => t.taskIds));
    return { routes, singles: tasks.filter((t) => !inRoute.has(t.id)), count: tasks.length };
  }, [], { poll: 25_000 });
}

function ActiveWork({ query, emptyAction }) {
  const t = useT();
  return (
    <Async query={query} loadingLabel={t('Loading your tasks')}>
      {(work) => (work.count === 0 ? (
        <EmptyState compact icon={Bike} title={t('No active tasks')} action={emptyAction}
          tips={[t('Claim a task on Find tasks.'), t('Its addresses, progress and codes then show here.')]} />
      ) : (
        <div className="stagger grid gap-4">
          {work.routes.map((r) => <ActiveTrip key={r.ngoId} trip={r} onDone={query.reload} />)}
          {work.singles.map((task) => (
            <div key={task.id}>
              <TaskCard task={task} progress action={<Link className="btn btn-primary btn-lg flex-[2]" to={`/rider/tasks/${task.id}`}>{nextAction(task, t)}</Link>} />
              {task.status === 'CLAIMED' && task.claimDeadline && <p className="mt-2 flex items-center gap-1.5 px-1 text-sm"><Clock3 size={14} className="text-ink-soft" aria-hidden /><Deadline at={task.claimDeadline} prefix={`${t('Claim runs out')} `} /></p>}
            </div>
          ))}
        </div>
      ))}
    </Async>
  );
}

/** On a phone, the next step of the current task stays in reach above the tab bar. */
function ContinueBar({ work }) {
  const t = useT();
  const data = work.data;
  if (!data || data.count === 0) return null;
  const task = data.singles[0];
  const to = task ? `/rider/tasks/${task.id}` : '/rider/tasks';
  const label = task ? nextAction(task, t) : t('Continue your trip');
  return (
    <>
      <div className="h-20 lg:hidden" aria-hidden />
      <div className="pop-in border-line fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-30 border-t bg-[var(--color-surface)]/95 px-4 py-2.5 shadow-[var(--shadow-lift)] backdrop-blur lg:hidden">
        <Link to={to} className="btn btn-primary btn-lg w-full">{label}<ChevronRight size={18} aria-hidden /></Link>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- home

/** A few key numbers inside the green welcome banner. */
function HeroNumbers({ items }) {
  return (
    <dl className="grid grid-cols-3 gap-2 sm:gap-3">
      {items.map((x) => (
        <div key={x.label} className="min-w-0 rounded-lg bg-white/10 px-2.5 py-2.5 ring-1 ring-white/15 sm:px-3.5">
          <dt className="truncate text-[0.72rem] font-semibold text-white/70">{x.label}</dt>
          <dd className="font-display mt-0.5 truncate text-[1.15rem] leading-tight font-bold text-white tabular-nums sm:text-[1.6rem]"><CountUp value={x.value} /></dd>
        </div>
      ))}
    </dl>
  );
}

export function RiderHome() {
  const t = useT();
  useTitle(t('Rider home'));
  const { user } = useAuth();
  const work = useActiveWork();
  const available = useApi(() => taskApi.available(false), [], { poll: 40_000, enabled: user.verified });
  const record = useApi(() => riderApi.myRecord(), []);
  const earnings = useApi(() => riderApi.earnings(), []);
  const urgent = available.data?.filter((x) => x.nearExpiry).length ?? 0;
  const vp = user.volunteerProfile;
  useLiveLocation(vp.onDuty);

  const current = work.data?.singles[0];
  const busy = work.data?.count > 0;
  const r = record.data;
  const tasksFor = available.data?.length;
  return (
    <>
      <div className="@container mb-6">
        <div className={cx('grid gap-5', user.verified && '@5xl:grid-cols-[minmax(0,1fr)_21rem]')}>
          <CommandBanner
            className="!mb-0"
            hello={`${t(greeting())}, ${user.name.split(' ')[0]}`}
            kicker={t('Rider home')}
            statement={busy ? t('Food is on the move.') : tasksFor > 0 ? `${tasksFor} ${tasksFor === 1 ? t('task is') : t('tasks are')} ${t('waiting for you.')}` : t('Ready to rescue some food?')}
            action={busy
              ? <Link className="btn btn-accent" to={current ? `/rider/tasks/${current.id}` : '/rider/tasks'}>{current ? nextAction(current, t) : t('Continue your trip')}<ChevronRight size={16} aria-hidden /></Link>
              : user.verified && <Link className="btn btn-accent" to="/rider/available"><PackageSearch size={16} aria-hidden />{t('Find tasks')}</Link>}
            figures={[
              { label: t('Deliveries'), value: r ? r.deliveries : undefined },
              { label: t('Servings'), value: r ? r.servingsDelivered : undefined },
              { label: t('Earned (Rs)'), value: earnings.data ? earnings.data.totalRs : undefined },
              { label: t('Tasks for you'), value: user.verified ? tasksFor : undefined },
            ]}
            label={t('Right now')}
            side={false} />
          {user.verified && (
            <div className="grid grid-rows-[1fr_auto] gap-3">
              <div className="[&>div]:flex [&>div]:h-full [&>div]:flex-col [&>div]:justify-center"><DutySwitch /></div>
              <ul className="panel grid grid-cols-2 divide-x divide-[var(--color-line)] overflow-hidden text-center" aria-label={t('Your vehicle')}>
                <li className="px-3 py-3.5"><p className="font-display text-[1.05rem] leading-tight font-semibold">{t(VEHICLE_LABEL[vp.vehicleType] ?? 'Food Rider')}</p><p className="text-ink-soft mt-1 text-[0.76rem]">{t('Your vehicle')}</p></li>
                <li className="px-3 py-3.5"><p className="font-display text-[1.05rem] leading-tight font-semibold tabular-nums">{vp.maxServings ? num(vp.maxServings) : t('No limit')}</p><p className="text-ink-soft mt-1 text-[0.76rem]">{t('servings it carries')}</p></li>
              </ul>
            </div>
          )}
        </div>
      </div>
      <VerificationNotice />

      <Glance title={t('Your record')} items={[
        { label: t('On time'), value: r ? (r.onTimeRate === null ? '-' : `${r.onTimeRate}%`) : '-', note: t('of your deliveries') },
        { label: t('Rating'), value: r?.ratings.average ?? '-', note: r ? t('{n} ratings', { n: r.ratings.count }) : '' },
        { label: t('To be paid'), value: earnings.data ? `Rs ${num(earnings.data.unpaidRs)}` : '-', note: t('owed by your NGOs') },
      ]} />

      <Columns aside={(
        <Shortcuts title={t('Quick links')} items={[
          user.verified && {
            to: '/rider/available', icon: PackageSearch, tone: 'green',
            label: available.data ? t('{n} tasks from your NGOs', { n: available.data.length }) : t('Find tasks'),
            hint: urgent ? t('{n} urgent: collect soon', { n: urgent }) : t('Single pickups and pooled trips'),
          },
          { to: '/rider/tasks', icon: ListChecks, tone: 'blue', label: t('My tasks'), hint: t('Active work and history') },
          { to: '/rider/earnings', icon: Wallet, tone: 'clay', label: t('Earnings'), hint: earnings.data ? t('Rs {owed} still to be paid', { owed: num(earnings.data.unpaidRs) }) : t('Your rides and pay') },
          { to: '/rider/organisations', icon: Building2, tone: 'violet', label: t('My NGOs'), hint: t('Apply to up to 3 NGOs') },
          { to: '/rider/record', icon: Award, tone: 'green', label: t('My record'), hint: t('Badges, rating and reliability') },
        ]} />
      )}>
        <StatusCard />
        {r && r.warning !== 'NONE' && (
          <Notice tone={r.warning === 'WARNING' ? 'warn' : 'bad'} title={r.warning === 'SUSPENDED' ? t('You cannot claim new tasks') : r.warning === 'FINAL_WARNING' ? t('Final warning') : t('Warning')}>
            {t('You have {n} no-show(s).', { n: r.noShows })} {r.warning === 'SUSPENDED' ? t('An administrator must reset this.') : t('Release tasks early if you cannot make it.')}
          </Notice>
        )}
        <section aria-labelledby="now">
          <SectionHead id="now" icon={Bike} tone="clay" extra={busy && <Link to="/rider/tasks" className="link inline-flex min-h-12 items-center text-sm">{t('My tasks')}</Link>}>{t('Your task now')}</SectionHead>
          <ActiveWork query={work} emptyAction={user.verified && <Link className="btn btn-primary btn-lg" to="/rider/available">{t('Find tasks')}</Link>} />
        </section>
      </Columns>
      <ContinueBar work={work} />
    </>
  );
}

// ---------------------------------------------------------------- find tasks

function NothingToClaim({ tab, all, onAll, user, status }) {
  const t = useT();
  const vp = user.volunteerProfile;
  const ngos = status?.approvedNgos ?? [];
  const tips = [
    ngos.length
      ? t('You only see tasks of the NGOs that approved you: {names}.', { names: ngos.map((n) => n.name).join(', ') })
      : t('You only see tasks of NGOs that approved you, and none has approved you yet.'),
    t('Tasks bigger than your vehicle ({n} servings) are shown but cannot be claimed.', { n: vp.maxServings ?? t('no limit') }),
    !vp.onDuty && t('You are off duty. Go on duty above to claim tasks and get alerts.'),
    !all && t('Pickups outside your work radius are hidden. Search everywhere to see them.'),
    t('New tasks appear as restaurants and marquees post food. This list refreshes every 30 seconds.'),
  ].filter(Boolean);
  return (
    <EmptyState icon={PackageSearch} title={tab === 'trips' ? t('No pooled trips right now') : t('No tasks right now')} tips={tips}
      action={(
        <div className="flex flex-col gap-2 sm:flex-row">
          {!all && <Button size="lg" onClick={onAll}><Globe2 size={17} aria-hidden />{t('Search everywhere')}</Button>}
          <Link to="/rider/organisations" className="btn btn-quiet btn-lg"><Building2 size={17} aria-hidden />{t('Apply to more NGOs')}</Link>
        </div>
      )} />
  );
}

export function AvailableTasks() {
  const t = useT();
  useTitle(t('Find tasks'));
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'trips' ? 'trips' : 'single';
  const [all, setAll] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const tasks = useApi(() => taskApi.available(all), [all], { poll: 30_000, enabled: user.verified });
  const trips = useApi(() => taskApi.trips(all), [all], { poll: 30_000, enabled: user.verified });
  const status = useApi(() => riderApi.myStatus(), [], { enabled: user.verified });
  const [problems, setProblems] = useState({});
  const [run, pending] = useAction();
  const current = tab === 'trips' ? trips : tasks;
  const reload = () => { tasks.reload(); trips.reload(); };
  const failed = (key) => (error) => { setProblems((p) => ({ ...p, [key]: claimProblem(error, t) })); reload(); return true; };
  useLiveLocation(user.volunteerProfile.onDuty);

  const claim = (task) => run(() => taskApi.claim(task.id), { key: `t${task.id}`, success: t('Task claimed.'), onDone: () => navigate(`/rider/tasks/${task.id}`), onError: failed(`t${task.id}`) });
  const claimTrip = (trip) => run(() => taskApi.claimTrip(trip.ngoId, trip.taskIds), { key: `n${trip.taskIds[0]}`, success: t('Trip claimed. Your stops are in My tasks.'), onDone: () => navigate('/rider/tasks'), onError: failed(`n${trip.taskIds[0]}`) });

  return (
    <>
      <Title icon={PackageSearch} description={t('Tasks from the NGOs that approved you. Claim one and go.')}
        action={<Button variant="quiet" className="min-h-12" onClick={reload} aria-label={t('Refresh')}><RefreshCw size={17} aria-hidden /><span className="max-sm:sr-only">{t('Refresh')}</span></Button>}>
        {t('Find tasks')}
      </Title>
      <VerificationNotice />
      {user.verified && (
        <>
          {!user.volunteerProfile.onDuty && <div className="fade-in mb-4"><DutySwitch /></div>}
          <div className="panel mb-4 grid gap-3 p-3 sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Tabs label={t('Kind of task')} value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} options={[['single', t('Single tasks'), tasks.data?.length], ['trips', t('Pooled trips'), trips.data?.length]]} />
              {tab === 'single' && tasks.data?.length > 0 && (
                <Button variant="quiet" className="min-h-12 max-sm:w-full" onClick={() => setShowMap((s) => !s)} aria-expanded={showMap}><MapPin size={16} aria-hidden />{showMap ? t('Hide map') : t('See pickup areas on a map')}</Button>
              )}
            </div>
            <Checkbox className="border-line border-t pt-3" label={t('Show pickups outside my work radius too')} checked={all} onChange={(e) => setAll(e.target.checked)} />
          </div>
          {tab === 'single' && tasks.data?.length > 0 && showMap && (
            <div className="fade-in border-line mb-4 overflow-hidden rounded-lg border shadow-[var(--shadow-card)]"><LeafletMap height={320} label={t('Pickup areas')} markers={tasks.data.map((x) => ({ ...taskMarkers(x, t)[0], label: `${x.allocation.quantity} ${t('servings')}, ${x.allocation.listing.area}` }))} /></div>
          )}
          <Async query={current} loadingLabel={t('Looking for tasks')}>
            {(rows) => (rows.length === 0 ? (
              <NothingToClaim tab={tab} all={all} onAll={() => setAll(true)} user={user} status={status.data} />
            ) : (
              <div className="stagger grid items-start gap-4 xl:grid-cols-2">
                {tab === 'single'
                  ? rows.map((task) => (
                    <div key={task.id} className="min-w-0">
                      <TaskCard task={task} action={<Button className="flex-[2]" size="lg" loading={pending === `t${task.id}`} disabled={!!pending || task.fitsYourVehicle === false} onClick={() => claim(task)}>{t('Claim')}</Button>} />
                      {problems[`t${task.id}`] && <Notice tone="warn" className="pop-in mt-2" role="alert">{problems[`t${task.id}`]}</Notice>}
                    </div>
                  ))
                  : rows.map((trip) => <TripCard key={`${trip.ngoId}-${trip.taskIds[0]}`} trip={trip} claiming={pending === `n${trip.taskIds[0]}`} busy={!!pending} problem={problems[`n${trip.taskIds[0]}`]} onClaim={() => claimTrip(trip)} />)}
              </div>
            ))}
          </Async>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------- my tasks

function History() {
  const t = useT();
  const servings = useServings();
  const query = useApi(() => taskApi.mine('DELIVERED,CANCELLED'), []);
  const paging = usePages(query.data ?? [], 10);
  return (
    <Async query={query} loadingLabel={t('Loading history')}>
      {(rows) => (rows.length === 0 ? <EmptyState compact icon={ListChecks} title={t('No finished tasks yet')}>{t('Delivered and cancelled tasks are kept here.')}</EmptyState> : (
        <>
          <ul className="stagger grid gap-3 xl:grid-cols-2">
            {paging.slice.map((task) => (
              <li key={task.id} className="min-w-0">
                <Link to={`/rider/tasks/${task.id}`} className="panel flex h-full gap-3.5 p-4">
                  <span className="icon-chip" data-tone={task.status === 'DELIVERED' ? 'green' : 'red'}>{task.status === 'DELIVERED' ? <Check size={18} strokeWidth={2.2} aria-hidden /> : <X size={18} strokeWidth={2.2} aria-hidden />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-start justify-between gap-2">
                      <span className="font-semibold">{t('{servings} to {ngo}', { servings: servings(task.handovers.find((h) => h.type === 'DELIVERY')?.quantity ?? task.allocation.quantity), ngo: task.allocation.request.ngo.name })}</span>
                      <Status value={task.allocation.status} />
                    </span>
                    <span className="text-ink-soft mt-1 block text-sm">{t('From {donor}', { donor: task.allocation.listing.organisation?.name })} · {dateTime(task.updatedAt)}{task.fare?.rs ? ` · Rs ${num(task.fare.rs)}` : ''}</span>
                    <span className="mt-2 block"><JourneyTrail compact status={task.allocation.status} task={task} /></span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="panel mt-3 overflow-hidden empty:hidden"><Pagination {...paging} onChange={paging.setPage} /></div>
        </>
      ))}
    </Async>
  );
}

export function MyTasks() {
  const t = useT();
  useTitle(t('My tasks'));
  const { user } = useAuth();
  const [tab, setTab] = useState('active');
  const work = useActiveWork();
  useLiveLocation(user.volunteerProfile.onDuty);
  return (
    <>
      <Title icon={ListChecks} description={t('Your claimed tasks, step by step, and what you have delivered.')}>{t('My tasks')}</Title>
      <div className="mb-5"><Tabs label={t('Show')} value={tab} onChange={setTab} options={[['active', t('Active'), work.data?.count], ['history', t('History')]]} /></div>
      {tab === 'active'
        ? <ActiveWork query={work} emptyAction={<Link className="btn btn-primary btn-lg" to="/rider/available">{t('Find tasks')}</Link>} />
        : <History />}
      {tab === 'active' && <ContinueBar work={work} />}
    </>
  );
}

// ---------------------------------------------------------------- organisations

function ApplyDialog({ organisation, onClose, onDone }) {
  const t = useT();
  const [note, setNote] = useState('');
  const [run, pending] = useAction();
  return (
    <Modal open onClose={onClose} title={t('Apply to {name}', { name: organisation.name })}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => riderApi.apply(organisation.id, note.trim()), { success: t('Application sent.'), onDone: async () => { onClose(); await onDone(); } }); }} className="grid gap-4">
        <div className="bg-green-soft text-green-deep flex gap-3 rounded-lg p-3.5 text-[0.93rem]">
          <HandHeart size={19} className="mt-0.5 shrink-0" aria-hidden />
          <p>{t('The NGO checks your details and documents. When it approves you, it takes responsibility for you and you answer to it during deliveries. The NGO pays you per completed ride.')}</p>
        </div>
        <Field label={t('Note to the organisation')} optional><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <div className="flex flex-wrap justify-end gap-2"><Button variant="quiet" size="lg" onClick={onClose}>{t('Go back')}</Button><Button type="submit" size="lg" loading={!!pending}>{t('Send application')}</Button></div>
      </form>
    </Modal>
  );
}

const SLOT = ['PENDING', 'APPROVED', 'SUSPENDED'];

export function RiderOrganisations() {
  const t = useT();
  useTitle(t('My NGOs'));
  const { user, refresh } = useAuth();
  const [search, setSearch] = useState('');
  const applications = useApi(() => riderApi.applications(), [], { poll: 40_000 });
  const organisations = useApi(() => riderApi.organisations({ type: 'NGO' }), []);
  const adminChecked = user.volunteerProfile.adminCheckStatus === 'VERIFIED';
  const [applyTo, setApplyTo] = useState(null);
  const [leaving, setLeaving] = useState(null);
  const [run, pending] = useAction();
  const reload = async () => { await applications.reload(); await refresh(); };
  const used = applications.data?.filter((a) => SLOT.includes(a.status)).length ?? 0;
  const taken = new Map((applications.data ?? []).map((a) => [a.organisation.id, a]));
  const needle = search.trim().toLowerCase();
  // Every NGO is listed; one already applied to shows "Already applied" instead of Apply (item 34)
  const choices = (organisations.data ?? []).filter((o) => !needle || `${o.name} ${o.area}`.toLowerCase().includes(needle));
  const paging = usePages(choices, 8);

  return (
    <>
      <Title icon={Building2} description={t('Apply to up to 3 NGOs. One approval is enough to start riding.')}>{t('My NGOs')}</Title>
      {!adminChecked && (
        <Notice tone="sand" className="mb-5" title={t('Admin check first')}>
          {t('An administrator checks your CNIC, name, driving licence and vehicle papers (usually within 24 hours). After that you can apply to up to 3 NGOs.')}{' '}
          <Link to="/rider/profile" className="font-bold underline">{t('Check your documents')}</Link>
        </Notice>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Board title={t('Your NGOs')} icon={HandHeart} action={<span className="text-ink-soft text-sm font-semibold tabular-nums">{t('{used} of 3 places used', { used })}</span>}>
          <div className="mb-5 grid grid-cols-3 gap-2" aria-hidden>
            {[0, 1, 2].map((i) => (
              <span key={i} className={cx('grid h-11 place-items-center rounded-lg border text-sm font-bold transition-colors duration-500', i < used ? 'border-green bg-green text-cream' : 'border-sand-deep text-ink-soft border-dashed')}>
                {i < used ? <Check size={17} /> : i + 1}
              </span>
            ))}
          </div>
          <Async query={applications}>
            {(rows) => (rows.length === 0 ? <EmptyState compact icon={Building2} title={t('No applications yet')}>{t('Apply to up to 3 NGOs below. One approval lets you start.')}</EmptyState> : (
              <ul className="stagger grid gap-3">
                {rows.map((a) => (
                  <li key={a.id} className="border-line rounded-lg border p-4">
                    <div className="flex items-start gap-3">
                      <Avatar name={a.organisation.name} square />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0"><p className="font-semibold">{a.organisation.name}</p><p className="text-ink-soft text-sm">{t(ORG_TYPE_LABEL[a.organisation.type])} · {a.organisation.area}</p></div>
                          <Status value={a.status} label={a.status === 'REJECTED' ? t('Not accepted') : undefined} />
                        </div>
                        {a.decisionReason && <p className="mt-1 text-sm">{t('Reason')}: {a.decisionReason}</p>}
                        {a.canApplyAgainFrom && <p className="text-ink-soft mt-1 text-sm">{t('You can apply again from {date}.', { date: date(a.canApplyAgainFrom) })}</p>}
                        <p className="text-ink-soft mt-1 text-sm">{t('Applied {date}', { date: date(a.appliedAt) })}</p>
                        {SLOT.includes(a.status) && <Button variant="quiet" className="mt-3 min-h-12" onClick={() => setLeaving(a)}>{a.status === 'PENDING' ? t('Withdraw application') : t('Leave')}</Button>}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ))}
          </Async>
        </Board>

        <Board title={t('Apply to an NGO')} icon={Building2} tone="blue" pad={false}>
          <div className="border-line grid gap-3 border-b p-4">
            {used >= 3 && <Notice tone="sand">{t('All 3 places are used. Leave or withdraw one to apply elsewhere.')}</Notice>}
            <SearchInput value={search} onChange={setSearch} placeholder={t('Search NGO name or area')} label={t('Search')} />
          </div>
          <Async query={organisations}>
            {() => (choices.length === 0 ? <div className="p-4"><EmptyState compact icon={Building2} title={t('No NGOs match')}>{t('Try another name or area.')}</EmptyState></div> : (
              <>
                <ul className="divide-line stagger divide-y">
                  {paging.slice.map((o) => (
                    <li key={o.id} className="hover:bg-sand flex items-center gap-3 px-4 py-3.5 transition-colors duration-200">
                      <Avatar name={o.name} square />
                      <div className="min-w-0 flex-1"><p className="font-semibold">{o.name}</p><p className="text-ink-soft text-sm">{t(ORG_TYPE_LABEL[o.type])} · {o.area}</p></div>
                      {(() => {
                        const mine = taken.get(o.id);
                        if (mine && SLOT.includes(mine.status)) return <Tag tone="info" icon={false} className="shrink-0">{mine.status === 'PENDING' ? t('Already applied') : mine.status === 'APPROVED' ? t('Your NGO') : t('Blocked you')}</Tag>;
                        if (mine?.canApplyAgainFrom) return <span className="text-ink-soft shrink-0 text-sm">{t('Again from {date}', { date: date(mine.canApplyAgainFrom) })}</span>;
                        return <Button className="min-h-12 shrink-0" disabled={!adminChecked || used >= 3 || user.volunteerProfile.approvalStatus === 'REJECTED' || !user.volunteerProfile.conductAcceptedAt} onClick={() => setApplyTo(o)}>{t('Apply')}</Button>;
                      })()}
                    </li>
                  ))}
                </ul>
                <Pagination {...paging} onChange={paging.setPage} />
              </>
            ))}
          </Async>
        </Board>
      </div>
      {applyTo && <ApplyDialog organisation={applyTo} onClose={() => setApplyTo(null)} onDone={reload} />}
      <ConfirmDialog open={!!leaving} onClose={() => setLeaving(null)} title={leaving?.status === 'PENDING' ? t('Withdraw this application?') : t('Leave this organisation?')} confirmLabel={leaving?.status === 'PENDING' ? t('Withdraw') : t('Leave')} danger pending={!!pending}
        onConfirm={() => run(() => riderApi.leave(leaving.id), { success: t('Done.'), onDone: reload })}>
        {leaving?.status === 'APPROVED' && t('If this is your only approval, you will not be able to claim tasks until another organisation approves you.')}
        {leaving?.status === 'SUSPENDED' && t('Leaving while suspended still means you must wait before applying again.')}
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- record

/** Badges as round medals that pop in one after another. */
export function BadgeShelf({ badges }) {
  const t = useT();
  if (!badges?.length) return <p className="text-ink-soft">{t('Your first delivery earns your first badge.')}</p>;
  return (
    <ul className="stagger grid grid-cols-2 gap-4 sm:grid-cols-3">
      {badges.map((b) => (
        <li key={b.code} className="group flex flex-col items-center gap-2 text-center">
          <span className="from-clay to-clay-soft text-ink ring-clay-soft grid size-16 place-items-center rounded-full bg-gradient-to-br shadow-[var(--shadow-card)] ring-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-105" aria-hidden><Award size={28} /></span>
          <span className="text-sm font-semibold">{b.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function RiderRecord() {
  const t = useT();
  useTitle(t('My record'));
  const { user } = useAuth();
  const query = useApi(() => riderApi.myRecord(), []);
  const reliability = useApi(() => reliabilityApi.mine(), []);
  const earnings = useApi(() => riderApi.earnings(), []);
  const rel = reliability.data;
  return (
    <Async query={query}>
      {(r) => (
        <>
          <div className="@container mb-6">
            <div className="grid gap-5 @5xl:grid-cols-[minmax(0,1fr)_21rem]">
              <CommandBanner
                className="!mb-0"
                hello={user.name.split(' ')[0]}
                kicker={t('My record')}
                statement={r.deliveries > 0 ? t('{n} deliveries and counting.', { n: num(r.deliveries) }) : t('Your record starts with your first delivery.')}
                action={<Link className="btn btn-accent" to="/rider/earnings"><Wallet size={16} aria-hidden />{t('See earnings')}</Link>}
                figures={[
                  { label: t('Deliveries'), value: r.deliveries },
                  { label: t('Servings delivered'), value: r.servingsDelivered },
                  { label: t('On time (%)'), value: r.onTimeRate === null ? '-' : r.onTimeRate },
                  { label: t('Badges'), value: r.badges?.length ?? 0 },
                ]}
                label={t('Every delivery builds your record')}
                side={false} />
              <Board title={t('Rating')} icon={Star} tone="violet" className="h-full [&>div]:flex [&>div]:h-full [&>div]:flex-col [&>div]:justify-center">
                {r.ratings.average === null
                  ? <p className="text-ink-soft text-[0.92rem]">{t('Your average appears after {n} ratings. You have {count}.', { n: r.ratings.shownFrom, count: r.ratings.count })}</p>
                  : <p className="flex items-center gap-4"><span className="font-display text-5xl leading-none font-bold">{r.ratings.average}</span><span><Stars value={r.ratings.average} /><span className="text-ink-soft block text-sm">{t('{n} ratings', { n: r.ratings.count })}</span></span></p>}
                {rel && (
                  <div className="border-line mt-4 border-t pt-4">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-display text-2xl leading-none font-semibold tabular-nums">{rel.score ?? t('New')}{rel.score !== null && <span className="text-ink-soft text-sm font-medium"> / 100</span>}</p>
                      <Status value={rel.level} />
                    </div>
                    {rel.score !== null && <div className="bg-sand-deep/60 mt-2.5 h-2 overflow-hidden rounded-full"><span className="bg-green block h-full rounded-full" style={{ width: `${Math.max(2, rel.score)}%` }} /></div>}
                    <p className="text-ink-soft mt-2 text-[0.82rem]">{rel.explanation}</p>
                  </div>
                )}
              </Board>
            </div>
          </div>

          <Glance title={t('Things that count against you')} items={[
            { label: t('Late or failed'), value: r.lateDeliveries },
            { label: t('Lost on the way'), value: r.lostInTransit },
            { label: t('Quality rejections'), value: r.qualityRejections },
            { label: t('No-shows'), value: r.noShows },
            { label: t('To be paid (Rs)'), value: earnings.data ? num(earnings.data.unpaidRs) : '-' },
          ]} />

          <Columns aside={(
            <>
              <Panel>
                <div className="flex items-center gap-3.5">
                  <Avatar name={r.name} size="lg" />
                  <div className="min-w-0 flex-1"><h2 className="truncate text-lg">{r.name}</h2><p className="text-ink-soft text-sm">{t('Food Rider')}</p></div>
                </div>
                <Facts className="border-line mt-4 border-t pt-4" items={[
                  [t('Standing'), <Status key="w" value={r.warning} />], [t('Vehicle'), r.vehicleType && t(VEHICLE_LABEL[r.vehicleType])], [t('Carries'), r.maxServings && t('{n} servings', { n: r.maxServings })],
                ]} />
              </Panel>
              <Shortcuts title={t('Quick links')} items={[
                { to: '/rider/earnings', icon: Wallet, tone: 'clay', label: earnings.data ? t('Earned Rs {total}', { total: num(earnings.data.totalRs) }) : t('See earnings'), hint: earnings.data ? t('Rs {owed} still to be paid · {n} rides', { owed: num(earnings.data.unpaidRs), n: earnings.data.rides.length }) : undefined },
                { to: '/rider/reports', icon: TriangleAlert, tone: 'blue', label: t('Reports you have sent') },
              ]} />
            </>
          )}>
            <Board title={t('Badges')} icon={BadgeCheck}>
              <BadgeShelf badges={r.badges} />
            </Board>
            <Board title={t('Cancellations')} icon={TriangleAlert} tone="clay">
              <p className="flex flex-wrap items-center gap-2">{t('{n} late in the last {days} days', { n: r.cancellations.lateInWindow, days: r.cancellations.windowDays })} <Status value={r.cancellations.level} /></p>
              <p className="text-ink-soft mt-1 text-sm">{r.cancellations.rule}</p>
              {r.shortfalls?.length > 0 && <p className="mt-2 text-sm">{t('Deliveries where less food arrived than was picked up: {n}. Your NGO and the admin can see the reasons.', { n: r.shortfalls.length })}</p>}
            </Board>
            <Board title={t('Your NGOs')} icon={Building2} tone="blue" pad={false} action={<Link to="/rider/organisations" className="link inline-flex min-h-12 items-center text-sm">{t('Manage')}</Link>}>
              {r.organisations.length === 0 ? <p className="text-ink-soft px-5 py-4 text-sm">{t('Not approved by any NGO yet.')}</p> : (
                <ul className="divide-line divide-y">{r.organisations.map((o) => <li key={o.id} className="flex items-center gap-3 px-5 py-3"><Avatar name={o.name} size="sm" square /><span className="min-w-0 flex-1 truncate">{o.name}</span><Status value={o.status} /></li>)}</ul>
              )}
            </Board>
          </Columns>
        </>
      )}
    </Async>
  );
}
