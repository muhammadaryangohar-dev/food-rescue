// Surplus listings for restaurants and caterers: list, create, view, edit, withdraw.
// ListingDetail is also used by admins (owner or ADMIN may edit and withdraw).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Clock3, ListChecks, Plus, Soup } from 'lucide-react';
import { eventApi, listingApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { changedFields, listingBody } from '../../lib/payloads.js';
import { date, dateTime, fromLocalInput, toLocalInput } from '../../lib/format.js';
import {
  Async, Button, ButtonLink, Checkbox, ConfirmDialog, DataTable, EmptyState, Facts, Field, FormError, Input, Modal, Notice,
  PageHeader, Panel, QuantityBar, SearchInput, Select, Status, Tabs, Textarea, Urgency,
} from '../../components/ui/index.jsx';
import { Board, BoardEmpty, Columns } from '../../components/ui/dashboard.jsx';
import LocationFields from '../../components/domain/LocationFields.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import { FromEvent, VerificationNotice, useCategories } from '../../components/domain/Common.jsx';

export const quantityParts = (q) => [
  { label: 'delivered', value: q.delivered, className: 'bg-green' },
  { label: 'in progress', value: q.inProgress, className: 'bg-clay' },
  { label: 'lost', value: q.lost, className: 'bg-danger' },
  { label: 'still free', value: q.remaining, className: 'bg-sand-deep' },
];

export function Listings() {
  const { user } = useAuth();
  const base = basePath(user);
  const caterer = user.donorType === 'MARQUEE_CATERER';
  useTitle(caterer ? 'Donations' : 'Surplus listings');
  const query = useApi(() => listingApi.list(), [], { poll: 40_000 });
  const categories = useCategories();
  const [tab, setTab] = useState('OPEN');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');

  return (
    <>
      <PageHeader
        title={caterer ? 'Donations' : 'Surplus listings'}
        description={caterer ? 'Event leftovers you have offered to NGOs.' : 'Food you have offered to NGOs. Urgent food is listed first.'}
        actions={user.verified && <ButtonLink to={`${base}/listings/new`}><Plus size={17} aria-hidden />{caterer ? 'Add a donation' : 'List surplus food'}</ButtonLink>}
      />
      <VerificationNotice />
      <Async query={query} loadingLabel="Loading listings">
        {(listings) => {
          const count = (s) => listings.filter((l) => l.status === s).length;
          const needle = search.trim().toLowerCase();
          const rows = listings.filter((l) => (tab === 'ALL' || l.status === tab) && (!category || String(l.categoryId) === category) && (!needle || `${l.description} ${l.event?.name ?? ''}`.toLowerCase().includes(needle)));
          return (
            <>
              <Tabs value={tab} onChange={setTab} options={[['OPEN', 'Open', count('OPEN')], ['CLOSED', 'Closed', count('CLOSED')], ['EXPIRED', 'Expired', count('EXPIRED')], ['ALL', 'All', listings.length]]} />
              <div className="toolbar mt-3">
                <SearchInput value={search} onChange={setSearch} placeholder={caterer ? 'Search food or event' : 'Search food'} />
                <Select className="sm:!w-64" aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="All categories" options={(categories.data ?? []).map((c) => [String(c.id), c.name])} />
              </div>
              <DataTable
                key={`${tab}${category}${needle}`}
                rows={rows}
                empty={<EmptyState icon={Soup} title="No listings here">{caterer ? 'After an event, confirm the leftovers and they appear here.' : 'List surplus food and the matching engine looks for an NGO that needs it.'}</EmptyState>}
                columns={[
                  { header: 'Food', cell: (l) => (<><Link className="link" to={`${base}/listings/${l.id}`}>{l.description}</Link><p className="text-sm text-ink-soft">{l.category.name}</p>{l.event && <p className="text-sm text-ink-soft">Event: {l.event.name}</p>}</>) },
                  { header: 'Status', cell: (l) => <Status value={l.status} /> },
                  { header: 'Safe time', cell: (l) => (l.status === 'OPEN' ? <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} /> : dateTime(l.safeUntil)) },
                  { header: 'Collect by', cell: (l) => dateTime(l.collectionDeadline) },
                  { header: 'Listed', align: 'right', cell: (l) => l.quantities.confirmed },
                  { header: 'Still free', align: 'right', cell: (l) => l.quantities.remaining },
                  { header: 'Delivered', align: 'right', cell: (l) => l.quantities.delivered },
                ]}
              />
            </>
          );
        }}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- create

const HOUR = 3_600_000;

function listingErrors(f, category) {
  const e = {};
  const now = Date.now();
  const at = (v) => (v ? new Date(fromLocalInput(v)).getTime() : NaN);
  const prepared = at(f.preparedAt);
  const safe = at(f.safeUntil);
  const collect = at(f.collectionDeadline);
  if (!f.categoryId) e.categoryId = 'Choose a category';
  if ((f.description ?? '').trim().length < 3) e.description = 'Describe the food';
  if (!Number.isInteger(Number(f.confirmedQuantity)) || Number(f.confirmedQuantity) < 1) e.confirmedQuantity = 'Quantity must be at least 1 serving';
  if (Number.isNaN(prepared)) e.preparedAt = 'Enter when the food was prepared';
  else if (prepared > now + 5 * 60_000) e.preparedAt = 'Prepared time cannot be in the future';
  if (Number.isNaN(safe)) e.safeUntil = 'Enter the safe-until time';
  else if (safe <= now) e.safeUntil = 'Safe-until time must be in the future';
  else if (safe <= prepared) e.safeUntil = 'Safe-until must be after the prepared time';
  else if (category && safe > prepared + category.defaultSafeHours * HOUR) e.safeUntil = `${category.name} is only safe for ${category.defaultSafeHours} hours after preparation`;
  if (Number.isNaN(collect)) e.collectionDeadline = 'Enter the collection deadline';
  else if (collect <= now) e.collectionDeadline = 'Collection deadline must be in the future';
  else if (collect > safe) e.collectionDeadline = 'Collection deadline cannot be later than the safe-until time';
  return e;
}

/** Suggested times: safe for the category's full allowance, collection one hour before that. */
function suggestTimes(preparedAt, category) {
  if (!preparedAt || !category) return {};
  const safe = new Date(fromLocalInput(preparedAt)).getTime() + category.defaultSafeHours * HOUR;
  if (Number.isNaN(safe)) return {};
  const collect = Math.min(safe, Math.max(safe - HOUR, Date.now() + 30 * 60_000));
  return { safeUntil: toLocalInput(safe), collectionDeadline: toLocalInput(collect) };
}

export function NewListing() {
  const { user } = useAuth();
  const base = basePath(user);
  const caterer = user.donorType === 'MARQUEE_CATERER';
  useTitle(caterer ? 'Add a donation' : 'List surplus food');
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Restaurants and marquees have separate category lists
  const categories = useCategories(caterer ? 'EVENT' : 'RESTAURANT');
  const events = useApi(() => eventApi.list(), [], { enabled: caterer });
  const [f, setF] = useState(() => ({ preparedAt: toLocalInput(), safetyConfirmed: false, otherLocation: false, address: '', area: '', latitude: null, longitude: null }));
  const [eventId, setEventId] = useState(params.get('event') ?? '');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const form = useRef(null);
  const set = (patch) => setF((v) => ({ ...v, ...patch }));
  const bind = (key) => ({ value: f[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });
  const category = categories.data?.find((c) => String(c.id) === String(f.categoryId));

  useEffect(() => {
    set(suggestTimes(f.preparedAt, category));
  }, [f.categoryId, f.preparedAt, categories.data]);

  const submit = (e) => {
    e.preventDefault();
    const found = listingErrors(f, category);
    if (caterer && !eventId) found.eventId = 'Choose the event this food is left over from';
    if (f.otherLocation && !f.address.trim()) found.address = 'Enter the pickup address';
    if (f.otherLocation && !f.area.trim()) found.area = 'Choose the pickup area';
    if (!f.safetyConfirmed) found.safetyConfirmed = 'You must confirm the food is safe to eat';
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => form.current.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    run(() => listingApi.create(listingBody(f, { eventId: caterer ? eventId : undefined })), {
      success: 'Food listed. Matching has started.',
      onDone: (l) => navigate(`${base}/listings/${l.id}`),
      onError: (err) => { setError(err); setErrors(err.fieldErrors); window.scrollTo(0, 0); return true; },
    });
  };

  return (
    <div className="max-w-3xl">
      <PageHeader back={[`${base}/listings`, 'Back to listings']} title={caterer ? 'Add a donation' : 'List surplus food'} description="Only list food that has been stored safely. Quantities are whole servings." />
      <VerificationNotice />
      <form ref={form} onSubmit={submit} noValidate className="grid gap-5">
        <FormError error={error} />
        {caterer && (
          <Panel>
            <Field label="Which event is it from?" error={errors.eventId} hint="Finished an event? Confirming its leftovers on the event page lists them all at once.">
              <Select value={eventId} onChange={(e) => setEventId(e.target.value)} placeholder={events.loading ? 'Loading events…' : 'Choose an event'} options={(events.data ?? []).map((ev) => [String(ev.id), `${ev.name} (${date(ev.date)})`])} />
            </Field>
            {events.data?.length === 0 && <p className="mt-2 text-sm">You have no events yet. <Link className="link" to={`${base}/events/new`}>Plan an event first</Link>.</p>}
          </Panel>
        )}
        <Panel className="grid gap-4 sm:grid-cols-2">
          <h2 className="text-xl font-bold sm:col-span-2">The food</h2>
          <Field label="Category" error={errors.categoryId}><Select {...bind('categoryId')} placeholder="Choose one" options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
          <Field label="Servings" error={errors.confirmedQuantity}><Input type="number" min={1} inputMode="numeric" {...bind('confirmedQuantity')} /></Field>
          <Field label="What is it?" error={errors.description} className="sm:col-span-2"><Input {...bind('description')} placeholder="e.g. Chicken pulao and raita, in covered trays" maxLength={500} /></Field>
          <Field label="Dietary information" optional><Input {...bind('dietaryInfo')} placeholder="e.g. Halal, contains dairy" maxLength={200} /></Field>
          <Field label="Handling notes" optional><Input {...bind('handlingNotes')} placeholder="e.g. Keep warm" maxLength={500} /></Field>
        </Panel>
        <Panel className="grid gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <h2 className="text-xl font-bold">Safety times</h2>
            <p className="text-sm text-ink-soft">Pakistan time.{category && ` ${category.name} can be safe for at most ${category.defaultSafeHours} hours after preparation.`}</p>
          </div>
          <Field label="Prepared at" error={errors.preparedAt}><Input type="datetime-local" {...bind('preparedAt')} /></Field>
          <Field label="Safe until" error={errors.safeUntil}><Input type="datetime-local" {...bind('safeUntil')} /></Field>
          <Field label="Collect by" error={errors.collectionDeadline}><Input type="datetime-local" {...bind('collectionDeadline')} /></Field>
        </Panel>
        <Panel>
          <h2 className="mb-1 text-xl font-bold">Pickup place</h2>
          <p className="mb-3 text-sm text-ink-soft">{f.otherLocation ? 'This listing uses a different pickup place.' : `${user.organisation.address}, ${user.organisation.area} (from your profile)`}</p>
          <Checkbox className="mb-4" label="Pick up from a different address" checked={f.otherLocation} onChange={(e) => set({ otherLocation: e.target.checked })} />
          {f.otherLocation && <LocationFields values={f} set={set} errors={errors} addressLabel="Pickup address" />}
        </Panel>
        <Checkbox label="I confirm this food is safe to eat and has been stored properly" checked={f.safetyConfirmed} onChange={(e) => set({ safetyConfirmed: e.target.checked })} error={errors.safetyConfirmed} />
        <Button type="submit" size="lg" loading={!!pending} disabled={!user.verified} className="justify-self-start">List this food</Button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- detail

const toForm = (l) => ({
  categoryId: String(l.categoryId), description: l.description, confirmedQuantity: String(l.confirmedQuantity),
  preparedAt: toLocalInput(l.preparedAt), safeUntil: toLocalInput(l.safeUntil), collectionDeadline: toLocalInput(l.collectionDeadline),
  handlingNotes: l.handlingNotes ?? '', dietaryInfo: l.dietaryInfo ?? '', address: l.address ?? '', area: l.area ?? '',
});

function EditListing({ listing, onClose, onDone }) {
  const locked = listing.quantities.committed > 0;
  const [f, setF] = useState(() => toForm(listing));
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const categories = useCategories(listing.sourceType === 'EVENT' ? 'EVENT' : 'RESTAURANT');
  const bind = (key) => ({ value: f[key], onChange: (e) => setF((v) => ({ ...v, [key]: e.target.value })) });

  const submit = (e) => {
    e.preventDefault();
    const changes = changedFields(toForm(listing), f);
    for (const k of ['categoryId', 'confirmedQuantity']) if (k in changes) changes[k] = Number(changes[k]);
    for (const k of ['preparedAt', 'safeUntil', 'collectionDeadline']) if (k in changes) changes[k] = fromLocalInput(changes[k]);
    if (Object.keys(changes).length === 0) return onClose();
    return run(() => listingApi.update(listing.id, changes), { success: 'Listing updated.', onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };

  return (
    <Modal open wide onClose={onClose} title="Edit listing">
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {locked && <Notice tone="warn" className="mb-3">Food from this listing is already offered or delivered, so only the description, notes and dietary information can change. To change anything else, withdraw it and create a new listing.</Notice>}
          <FormError error={error} />
        </div>
        <Field label="Description" className="sm:col-span-2"><Input {...bind('description')} maxLength={500} /></Field>
        <Field label="Handling notes" optional><Textarea {...bind('handlingNotes')} maxLength={500} /></Field>
        <Field label="Dietary information" optional><Textarea {...bind('dietaryInfo')} maxLength={200} /></Field>
        <Field label="Category"><Select {...bind('categoryId')} disabled={locked} options={(categories.data ?? [listing.category]).map((c) => [String(c.id), c.name])} /></Field>
        <Field label="Servings"><Input type="number" min={1} {...bind('confirmedQuantity')} disabled={locked} /></Field>
        <Field label="Prepared at"><Input type="datetime-local" {...bind('preparedAt')} disabled={locked} /></Field>
        <Field label="Safe until"><Input type="datetime-local" {...bind('safeUntil')} disabled={locked} /></Field>
        <Field label="Collect by"><Input type="datetime-local" {...bind('collectionDeadline')} disabled={locked} /></Field>
        <Field label="Pickup area"><Input {...bind('area')} disabled={locked} /></Field>
        <Field label="Pickup address" className="sm:col-span-2"><Input {...bind('address')} disabled={locked} /></Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="quiet" onClick={onClose}>Go back</Button>
          <Button type="submit" loading={!!pending}>Save changes</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ListingDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = basePath(user);
  useTitle(`Listing #${id}`);
  const query = useApi(() => listingApi.get(id), [id], { poll: 30_000 });
  const [dialog, setDialog] = useState(null);
  const [run, pending] = useAction();
  const back = user.role === 'ADMIN' ? ['/admin/monitoring?tab=listings', 'All listings'] : [`${base}/listings`, 'Back to listings'];

  return (
    <Async query={query} loadingLabel="Loading listing">
      {(l) => (
        <>
          <PageHeader back={back} title={l.description} description={`${l.category.name} · ${l.donorName}`}
            actions={l.status === 'OPEN' && (<><Button variant="quiet" onClick={() => setDialog('edit')}>Edit</Button><Button variant="danger" onClick={() => setDialog('withdraw')}>Withdraw</Button></>)} />
          <div className="mb-5 flex flex-wrap gap-2">
            <Status value={l.status} />
            {l.status === 'OPEN' && <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} />}
            <FromEvent listing={l} />
          </div>
          <Columns aside={(
            <Board title="Details" icon={Clock3}>
              <Facts columns={1} className="!gap-y-3" items={[
                ['Prepared', dateTime(l.preparedAt)], ['Safe until', dateTime(l.safeUntil)], ['Collect by', dateTime(l.collectionDeadline)],
                ['Pickup', l.address ? `${l.address}, ${l.area}` : l.area], ['Dietary information', l.dietaryInfo], ['Handling notes', l.handlingNotes],
                ['Event', l.event && (user.donorType === 'MARQUEE_CATERER' ? <Link className="link" to={`/caterer/events/${l.event.id}`}>{l.event.name}</Link> : l.event.name)],
              ]} />
            </Board>
          )}>
            <Board title={`${l.quantities.confirmed} servings listed`} icon={Soup}>
              <QuantityBar label="Servings" total={l.quantities.confirmed} parts={quantityParts(l.quantities)} />
            </Board>
            <Board title="NGOs offered this food" description="The NGO decides whether to accept. You will see a pickup code once it does." icon={ListChecks} pad={false}>
              {l.allocations.length === 0 ? <BoardEmpty title="No offers yet">Offers appear when an NGO's request matches this food.</BoardEmpty> : (
                <ul className="divide-line divide-y">
                  {l.allocations.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-4 sm:px-5">
                      <div className="min-w-0 flex-1 basis-52">
                        <Link className="link" to={`${base}/offers/${a.id}`}>{a.request.ngo.name}</Link>
                        <p className="text-ink-soft text-sm">{a.quantity} servings</p>
                      </div>
                      <JourneyTrail compact status={a.status} task={a.task} />
                      <Status value={a.status} />
                      {a.task && a.task.status !== 'CANCELLED' && <Link className="btn btn-quiet btn-sm" to={`${base}/tasks/${a.task.id}`}>Open task</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </Board>
          </Columns>
          {dialog === 'edit' && <EditListing listing={l} onClose={() => setDialog(null)} onDone={query.reload} />}
          <ConfirmDialog open={dialog === 'withdraw'} onClose={() => setDialog(null)} title="Withdraw this listing?" confirmLabel="Withdraw listing" danger pending={!!pending}
            reason={{ label: 'Reason' }}
            onConfirm={(reason) => run(() => listingApi.withdraw(l.id, reason), { success: (r) => `Listing withdrawn. ${r.cancelledAllocations} offer(s) cancelled.`, onDone: query.reload })}>
            Offers that are not picked up yet will be cancelled. Food already picked up continues to its NGO.
          </ConfirmDialog>
        </>
      )}
    </Async>
  );
}
