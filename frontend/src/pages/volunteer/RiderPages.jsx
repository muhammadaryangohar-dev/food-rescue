// Food Rider screens (role VOLUNTEER), built for a phone held in one hand.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Award, Bike, ChevronRight, MapPin, PackageSearch, RefreshCw, Route as RouteIcon } from 'lucide-react';
import { reliabilityApi, riderApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { useLiveLocation } from '../../hooks/useLiveLocation.js';
import { DOCUMENT_LABEL, ORG_TYPE_LABEL, VEHICLE_LABEL } from '../../lib/constants.js';
import { date, dateTime, km, num, servings, time } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, EmptyState, Facts, Field, Modal, Notice, Panel, SearchInput, Select, Status, Tabs, Tag, Urgency, Pagination, usePages, cx } from '../../components/ui/index.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { Deadline, Reliability, VerificationNotice } from '../../components/domain/Common.jsx';
import { Stars } from '../../components/domain/RatingPanel.jsx';
import { Welcome } from '../../components/ui/dashboard.jsx';
import { claimProblem, taskMarkers } from '../shared/TaskDetail.jsx';

const Title = ({ children, action }) => (
  <div className="mb-3 flex items-center justify-between gap-3">
    <h1 className="text-[1.7rem] font-bold">{children}</h1>
    {action}
  </div>
);

// ---------------------------------------------------------------- live location (item 50)

// While on duty the phone's position is sent every 15 s (hooks/useLiveLocation.js); the
// restaurant and NGO see it only during the rider's active task.
export { useLiveLocation };

/** Where the rider stands: admin check, NGOs, missing documents, the next step (item 29). */
function StatusCard() {
  const query = useApi(() => riderApi.myStatus(), [], { poll: 60_000 });
  const st = query.data;
  if (!st) return null;
  const tone = st.accountStatus === 'REJECTED' ? 'bad' : st.canWork ? 'good' : 'sand';
  return (
    <Notice tone={tone} className="mt-3" title={st.canWork ? 'You can ride' : st.adminCheck.status !== 'VERIFIED' ? 'Waiting for the admin check' : 'Waiting for an NGO'}>
      <p>{st.nextStep}</p>
      <p className="mt-1 text-sm">Admin check: <strong>{st.adminCheck.status === 'VERIFIED' ? 'passed' : st.adminCheck.status === 'REJECTED' ? 'not passed' : 'waiting'}</strong>{st.adminCheck.reason ? ` (${st.adminCheck.reason})` : ''} · NGOs approved: <strong>{st.approvedNgos.length ? st.approvedNgos.map((n) => n.name).join(', ') : 'none yet'}</strong> · places used {st.places.used} of {st.places.max}</p>
      {st.missingDocuments.length > 0 && <p className="mt-1 text-sm">Still needed: {st.missingDocuments.map((d) => DOCUMENT_LABEL[d] ?? 'Driving licence number').join(', ')}. <Link to="/rider/profile" className="font-bold underline">Add them in your profile</Link>.</p>}
      {st.warnings.cancellations.level !== 'NONE' && <p className="mt-1 text-sm">Late cancellations: {st.warnings.cancellations.lateInWindow} in {st.warnings.cancellations.windowDays} days ({st.warnings.cancellations.level === 'BLOCKED' ? 'an NGO blocked you' : 'warning'}).</p>}
      {st.canApply && st.approvedNgos.length === 0 && <Link to="/rider/organisations" className="btn btn-primary btn-sm mt-2">Apply to NGOs</Link>}
    </Notice>
  );
}

// ---------------------------------------------------------------- availability

function DutySwitch() {
  const { user, refresh } = useAuth();
  const on = !!user.volunteerProfile.onDuty;
  const [run, pending] = useAction();
  const toggle = () => run(() => riderApi.setDuty(!on), { success: on ? 'You are off duty.' : 'You are on duty. You can claim tasks now.', onDone: refresh });
  return (
    <div className={cx('panel p-5', on && '!border-green/25')}>
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-display flex items-center gap-2 text-lg font-semibold"><span aria-hidden className={cx('size-2 rounded-full', on ? 'bg-[#1d9a63]' : 'bg-[#9aa39c]')} />{on ? "You're on duty" : "You're off duty"}</p>
          <p className="mt-1 text-sm">{on ? 'You get task alerts and can claim.' : 'Switch on to claim tasks and get alerts.'}</p>
        </div>
        <button type="button" role="switch" aria-checked={on} aria-label="On duty" onClick={toggle} disabled={!!pending || (!on && !user.volunteerProfile.conductAcceptedAt)}
          className={cx('relative h-11 w-20 shrink-0 cursor-pointer rounded-full border-2 transition-colors disabled:cursor-not-allowed disabled:opacity-60', on ? 'border-green bg-green' : 'border-ink-soft bg-white')}>
          <span aria-hidden className={cx('absolute top-1 left-1 size-8 rounded-full transition-transform', on ? 'translate-x-9 bg-white' : 'bg-ink-soft')} />
        </button>
      </div>
      {!user.volunteerProfile.conductAcceptedAt && <p className="mt-3 text-sm">Accept the code of conduct in <Link to="/rider/profile" className="font-bold underline">your profile</Link> first.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- task and trip cards

export function TaskCard({ task, action }) {
  const { listing, request } = task.allocation;
  return (
    <Panel className={cx(task.nearExpiry && '!border-2 !border-danger')}>
      <div className="flex flex-wrap items-center gap-2">
        <Urgency hoursLeft={task.hoursLeft} nearExpiry={task.nearExpiry} />
        {task.fromYourOrganisation && <Tag tone="good">Your NGO</Tag>}
        {task.fitsYourVehicle === false && <Tag tone="bad">Too big for your vehicle</Tag>}
        {task.status !== 'OPEN' && <Status value={task.status} />}
      </div>
      <p className="font-display mt-2 text-xl font-bold">{servings(task.allocation.quantity)} · {listing.category?.name}</p>
      <ol className="relative mt-3 space-y-3 border-l-2 border-dashed border-sand-deep pl-5">
        <li><span aria-hidden className="absolute -left-[7px] mt-1.5 size-3 rounded-full bg-green" /><span className="block text-xs font-semibold text-ink-soft">Pickup</span><span className="font-semibold">{listing.organisation?.name}</span>, {listing.area}</li>
        <li className="relative"><span aria-hidden className="absolute top-1.5 -left-[27px] size-3 rounded-full bg-clay-ink" /><span className="block text-xs font-semibold text-ink-soft">Drop-off</span><span className="font-semibold">{request.ngo.name}</span>, {request.ngo.area}</li>
      </ol>
      <p className="mt-3 text-sm text-ink-soft">
        {task.distanceFromYouKm != null && `${km(task.distanceFromYouKm)} from you · `}{task.distanceKm !== null && `${km(task.distanceKm)} ${task.distanceSource === 'ROAD' ? 'by road' : 'apart'} · `}pick up by {dateTime(task.allocation.pickupDeadline)}{task.fare?.estimateRs ? ` · about Rs ${task.fare.estimateRs}` : ''}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {action}
        <Link className="btn btn-quiet flex-1" to={`/rider/tasks/${task.id}`}>Details <ChevronRight size={16} aria-hidden /></Link>
      </div>
    </Panel>
  );
}

function TripCard({ trip, onClaim, claiming, problem }) {
  return (
    <Panel className={cx(trip.nearExpiry && '!border-2 !border-danger')}>
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone="info" icon={RouteIcon}>{trip.taskIds.length} pickups, 1 drop-off</Tag>
        {trip.fullMeal && <Tag tone="active" icon={false}>Full meal</Tag>}
        {trip.nearExpiry && <Tag tone="bad">Urgent food</Tag>}
        {trip.fitsYourVehicle === false && <Tag tone="bad">Too big for your vehicle</Tag>}
      </div>
      <p className="font-display mt-2 text-xl font-bold">{servings(trip.totalServings)} to {trip.ngo.name}</p>
      <p className="text-sm text-ink-soft">{trip.categories.join(' + ')}</p>
      {trip.totalKm !== null && <p className="text-sm text-ink-soft">About {trip.totalKm} km, {trip.totalMinutes} min between stops</p>}
      <ol className="mt-3 divide-y divide-line border-y border-line">
        {trip.stops.map((s) => (
          <li key={s.order} className="flex gap-3 py-2.5">
            <span className={cx('grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold text-cream', s.type === 'DROPOFF' ? 'bg-clay-ink' : 'bg-green')}>{s.order}</span>
            <div className="min-w-0">
              <p className="font-semibold">{s.type === 'DROPOFF' ? `Drop off: ${s.ngoName}` : s.donorName}</p>
              <p className="text-sm text-ink-soft">{s.area}{s.type === 'PICKUP' && ` · ${s.servings} × ${s.category} · by ${time(s.collectBy)}`}{s.legKm > 0 && ` · ${s.legKm} km on`}</p>
            </div>
          </li>
        ))}
      </ol>
      {problem && <Notice tone="warn" className="mt-3" role="alert">{problem}</Notice>}
      <Button className="mt-3 w-full" size="lg" loading={claiming} disabled={trip.fitsYourVehicle === false} onClick={onClaim}>Claim whole trip</Button>
      <p className="mt-2 text-sm text-ink-soft">All stops are claimed together, and you can hold no other task.</p>
    </Panel>
  );
}

function ActiveTrip({ trip }) {
  const markers = [];
  const pickups = trip.stops.filter((s) => s.type === 'PICKUP');
  pickups.forEach((s) => markers.push({ ...taskMarkers(s.task)[0], mark: String(s.order) }));
  if (pickups[0]) markers.push({ ...taskMarkers(pickups[0].task)[1], mark: String(trip.stops.length) });
  const next = pickups.find((s) => s.task.status !== 'PICKED_UP');
  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-2">
        <Tag tone="active" icon={RouteIcon}>Your trip</Tag>
        {trip.fullMeal && <Tag tone="info" icon={false}>Full meal</Tag>}
      </div>
      <p className="font-display mt-2 text-xl font-bold">{servings(trip.totalServings)} to {trip.ngo.name}</p>
      <p className="mb-3 text-sm text-ink-soft">{trip.pickedUp} of {pickups.length} pickups done</p>
      <LeafletMap markers={markers} route height={360} label="Trip stops" />
      <ol className="mt-3 space-y-2">
        {trip.stops.map((s) => {
          if (s.type === 'DROPOFF') {
            return (
              <li key={s.order} className="rounded-md border-2 border-line p-3">
                <p className="font-semibold">{s.order}. Drop off: {s.ngoName}</p>
                <p className="text-sm">{s.address ? `${s.address}, ` : ''}{s.area}</p>
                {!next && <p className="mt-1 text-sm font-semibold text-green">All collected. At the NGO, open each task and press "I have arrived" for its delivery code.</p>}
              </li>
            );
          }
          const t = s.task;
          const isNext = next?.order === s.order;
          return (
            <li key={s.order}>
              <Link to={`/rider/tasks/${t.id}`} className={cx('flex items-center gap-3 rounded-md border-2 p-3', isNext ? 'border-green bg-green-soft' : 'border-line')}>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{s.order}. {t.allocation.listing.organisation?.name}{isNext && ' (next)'}</span>
                  <span className="block text-sm">{t.allocation.listing.address ?? t.allocation.listing.area}</span>
                  <span className="block text-sm text-ink-soft">{servings(t.allocation.quantity)}{t.status === 'CLAIMED' && t.claimDeadline && ` · by ${time(t.claimDeadline)}`}</span>
                </span>
                <Status value={t.status} label={t.status === 'PICKED_UP' ? 'Collected' : undefined} />
                <ChevronRight size={18} aria-hidden />
              </Link>
            </li>
          );
        })}
      </ol>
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
  return (
    <Async query={query} loadingLabel="Loading your tasks">
      {(work) => (work.count === 0 ? <EmptyState compact icon={Bike} title="No active tasks" action={emptyAction}>Claimed tasks show here with their addresses and code entry.</EmptyState> : (
        <div className="grid gap-3">
          {work.routes.map((t) => <ActiveTrip key={t.ngoId} trip={t} />)}
          {work.singles.map((t) => (
            <div key={t.id}>
              <TaskCard task={t} action={<Link className="btn btn-primary flex-[2]" to={`/rider/tasks/${t.id}`}>{t.status === 'LOCKED' ? 'Locked: see why' : t.handoverStep === 'AT_RESTAURANT' ? 'Show pickup code' : t.handoverStep === 'AT_NGO' ? 'Enter delivery code' : t.status === 'PICKED_UP' ? 'Arrived at the NGO?' : 'Arrived at the restaurant?'}</Link>} />
              {t.status === 'CLAIMED' && t.claimDeadline && <p className="mt-1.5 px-1 text-sm"><Deadline at={t.claimDeadline} prefix="Claim runs out " /></p>}
            </div>
          ))}
        </div>
      ))}
    </Async>
  );
}

// ---------------------------------------------------------------- home

export function RiderHome() {
  useTitle('Rider home');
  const { user } = useAuth();
  const work = useActiveWork();
  const available = useApi(() => taskApi.available(false), [], { poll: 40_000, enabled: user.verified });
  const record = useApi(() => riderApi.myRecord(), []);
  const urgent = available.data?.filter((t) => t.nearExpiry).length ?? 0;
  useLiveLocation(user.volunteerProfile.onDuty);

  return (
    <>
      <Welcome hello="Assalam-o-alaikum" title={user.name.split(' ')[0]} description={`${VEHICLE_LABEL[user.volunteerProfile.vehicleType] ?? 'Food Rider'}${user.volunteerProfile.maxServings ? ` · carries up to ${user.volunteerProfile.maxServings} servings` : ''}`} />
      <StatusCard />
      {user.verified && <div className="mt-3"><DutySwitch /></div>}
      {record.data && record.data.warning !== 'NONE' && (
        <Notice tone={record.data.warning === 'WARNING' ? 'warn' : 'bad'} className="mt-3" title={record.data.warning === 'SUSPENDED' ? 'You cannot claim new tasks' : record.data.warning === 'FINAL_WARNING' ? 'Final warning' : 'Warning'}>
          You have {record.data.noShows} no-show(s). {record.data.warning === 'SUSPENDED' ? 'An administrator must reset this.' : 'Release tasks early if you cannot make it.'}
        </Notice>
      )}

      {record.data && (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[['Deliveries', num(record.data.deliveries)], ['Servings', num(record.data.servingsDelivered)], ['On time', record.data.onTimeRate === null ? '-' : `${record.data.onTimeRate}%`]].map(([label, value]) => (
            <div key={label} className="panel p-3"><dd className="font-display text-2xl font-extrabold">{value}</dd><dt className="text-ink-soft text-xs font-semibold">{label}</dt></div>
          ))}
        </dl>
      )}

      {user.verified && (
        <Link to="/rider/available" className="panel hover:!border-green mt-3 flex items-center gap-4 p-4">
          <span className="bg-green-soft text-green grid size-11 shrink-0 place-items-center rounded-md" aria-hidden><PackageSearch size={20} strokeWidth={1.8} /></span>
          <span className="flex-1">
            <span className="font-display block text-lg font-bold">{available.data ? `${available.data.length} task${available.data.length === 1 ? '' : 's'} from your NGOs` : 'Find tasks'}</span>
            <span className="text-ink-soft text-sm">{urgent ? `${urgent} urgent: collect soon` : 'Single pickups and pooled trips'}</span>
          </span>
          <ChevronRight aria-hidden />
        </Link>
      )}

      <h2 className="mt-6 mb-3 text-xl font-bold">Your active work</h2>
      <ActiveWork query={work} />
    </>
  );
}

// ---------------------------------------------------------------- find tasks

export function AvailableTasks() {
  useTitle('Find tasks');
  const { user } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'trips' ? 'trips' : 'single';
  const [all, setAll] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const tasks = useApi(() => taskApi.available(all), [all], { poll: 30_000, enabled: user.verified });
  const trips = useApi(() => taskApi.trips(all), [all], { poll: 30_000, enabled: user.verified });
  const [problems, setProblems] = useState({});
  const [run, pending] = useAction();
  const current = tab === 'trips' ? trips : tasks;
  const reload = () => { tasks.reload(); trips.reload(); };
  const failed = (key) => (error) => { setProblems((p) => ({ ...p, [key]: claimProblem(error) })); reload(); return true; };
  useLiveLocation(user.volunteerProfile.onDuty);

  const claim = (t) => run(() => taskApi.claim(t.id), { key: `t${t.id}`, success: 'Task claimed.', onDone: () => navigate(`/rider/tasks/${t.id}`), onError: failed(`t${t.id}`) });
  const claimTrip = (trip) => run(() => taskApi.claimTrip(trip.ngoId, trip.taskIds), { key: `n${trip.taskIds[0]}`, success: 'Trip claimed. Your stops are in My tasks.', onDone: () => navigate('/rider/tasks'), onError: failed(`n${trip.taskIds[0]}`) });

  return (
    <>
      <Title action={<Button variant="quiet" size="sm" onClick={reload}><RefreshCw size={15} aria-hidden />Refresh</Button>}>Find tasks</Title>
      <VerificationNotice />
      {user.verified && (
        <>
          {!user.volunteerProfile.onDuty && <div className="mb-4"><DutySwitch /></div>}
          <Tabs label="Kind of task" value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} options={[['single', 'Single tasks', tasks.data?.length], ['trips', 'Pooled trips', trips.data?.length]]} />
          <Checkbox className="my-3" label="Show pickups outside my work radius too" checked={all} onChange={(e) => setAll(e.target.checked)} />
          {tab === 'single' && tasks.data?.length > 0 && (
            <>
              <Button variant="quiet" size="sm" className="mb-3" onClick={() => setShowMap((s) => !s)} aria-expanded={showMap}><MapPin size={15} aria-hidden />{showMap ? 'Hide map' : 'See pickup areas on a map'}</Button>
              {showMap && <div className="mb-3"><LeafletMap height={340} label="Pickup areas" markers={tasks.data.map((t) => ({ ...taskMarkers(t)[0], label: `${t.allocation.quantity} servings, ${t.allocation.listing.area}` }))} /></div>}
            </>
          )}
          <Async query={current} loadingLabel="Looking for tasks">
            {(rows) => (rows.length === 0 ? (
              <EmptyState icon={PackageSearch} title={tab === 'trips' ? 'No pooled trips right now' : 'No tasks right now'} action={!all && <Button variant="quiet" onClick={() => setAll(true)}>Search everywhere</Button>}>
                You see the tasks of the NGOs that approved you. Tasks bigger than your vehicle ({user.volunteerProfile.maxServings ?? 'no limit'} servings) are shown but cannot be claimed.
              </EmptyState>
            ) : (
              <div className="grid gap-3">
                {tab === 'single'
                  ? rows.map((t) => (
                    <div key={t.id}>
                      <TaskCard task={t} action={<Button className="flex-[2]" loading={pending === `t${t.id}`} disabled={t.fitsYourVehicle === false} onClick={() => claim(t)}>Claim</Button>} />
                      {problems[`t${t.id}`] && <Notice tone="warn" className="mt-2" role="alert">{problems[`t${t.id}`]}</Notice>}
                    </div>
                  ))
                  : rows.map((trip) => <TripCard key={`${trip.ngoId}-${trip.taskIds[0]}`} trip={trip} claiming={pending === `n${trip.taskIds[0]}`} problem={problems[`n${trip.taskIds[0]}`]} onClaim={() => claimTrip(trip)} />)}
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
  const query = useApi(() => taskApi.mine('DELIVERED,CANCELLED'), []);
  const paging = usePages(query.data ?? [], 10);
  return (
    <Async query={query} loadingLabel="Loading history">
      {(rows) => (rows.length === 0 ? <EmptyState compact title="No finished tasks yet" /> : (
        <div className="panel overflow-hidden">
          <ul className="divide-y divide-line">
            {paging.slice.map((t) => (
              <li key={t.id}>
                <Link to={`/rider/tasks/${t.id}`} className="block p-4 hover:bg-sand/50">
                  <span className="flex justify-between gap-3"><span className="font-semibold">{servings(t.handovers.find((h) => h.type === 'DELIVERY')?.quantity ?? t.allocation.quantity)} to {t.allocation.request.ngo.name}</span><Status value={t.allocation.status} /></span>
                  <span className="mt-1 block text-sm text-ink-soft">From {t.allocation.listing.organisation?.name} · {dateTime(t.updatedAt)}</span>
                  <span className="mt-2 block"><JourneyTrail compact status={t.allocation.status} task={t} /></span>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination {...paging} onChange={paging.setPage} />
        </div>
      ))}
    </Async>
  );
}

export function MyTasks() {
  useTitle('My tasks');
  const { user } = useAuth();
  const [tab, setTab] = useState('active');
  const work = useActiveWork();
  useLiveLocation(user.volunteerProfile.onDuty);
  return (
    <>
      <Title>My tasks</Title>
      <div className="mb-3"><Tabs value={tab} onChange={setTab} options={[['active', 'Active', work.data?.count], ['history', 'History']]} /></div>
      {tab === 'active' ? <ActiveWork query={work} emptyAction={<Link className="btn btn-primary" to="/rider/available">Find tasks</Link>} /> : <History />}
    </>
  );
}

// ---------------------------------------------------------------- organisations

function ApplyDialog({ organisation, onClose, onDone }) {
  const [note, setNote] = useState('');
  const [run, pending] = useAction();
  return (
    <Modal open onClose={onClose} title={`Apply to ${organisation.name}`}>
      <form onSubmit={(e) => { e.preventDefault(); run(() => riderApi.apply(organisation.id, note.trim()), { success: 'Application sent.', onDone: async () => { onClose(); await onDone(); } }); }} className="grid gap-4">
        <p className="text-ink-soft">The NGO checks your details and documents. When it approves you, it takes responsibility for you and you answer to it during deliveries. The NGO pays you per completed ride.</p>
        <Field label="Note to the organisation" optional><textarea className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></Field>
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>Go back</Button><Button type="submit" loading={!!pending}>Send application</Button></div>
      </form>
    </Modal>
  );
}

const SLOT = ['PENDING', 'APPROVED', 'SUSPENDED'];

export function RiderOrganisations() {
  useTitle('My NGOs');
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
      <Title>My NGOs</Title>
      {!adminChecked && <Notice tone="sand" className="mb-4" title="Admin check first">An administrator checks your CNIC, name, driving licence and vehicle papers (usually within 24 hours). After that you can apply to up to 3 NGOs. <Link to="/rider/profile" className="font-bold underline">Check your documents</Link>.</Notice>}
      <h2 className="mb-2 text-xl font-bold">Your NGOs <span className="font-sans text-sm font-normal text-ink-soft">{used} of 3 places used</span></h2>
      <Async query={applications}>
        {(rows) => (rows.length === 0 ? <EmptyState compact title="No applications yet">Apply to up to 3 NGOs below. One approval lets you start.</EmptyState> : (
          <ul className="panel divide-y divide-line">
            {rows.map((a) => (
              <li key={a.id} className="p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div><p className="font-semibold">{a.organisation.name}</p><p className="text-sm text-ink-soft">{ORG_TYPE_LABEL[a.organisation.type]} · {a.organisation.area}</p></div>
                  <Status value={a.status} label={a.status === 'REJECTED' ? 'Not accepted' : undefined} />
                </div>
                {a.decisionReason && <p className="mt-1 text-sm">Reason: {a.decisionReason}</p>}
                {a.canApplyAgainFrom && <p className="mt-1 text-sm text-ink-soft">You can apply again from {date(a.canApplyAgainFrom)}.</p>}
                <p className="mt-1 text-sm text-ink-soft">Applied {date(a.appliedAt)}</p>
                {SLOT.includes(a.status) && <Button variant="quiet" size="sm" className="mt-2" onClick={() => setLeaving(a)}>{a.status === 'PENDING' ? 'Withdraw application' : 'Leave'}</Button>}
              </li>
            ))}
          </ul>
        ))}
      </Async>

      <h2 className="mt-7 mb-2 text-xl font-bold">Apply to an NGO</h2>
      {used >= 3 && <Notice tone="sand" className="mb-3">All 3 places are used. Leave or withdraw one to apply elsewhere.</Notice>}
      <div className="mb-3 flex flex-wrap gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search NGO name or area" />
      </div>
      <Async query={organisations}>
        {() => (choices.length === 0 ? <EmptyState compact title="No NGOs match" /> : (
          <div className="panel overflow-hidden">
            <ul className="divide-y divide-line">
              {paging.slice.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 p-4">
                  <div className="min-w-0"><p className="font-semibold">{o.name}</p><p className="text-sm text-ink-soft">{ORG_TYPE_LABEL[o.type]} · {o.area}</p></div>
                  {(() => {
                    const mine = taken.get(o.id);
                    if (mine && SLOT.includes(mine.status)) return <Tag tone="info" icon={false}>{mine.status === 'PENDING' ? 'Already applied' : mine.status === 'APPROVED' ? 'Your NGO' : 'Blocked you'}</Tag>;
                    if (mine?.canApplyAgainFrom) return <span className="text-ink-soft text-sm">Again from {date(mine.canApplyAgainFrom)}</span>;
                    return <Button size="sm" disabled={!adminChecked || used >= 3 || user.volunteerProfile.approvalStatus === 'REJECTED' || !user.volunteerProfile.conductAcceptedAt} onClick={() => setApplyTo(o)}>Apply</Button>;
                  })()}
                </li>
              ))}
            </ul>
            <Pagination {...paging} onChange={paging.setPage} />
          </div>
        ))}
      </Async>
      {applyTo && <ApplyDialog organisation={applyTo} onClose={() => setApplyTo(null)} onDone={reload} />}
      <ConfirmDialog open={!!leaving} onClose={() => setLeaving(null)} title={leaving?.status === 'PENDING' ? 'Withdraw this application?' : 'Leave this organisation?'} confirmLabel={leaving?.status === 'PENDING' ? 'Withdraw' : 'Leave'} danger pending={!!pending}
        onConfirm={() => run(() => riderApi.leave(leaving.id), { success: 'Done.', onDone: reload })}>
        {leaving?.status === 'APPROVED' && 'If this is your only approval, you will not be able to claim tasks until another organisation approves you.'}
        {leaving?.status === 'SUSPENDED' && 'Leaving while suspended still means you must wait before applying again.'}
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- record

export function RiderRecord() {
  useTitle('My record');
  const query = useApi(() => riderApi.myRecord(), []);
  const reliability = useApi(() => reliabilityApi.mine(), []);
  const earnings = useApi(() => riderApi.earnings(), []);
  return (
    <>
      <Title>My record</Title>
      <Async query={query}>
        {(r) => (
          <div className="grid gap-4">
            <Panel>
              <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-bold">{r.name}</h2><Status value={r.warning} /></div>
              <Facts className="mt-3 !grid-cols-2" items={[
                ['Deliveries', num(r.deliveries)], ['Servings delivered', num(r.servingsDelivered)], ['On time', r.onTimeRate === null ? 'No history yet' : `${r.onTimeRate}%`],
                ['Late or failed', r.lateDeliveries], ['Lost on the way', r.lostInTransit], ['Quality rejections', r.qualityRejections], ['No-shows', r.noShows],
                ['Vehicle', r.vehicleType && VEHICLE_LABEL[r.vehicleType]], ['Carries', r.maxServings && `${r.maxServings} servings`],
              ]} />
            </Panel>
            <Panel>
              <h2 className="text-lg font-bold">Rating</h2>
              {r.ratings.average === null
                ? <p className="mt-1">Your average appears after {r.ratings.shownFrom} ratings. You have {r.ratings.count}.</p>
                : <p className="mt-1 flex items-center gap-3"><span className="font-display text-4xl font-bold">{r.ratings.average}</span><span><Stars value={r.ratings.average} /><span className="block text-sm text-ink-soft">{r.ratings.count} ratings</span></span></p>}
            </Panel>
            <Panel>
              <h2 className="mb-3 text-lg font-bold">Badges</h2>
              {r.badges.length === 0 ? <p className="text-ink-soft">Your first delivery earns your first badge.</p> : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {r.badges.map((b) => (
                    <li key={b.code} className="flex flex-col items-center gap-2 text-center">
                      <span className="grid size-16 place-items-center rounded-full bg-clay text-ink" aria-hidden><Award size={28} /></span>
                      <span className="text-sm font-semibold">{b.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Reliability data={reliability.data} />
            {earnings.data && (
              <Panel>
                <h2 className="text-lg font-bold">Pay per ride</h2>
                <p className="mt-1">Total Rs {num(earnings.data.totalRs)} · still to be paid Rs {num(earnings.data.unpaidRs)}</p>
                <p className="text-ink-soft text-sm">{earnings.data.fareTable.map((x) => (x.toKm ? `${x.fromKm}-${x.toKm} km Rs ${x.rs}` : `over ${x.fromKm} km Rs ${x.rs} + Rs ${x.perExtraKm}/km`)).join(' · ')}. Paid by your NGO for every completed delivery.</p>
                {earnings.data.rides.length > 0 && (
                  <ul className="mt-2 divide-y divide-line text-sm">{earnings.data.rides.slice(0, 8).map((x) => <li key={x.taskId} className="flex justify-between gap-3 py-1.5"><span>{x.from} → {x.ngo} · {km(x.distanceKm)}</span><span>Rs {x.fareRs} {x.paid ? '(paid)' : ''}</span></li>)}</ul>
                )}
              </Panel>
            )}
            <Panel>
              <h2 className="text-lg font-bold">Cancellations</h2>
              <p className="mt-1">{r.cancellations.lateInWindow} late in the last {r.cancellations.windowDays} days <Status value={r.cancellations.level} /></p>
              <p className="text-ink-soft text-sm">{r.cancellations.rule}</p>
              {r.shortfalls?.length > 0 && <p className="mt-2 text-sm">Deliveries where less food arrived than was picked up: {r.shortfalls.length}. Your NGO and the admin can see the reasons.</p>}
            </Panel>
            <Panel>
              <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">Your NGOs</h2><Link to="/rider/organisations" className="link text-sm">Manage</Link></div>
              {r.organisations.length === 0 ? <p className="mt-2 text-ink-soft">Not approved by any NGO yet.</p> : (
                <ul className="mt-2 divide-y divide-line">{r.organisations.map((o) => <li key={o.id} className="flex justify-between gap-3 py-2"><span>{o.name}</span><Status value={o.status} /></li>)}</ul>
              )}
            </Panel>
            <Link to="/rider/reports" className="link justify-self-start">Reports you have sent</Link>
          </div>
        )}
      </Async>
    </>
  );
}
