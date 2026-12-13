// NGO screens: overview, food discovery, requests ("why wasn't I matched?") and deliveries.
import { useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Activity, Bike, ClipboardList, Gauge, ListChecks, PackageSearch, Plus, Truck } from 'lucide-react';
import { allocationApi, listingApi, publicApi, reliabilityApi, requestApi, riderApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { changedFields, requestBody } from '../../lib/payloads.js';
import { dateTime, fromLocalInput, servings, toLocalInput } from '../../lib/format.js';
import { NGO_TYPE_LABEL } from '../../lib/constants.js';
import {
  Async, Button, ButtonLink, ConfirmDialog, DataTable, EmptyState, Facts, Field, FormError, Input, Modal, Notice, PageHeader, Panel,
  Figures, QuantityBar, SearchInput, Section, Select, Status, Tabs, Tag, Textarea, Urgency, Pagination, usePages,
} from '../../components/ui/index.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';
import { HandoverRow } from '../../components/domain/Handover.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { OfferActions } from '../../components/domain/Offers.jsx';
import { Deadline, FromEvent, Reliability, ScoreBreakdown, VerificationNotice, useCategories } from '../../components/domain/Common.jsx';

const requestParts = (q) => [
  { label: 'delivered', value: q.delivered, className: 'bg-green' },
  { label: 'offered or coming', value: q.inProgress, className: 'bg-clay' },
  { label: 'still needed', value: q.remainingNeed, className: 'bg-sand-deep' },
];

// ---------------------------------------------------------------- overview

function IncomingList({ tasks }) {
  return (
    <ul className="divide-line divide-y">
      {tasks.map((t) => (
        <HandoverRow
          key={t.id}
          quantity={t.allocation.quantity}
          title={`From ${t.allocation.listing.organisation?.name}`}
          subtitle={t.allocation.listing.description}
          meta={t.collectorType === 'NGO' ? 'Your team is collecting' : t.volunteer ? `Rider: ${t.volunteer.name}${t.volunteer.phone ? `, ${t.volunteer.phone}` : ''}` : 'Waiting for a Food Rider'}
          trail={<JourneyTrail compact status={t.allocation.status} task={t} />}
          code={t.codes.deliveryCode}
          kind="delivery"
          to={`/ngo/tasks/${t.id}`}
          linkLabel={t.collectorType === 'NGO' ? 'Collect and enter codes' : 'Track delivery'}
        >
          <Status value={t.status} label={t.status === 'OPEN' ? 'No rider yet' : undefined} />
          <Urgency hoursLeft={t.hoursLeft} nearExpiry={t.nearExpiry} />
          {t.handoverStep === 'AT_NGO' && <Tag tone="warn">Rider is here: read the code</Tag>}
        </HandoverRow>
      ))}
    </ul>
  );
}

const incoming = (tasks) => tasks.filter((t) => ['OPEN', 'CLAIMED', 'PICKED_UP', 'LOCKED'].includes(t.status));

const codeHint = <p className="border-line text-ink-soft border-t px-4 py-2.5 text-[0.82rem] sm:px-5">A delivery code appears when the rider presses "I have arrived" at your door. Read it to them after checking the food; it lasts 10 minutes.</p>;

export function NgoOverview() {
  useTitle('Overview');
  const { user } = useAuth();
  const offers = useApi(() => allocationApi.list({ status: 'PROPOSED' }), [], { poll: 20_000 });
  const tasks = useApi(() => taskApi.mine(), [], { poll: 30_000 });
  const requests = useApi(() => requestApi.list({ status: 'OPEN' }), [], { poll: 45_000 });
  const reliability = useApi(() => reliabilityApi.mine(), []);
  const org = user.organisation;
  const score = reliability.data;

  return (
    <>
      <Welcome hello={`${greeting()}, ${user.name.split(' ')[0]}`} title="What's coming your way"
        description={`${NGO_TYPE_LABEL[org.ngoType] ?? 'NGO'} in ${org.area} · up to ${org.dailyCapacity} servings a day`}
        actions={user.verified && <ButtonLink to="/ngo/requests/new" variant="accent"><Plus size={17} aria-hidden />Request food</ButtonLink>} />
      <VerificationNotice />

      <Figures className="mb-5" items={[
        { label: 'Offers to answer', value: offers.data?.length ?? '-', note: 'each one has a time limit', icon: ListChecks },
        { label: 'Food coming', value: tasks.data ? incoming(tasks.data).length : '-', note: 'deliveries in progress', icon: Truck },
        { label: 'Open requests', value: requests.data?.length ?? '-', note: 'still being matched', icon: ClipboardList },
        { label: 'Reliability', value: score ? score.score ?? 'New' : '-', note: score ? (score.score === null ? 'not enough history yet' : 'out of 100') : '', icon: Gauge },
      ]} />

      <Columns aside={(
        <>
          <Board title="Open requests" icon={ClipboardList} pad={false} action={<BoardLink to="/ngo/requests">All</BoardLink>}>
            <Async query={requests}>
              {(list) => (list.length === 0 ? <BoardEmpty title="No open requests">Ask for food so matching can find it for you.</BoardEmpty> : (
                <ul className="divide-line divide-y">
                  {list.slice(0, 4).map((r) => (
                    <li key={r.id} className="px-4 py-3.5 sm:px-5">
                      <p><Link className="link text-[0.93rem]" to={`/ngo/requests/${r.id}`}>{r.requestedQuantity} × {r.category.name}</Link></p>
                      <p className="text-ink-soft mb-2 text-[0.8rem]">by {dateTime(r.requiredBy)}</p>
                      <QuantityBar label={r.category.name} total={r.requestedQuantity} parts={requestParts(r.quantities)} />
                    </li>
                  ))}
                </ul>
              ))}
            </Async>
          </Board>
          <Reliability data={score} />
          <Shortcuts items={[
            { to: '/ngo/food', icon: PackageSearch, label: 'Available food', hint: 'See open surplus' },
            { to: '/ngo/riders', icon: Bike, label: 'Food Riders', hint: 'Applications and your team' },
            { to: '/ngo/impact', icon: Activity, label: 'Impact and fairness', hint: 'What you have received' },
          ]} />
        </>
      )}>
        <Board title="Waiting for your answer" description="Offers expire if nobody answers, and ignored offers lower your reliability score." icon={ListChecks} pad={false}>
          <Async query={offers}>
            {(list) => (list.length === 0 ? <BoardEmpty icon={ListChecks} title="No offers to answer">New offers appear here as soon as food matches one of your requests.</BoardEmpty> : (
              <ul className="divide-line divide-y">
                {list.map((a) => (
                  <li key={a.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-4">
                      <div className="min-w-0 flex-1 basis-60">
                        <h3 className="flex items-center gap-2 text-[0.95rem]"><span className="bg-clay size-1.5 shrink-0 rounded-full" aria-hidden />{servings(a.quantity)} of {a.listing.category?.name?.toLowerCase()}</h3>
                        <p className="text-sm">{a.listing.description}</p>
                        <p className="text-ink-soft mt-0.5 text-[0.82rem]">From {a.listing.organisation?.name}, {a.listing.area} · safe until {dateTime(a.listing.safeUntil)}</p>
                        <p className="mt-1.5 text-sm"><Deadline at={a.responseDeadline} prefix="Answer " /> · <Link className="link" to={`/ngo/offers/${a.id}`}>Why was this matched?</Link></p>
                      </div>
                      <OfferActions allocation={a} role="NGO" onDone={async () => { await offers.reload(); await tasks.reload(); }} />
                    </div>
                  </li>
                ))}
              </ul>
            ))}
          </Async>
        </Board>

        <Board title="Incoming food" icon={Truck} pad={false} action={<BoardLink to="/ngo/deliveries">All deliveries</BoardLink>}>
          <Async query={tasks}>
            {(all) => (incoming(all).length ? <><IncomingList tasks={incoming(all).slice(0, 4)} />{codeHint}</> : <BoardEmpty icon={Truck} title="Nothing on its way">Accepted offers appear here with their delivery codes.</BoardEmpty>)}
          </Async>
        </Board>
      </Columns>
    </>
  );
}

// ---------------------------------------------------------------- discovery

function FoodList({ listings }) {
  const { slice, ...paging } = usePages(listings, 12);
  return (
    <div className="panel overflow-hidden">
      <ul className="divide-y divide-line">
        {slice.map((l) => (
          <li key={l.id} className="grid gap-3 p-4 sm:grid-cols-[5.5rem_1fr_auto] sm:items-center sm:px-5">
            <div className="flex items-baseline gap-2 sm:block sm:text-center">
              <p className="font-display text-3xl leading-none font-extrabold text-green">{l.quantities.remaining}</p>
              <p className="text-xs text-ink-soft">servings free</p>
            </div>
            <div className="min-w-0">
              <Link className="link text-lg" to={`/ngo/food/${l.id}`}>{l.description}</Link>
              <p className="text-sm text-ink-soft">{l.category.name} · {l.donorName} · {l.area}</p>
              <div className="mt-2 flex flex-wrap gap-2"><Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} /><FromEvent listing={l} /></div>
            </div>
            <p className="text-sm">Collect by<br /><span className="font-semibold">{dateTime(l.collectionDeadline)}</span></p>
          </li>
        ))}
      </ul>
      <Pagination {...paging} onChange={paging.setPage} />
    </div>
  );
}

export function Discover() {
  useTitle('Available food');
  const [params, setParams] = useSearchParams();
  const categoryId = params.get('category') ?? '';
  const [area, setArea] = useState('');
  const [search, setSearch] = useState('');
  const [view, setView] = useState('list');
  const categories = useCategories();
  const query = useApi(() => listingApi.list({ categoryId }), [categoryId], { poll: 40_000 });

  return (
    <>
      <PageHeader title="Available food" description="Open surplus across the platform. You don't claim a listing directly: request its food type, and matching offers food by freshness, distance, need and fairness." />
      <VerificationNotice />
      <Async query={query} loadingLabel="Looking for food">
        {(listings) => {
          const areas = [...new Set(listings.map((l) => l.area))].sort();
          const needle = search.trim().toLowerCase();
          const rows = listings
            .filter((l) => (!area || l.area === area) && (!needle || `${l.description} ${l.donorName}`.toLowerCase().includes(needle)))
            .sort((a, b) => Number(b.nearExpiry) - Number(a.nearExpiry) || new Date(a.safeUntil) - new Date(b.safeUntil));
          return (
            <>
              <div className="toolbar">
                <SearchInput value={search} onChange={setSearch} placeholder="Search food or donor" />
                <Select className="sm:!w-56" aria-label="Category" value={categoryId} onChange={(e) => setParams(e.target.value ? { category: e.target.value } : {}, { replace: true })} placeholder="All categories" options={(categories.data ?? []).map((c) => [String(c.id), c.name])} />
                <Select className="sm:!w-48" aria-label="Area" value={area} onChange={(e) => setArea(e.target.value)} placeholder="All areas" options={areas.map((a) => [a, a])} />
                <Tabs label="View" value={view} onChange={setView} options={[['list', 'List'], ['map', 'Map']]} />
              </div>
              {rows.length === 0 ? <EmptyState icon={PackageSearch} title="No food matches right now" action={<ButtonLink to={`/ngo/requests/new${categoryId ? `?category=${categoryId}` : ''}`}>Request this food instead</ButtonLink>}>New food is listed through the day. A request keeps looking for you.</EmptyState>
                : view === 'map' ? (
                  <>
                    <LeafletMap height={460} label="Where food is available" markers={rows.map((l) => ({ lat: l.latitude, lng: l.longitude, label: `${l.quantities.remaining} servings: ${l.description} (${l.area})`, approximate: l.locationHidden, kind: 'pickup' }))} />
                    <p className="mt-2 text-sm text-ink-soft">Circles show the area only. Exact addresses appear after you accept an offer.</p>
                  </>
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
  useTitle('Food details');
  const { user } = useAuth();
  const query = useApi(() => listingApi.get(id), [id], { poll: 40_000 });
  return (
    <Async query={query}>
      {(l) => (
        <>
          <PageHeader back={['/ngo/food', 'Available food']} title={l.description} description={`${l.donorName} · ${l.area}`}
            actions={user.verified && l.status === 'OPEN' && <ButtonLink to={`/ngo/requests/new?category=${l.categoryId}`} variant="accent">Request {l.category.name.toLowerCase()}</ButtonLink>} />
          <div className="mb-5 flex flex-wrap gap-2"><Status value={l.status} />{l.status === 'OPEN' && <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} />}<FromEvent listing={l} /></div>
          <div className="grid items-start gap-5 lg:grid-cols-2">
            <Panel>
              <Facts items={[
                ['Category', l.category.name], ['Servings still free', l.quantities.remaining], ['Prepared', dateTime(l.preparedAt)], ['Safe until', dateTime(l.safeUntil)],
                ['Collect by', dateTime(l.collectionDeadline)], ['Dietary information', l.dietaryInfo], ['Handling notes', l.handlingNotes],
                ['Pickup', l.locationHidden ? `${l.area}. The exact address is shown after you accept an offer.` : `${l.address}, ${l.area}`],
              ]} />
              <Notice tone="sand" className="mt-5">A request does not reserve this listing. The matching engine chooses which NGO is offered which food.</Notice>
            </Panel>
            <LeafletMap markers={[{ lat: l.latitude, lng: l.longitude, label: `${l.donorName}, ${l.area}`, approximate: l.locationHidden, mark: 'P', kind: 'pickup' }]} height={320} label="Pickup area" />
          </div>
          {l.allocations.length > 0 && (
            <Section title="Offered to you" className="mt-7">
              <DataTable rows={l.allocations} columns={[
                { header: 'Offer', cell: (a) => <Link className="link" to={`/ngo/offers/${a.id}`}>#{a.id}</Link> },
                { header: 'Servings', cell: (a) => a.quantity }, { header: 'Status', cell: (a) => <Status value={a.status} /> },
              ]} />
            </Section>
          )}
        </>
      )}
    </Async>
  );
}

// ---------------------------------------------------------------- requests

export function Requests() {
  useTitle('Our requests');
  const { user } = useAuth();
  const query = useApi(() => requestApi.list(), [], { poll: 40_000 });
  const [tab, setTab] = useState('OPEN');
  return (
    <>
      <PageHeader title="Our requests" description="What you asked for, and how much of it has been found." actions={user.verified && <ButtonLink to="/ngo/requests/new"><Plus size={17} aria-hidden />New request</ButtonLink>} />
      <VerificationNotice />
      <Async query={query}>
        {(all) => {
          const rows = all.filter((r) => tab === 'ALL' || r.status === tab);
          const count = (s) => all.filter((r) => r.status === s).length;
          return (
            <>
              <div className="mb-4"><Tabs value={tab} onChange={setTab} options={[['OPEN', 'Open', count('OPEN')], ['FULFILLED', 'Fulfilled', count('FULFILLED')], ['EXPIRED', 'Expired', count('EXPIRED')], ['CANCELLED', 'Cancelled', count('CANCELLED')], ['ALL', 'All', all.length]]} /></div>
              <DataTable key={tab} rows={rows} empty={<EmptyState icon={ClipboardList} title="No requests here" />} columns={[
                { header: 'Food', cell: (r) => (<><Link className="link" to={`/ngo/requests/${r.id}`}>{r.category.name}</Link>{r.notes && <p className="text-sm text-ink-soft">{r.notes}</p>}</>) },
                { header: 'Needed by', cell: (r) => dateTime(r.requiredBy) },
                { header: 'Requested', align: 'right', cell: (r) => r.requestedQuantity },
                { header: 'Delivered', align: 'right', cell: (r) => r.quantities.delivered },
                { header: 'Still needed', align: 'right', cell: (r) => r.quantities.remainingNeed },
                { header: 'Status', cell: (r) => (<><Status value={r.status} />{r.status === 'OPEN' && r.reallocationPending && <Tag tone="warn" className="ml-1">Looking again</Tag>}</>) },
              ]} />
            </>
          );
        }}
      </Async>
    </>
  );
}

export function NewRequest() {
  useTitle('Request food');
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
    const q = Number(f.requestedQuantity);
    if (!f.categoryId) found.categoryId = 'Choose a category';
    if (!Number.isInteger(q) || q < 1) found.requestedQuantity = 'Request at least 1 serving';
    else if (capacity && q > capacity) found.requestedQuantity = `Request cannot exceed your daily capacity of ${capacity} servings`;
    if (!fromLocalInput(f.requiredBy) || new Date(fromLocalInput(f.requiredBy)) <= new Date()) found.requiredBy = 'Required-by time must be in the future';
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    run(() => requestApi.create(requestBody(f)), {
      success: 'Request posted. Matching has started.',
      onDone: (r) => navigate(`/ngo/requests/${r.id}`),
      onError: (err) => { setError(err); setErrors(err.fieldErrors); return true; },
    });
  };

  return (
    <div className="max-w-2xl">
      <PageHeader back={['/ngo/requests', 'Our requests']} title="Request food" description={`Your daily capacity is ${capacity} servings. All requests needed on the same day count towards it.`} />
      <VerificationNotice />
      <Panel>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><FormError error={error} /></div>
          <Field label="Type of food" error={errors.categoryId} className="sm:col-span-2"><Select {...bind('categoryId')} placeholder="Choose one" options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
          <Field label="Servings needed" error={errors.requestedQuantity}><Input type="number" min={1} max={capacity} inputMode="numeric" {...bind('requestedQuantity')} /></Field>
          <Field label="Needed by" hint="Pakistan time" error={errors.requiredBy}><Input type="datetime-local" {...bind('requiredBy')} /></Field>
          <Field label="Notes" optional className="sm:col-span-2"><Textarea {...bind('notes')} maxLength={500} /></Field>
          <Button type="submit" size="lg" loading={!!pending} disabled={!user.verified} className="justify-self-start">Post request</Button>
        </form>
      </Panel>
    </div>
  );
}

function EditRequest({ request, onClose, onDone }) {
  const hasOffers = request.quantities.covered > 0;
  const start = { requestedQuantity: String(request.requestedQuantity), requiredBy: toLocalInput(request.requiredBy), notes: request.notes ?? '' };
  const [f, setF] = useState(start);
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((v) => ({ ...v, [k]: e.target.value })) });
  const submit = (e) => {
    e.preventDefault();
    const changes = changedFields(start, f);
    if ('requestedQuantity' in changes) changes.requestedQuantity = Number(changes.requestedQuantity);
    if ('requiredBy' in changes) changes.requiredBy = fromLocalInput(changes.requiredBy);
    if (!Object.keys(changes).length) return onClose();
    return run(() => requestApi.update(request.id, changes), { success: 'Request updated.', onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title="Edit request">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        {hasOffers && <Notice tone="warn">This request has offers, so the needed-by time is locked and the quantity cannot drop below {request.quantities.covered}.</Notice>}
        <Field label="Servings needed"><Input type="number" min={Math.max(1, request.quantities.covered)} {...bind('requestedQuantity')} /></Field>
        <Field label="Needed by"><Input type="datetime-local" {...bind('requiredBy')} disabled={hasOffers} /></Field>
        <Field label="Notes" optional><Textarea {...bind('notes')} maxLength={500} /></Field>
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>Go back</Button><Button type="submit" loading={!!pending}>Save changes</Button></div>
      </form>
    </Modal>
  );
}

function MatchDecisions({ requestId, base }) {
  const query = useApi(() => requestApi.matchDecisions(requestId), [requestId], { poll: 45_000 });
  return (
    <Section title="Why wasn't I matched?" description="Every listing the latest matching run looked at for this request, and why it was or wasn't offered." actions={<Button variant="quiet" size="sm" onClick={query.reload}>Refresh</Button>}>
      <Async query={query} loadingLabel="Loading match decisions">
        {(data) => (data.decisions.length === 0 ? (
          <EmptyState compact title="No matching decisions yet">{data.message ?? 'No food of this type was considered in the latest run.'}</EmptyState>
        ) : (
          <>
            <p className="mb-3 text-sm">Latest run {dateTime(data.runAt)}: {data.considered} considered, {data.eligible} eligible, {data.remainingNeed} servings still needed.</p>
            <ul className="panel divide-y divide-line">
              {data.decisions.map((d) => (
                <li key={d.listing.id} className="p-4 sm:px-5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><p className="font-semibold">{d.listing.description}</p><p className="text-sm text-ink-soft">{d.listing.category} · {d.listing.area} · safe until {dateTime(d.listing.safeUntil)}</p></div>
                    {/* The badge follows the server's status, so it always agrees with the text (item 26) */}
                    <Status value={d.status ?? (d.offer ? 'OFFERED' : d.eligible ? 'ELIGIBLE' : 'NOT_OFFERED')} />
                  </div>
                  <p className="mt-2">{d.summary}</p>
                  {d.previousOffer && <p className="text-ink-soft text-sm">An earlier offer of this food was {d.previousOffer.status.toLowerCase()}.</p>}
                  {d.scoreBreakdown && (
                    <details className="mt-2"><summary className="cursor-pointer text-sm font-semibold text-green">Score breakdown</summary><div className="mt-3 max-w-md"><ScoreBreakdown breakdown={d.scoreBreakdown} score={d.score} /></div></details>
                  )}
                  {base === '/admin' && <Link className="link mt-1 inline-block text-sm" to={`/admin/listings/${d.listing.id}`}>View listing</Link>}
                </li>
              ))}
            </ul>
          </>
        ))}
      </Async>
    </Section>
  );
}

export function RequestDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = basePath(user);
  useTitle(`Request #${id}`);
  const query = useApi(() => requestApi.get(id), [id], { poll: 30_000 });
  const [dialog, setDialog] = useState(null);
  const [run, pending] = useAction();
  return (
    <Async query={query} loadingLabel="Loading request">
      {(r) => (
        <>
          <PageHeader back={[user.role === 'ADMIN' ? '/admin/monitoring?tab=requests' : '/ngo/requests', 'Requests']} title={`${r.requestedQuantity} servings of ${r.category.name.toLowerCase()}`} description={`${r.ngo.name} · needed by ${dateTime(r.requiredBy)}`}
            actions={r.status === 'OPEN' && (<><Button variant="quiet" onClick={() => setDialog('edit')}>Edit</Button><Button variant="danger" onClick={() => setDialog('cancel')}>Cancel request</Button></>)} />
          <div className="mb-4 flex flex-wrap gap-2"><Status value={r.status} />{r.status === 'OPEN' && r.reallocationPending && <Tag tone="warn">Looking for replacement food</Tag>}</div>
          <Columns aside={(
            <Board title="Request details" icon={ClipboardList}>
              <Facts columns={1} items={[['NGO', r.ngo.name], ['Category', r.category.name], ['Servings requested', r.requestedQuantity], ['Needed by', dateTime(r.requiredBy)], ['Notes', r.notes]]} />
            </Board>
          )}>
            <Board title="How much has been found"><QuantityBar label="Servings" total={r.requestedQuantity} parts={requestParts(r.quantities)} /></Board>
            <Board title="Offers for this request" icon={ListChecks} pad={false}>
              {r.allocations.length === 0 ? <BoardEmpty title="No offers yet">See below for what matching has looked at.</BoardEmpty> : (
                <ul className="divide-line divide-y">
                  {r.allocations.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                      <div className="min-w-0 flex-1 basis-52">
                        <Link className="link" to={`${base}/offers/${a.id}`}>{a.quantity} servings: {a.listing.description}</Link>
                        <p className="text-ink-soft text-sm">{a.listing.area} · {a.status === 'PROPOSED' ? <Deadline at={a.responseDeadline} prefix="answer " /> : `safe until ${dateTime(a.listing.safeUntil)}`}</p>
                      </div>
                      <Status value={a.status} label={a.status === 'PROPOSED' && user.role === 'NGO' ? 'Awaiting your answer' : undefined} />
                      <OfferActions size="sm" allocation={a} role={user.role} onDone={query.reload} />
                      {a.task && a.task.status !== 'CANCELLED' && <Link className="btn btn-quiet btn-sm" to={`${base}/tasks/${a.task.id}`}>Open task</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </Board>
            <div><MatchDecisions key={r.allocations.length} requestId={r.id} base={base} /></div>
          </Columns>
          {dialog === 'edit' && <EditRequest request={r} onClose={() => setDialog(null)} onDone={query.reload} />}
          <ConfirmDialog open={dialog === 'cancel'} onClose={() => setDialog(null)} title="Cancel this request?" confirmLabel="Cancel request" danger pending={!!pending} reason={{ label: 'Reason' }}
            onConfirm={(reason) => run(() => requestApi.cancel(r.id, reason), { success: 'Request cancelled.', onDone: query.reload })}>
            Offers that are not picked up yet are cancelled. This is not possible while food is already on its way.
          </ConfirmDialog>
        </>
      )}
    </Async>
  );
}

// ---------------------------------------------------------------- deliveries

export function Deliveries() {
  useTitle('Deliveries');
  const query = useApi(() => taskApi.mine(), [], { poll: 25_000 });
  const [tab, setTab] = useState('incoming');
  return (
    <>
      <PageHeader title="Deliveries" description="Food on its way to you. The delivery code appears when the rider arrives; read it to them, then confirm how many servings you received." />
      <Async query={query} loadingLabel="Loading deliveries">
        {(all) => {
          const current = incoming(all);
          const past = all.filter((t) => ['DELIVERED', 'CANCELLED'].includes(t.status));
          return (
            <>
              <div className="mb-4"><Tabs value={tab} onChange={setTab} options={[['incoming', 'Incoming', current.length], ['past', 'History', past.length]]} /></div>
              {tab === 'incoming' && (current.length ? <Panel pad={false} className="overflow-hidden"><IncomingList tasks={current} />{codeHint}</Panel> : <EmptyState icon={Truck} title="Nothing on its way">Accept an offer and its delivery appears here.</EmptyState>)}
              {tab === 'past' && (
                <DataTable rows={past} empty={<EmptyState compact title="No past deliveries" />} columns={[
                  { header: 'Food', cell: (t) => <Link className="link" to={`/ngo/tasks/${t.id}`}>{t.allocation.listing.description}</Link> },
                  { header: 'Donor', cell: (t) => t.allocation.listing.organisation?.name },
                  { header: 'Servings', align: 'right', cell: (t) => t.handovers.find((h) => h.type === 'DELIVERY')?.quantity ?? 0 },
                  { header: 'Your count', cell: (t) => { const d = t.handovers.find((h) => h.type === 'DELIVERY'); return !d ? '-' : d.receiverQuantity !== null ? d.receiverQuantity : <Link className="link" to={`/ngo/tasks/${t.id}`}>Confirm count</Link>; } },
                  { header: 'Collected by', cell: (t) => (t.collectorType === 'NGO' ? 'Your team' : t.volunteer?.name ?? '-') },
                  { header: 'Result', cell: (t) => <Status value={t.allocation.status} /> },
                ]} />
              )}
            </>
          );
        }}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- rider pay (item 25)

export function RiderPayouts() {
  useTitle('Rider pay');
  const [paid, setPaid] = useState('false');
  const query = useApi(() => riderApi.payouts(paid === 'all' ? undefined : paid === 'true'), [paid]);
  const [selected, setSelected] = useState([]);
  const [run, pending] = useAction();
  const toggle = (id) => setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
  return (
    <>
      <PageHeader title="Rider pay" description="You pay your riders for every completed delivery, by distance. Mark rides as paid once you have paid them (outside the app)." />
      <div className="mb-4"><Tabs value={paid} onChange={(v) => { setPaid(v); setSelected([]); }} options={[['false', 'To pay'], ['true', 'Paid'], ['all', 'All']]} /></div>
      <Async query={query} loadingLabel="Loading rides">
        {(data) => (
          <>
            <p className="mb-2">Still to pay: <strong>Rs {data.unpaidRs}</strong></p>
            <p className="text-ink-soft mb-4 text-sm">{data.fareTable.map((x) => (x.toKm ? `${x.fromKm}-${x.toKm} km Rs ${x.rs}` : `over ${x.fromKm} km Rs ${x.rs} + Rs ${x.perExtraKm}/km`)).join(' · ')}</p>
            <DataTable rows={data.rides} rowKey={(r) => r.taskId} empty={<EmptyState compact title="No rides here" />} columns={[
              { header: '', cell: (r) => (!r.paid ? <input type="checkbox" aria-label={`Select ride ${r.taskId}`} checked={selected.includes(r.taskId)} onChange={() => toggle(r.taskId)} /> : null) },
              { header: 'Rider', cell: (r) => r.rider ? `${r.rider.name}${r.rider.phone ? `, ${r.rider.phone}` : ''}` : '-' },
              { header: 'Ride', cell: (r) => <Link className="link" to={`/ngo/tasks/${r.taskId}`}>{r.from} ({r.area})</Link> },
              { header: 'Delivered', cell: (r) => dateTime(r.deliveredAt) },
              { header: 'Distance', align: 'right', cell: (r) => (r.distanceKm == null ? '-' : `${r.distanceKm} km`) },
              { header: 'Fare', align: 'right', cell: (r) => `Rs ${r.fareRs}` },
              { header: 'Status', cell: (r) => (r.paid ? <Tag tone="good">Paid</Tag> : <Tag tone="warn">To pay</Tag>) },
            ]} />
            {selected.length > 0 && (
              <Button className="mt-4" loading={!!pending} onClick={() => run(() => riderApi.markPaid(selected), { success: (r) => `Rs ${r.totalRs} marked as paid for ${r.paid} ride(s).`, onDone: async () => { setSelected([]); await query.reload(); } })}>
                Mark {selected.length} ride(s) as paid
              </Button>
            )}
          </>
        )}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- registered restaurants (item 21)

export function RegisteredRestaurants() {
  useTitle('Restaurants');
  const { user } = useAuth();
  const [type, setType] = useState('');
  const [search, setSearch] = useState('');
  const org = user.organisation;
  const query = useApi(() => publicApi.restaurants({ type, q: search.trim() || undefined, lat: org?.latitude ?? undefined, lng: org?.longitude ?? undefined }), [type, search]);
  return (
    <>
      <PageHeader title="Registered restaurants and marquees" description="Verified, licensed businesses that donate on FoodRescue, nearest first." />
      <div className="mb-4 flex flex-wrap gap-2">
        <SearchInput value={search} onChange={setSearch} placeholder="Search by name" />
        <Select className="sm:!w-56" aria-label="Type" value={type} onChange={(e) => setType(e.target.value)} placeholder="Restaurants and marquees" options={[['RESTAURANT', 'Restaurants'], ['MARQUEE_CATERER', 'Marquees / caterers']]} />
      </div>
      <Async query={query} loadingLabel="Loading restaurants">
        {(data) => (
          <DataTable rows={data.restaurants} empty={<EmptyState compact title="No businesses match" />} columns={[
            { header: 'Name', cell: (r) => r.name },
            { header: 'Type', cell: (r) => (r.type === 'RESTAURANT' ? 'Restaurant' : 'Marquee / caterer') },
            { header: 'Area', cell: (r) => `${r.area}${r.city ? `, ${r.city}` : ''}` },
            { header: 'Distance', align: 'right', cell: (r) => (r.distanceKm == null ? '-' : `${r.distanceKm} km`) },
            { header: 'Servings rescued', align: 'right', cell: (r) => r.servingsRescued },
          ]} />
        )}
      </Async>
    </>
  );
}
