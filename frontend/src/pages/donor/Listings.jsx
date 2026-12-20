// Surplus listings for restaurants and caterers: list, create, view, edit, withdraw.
// ListingDetail is also used by admins (owner or ADMIN may edit and withdraw).
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CalendarDays, CircleCheckBig, Clock3, HandHeart, ListChecks, MapPin, Plus, ShieldCheck, Soup, UtensilsCrossed } from 'lucide-react';
import { eventApi, listingApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { changedFields, listingBody } from '../../lib/payloads.js';
import { date, dateTime, fromLocalInput, toLocalInput } from '../../lib/format.js';
import { isWhole } from '../../lib/validate.js';
import { leftoverWindowOpen } from '../../lib/constants.js';
import {
  Async, Button, ButtonLink, Checkbox, ConfirmDialog, DataTable, EmptyState, Facts, Field, Figures, FormError, Input, Modal, Notice,
  PageHeader, QuantityBar, SearchInput, Select, Status, Tabs, Textarea, Urgency,
} from '../../components/ui/index.jsx';
import { Board, BoardEmpty, Columns } from '../../components/ui/dashboard.jsx';
import LocationFields from '../../components/domain/LocationFields.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import { FromEvent, VerificationNotice, useCategories } from '../../components/domain/Common.jsx';
import { FormFooter } from './DonorKit.jsx';

const sum = (rows, pick) => rows.reduce((s, r) => s + (Number(pick(r)) || 0), 0);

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
  const t = useT();
  useTitle(caterer ? t('Donations') : t('Surplus listings'));
  const query = useApi(() => listingApi.list(), [], { poll: 40_000 });
  const categories = useCategories();
  const [tab, setTab] = useState('OPEN');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');

  return (
    <>
      <PageHeader
        icon={caterer ? HandHeart : Soup}
        title={caterer ? t('Donations') : t('Surplus listings')}
        description={caterer ? t('Event leftovers you have offered to NGOs.') : t('Food you have offered to NGOs. Urgent food is listed first.')}
        actions={user.verified && <ButtonLink to={`${base}/listings/new`}><Plus size={17} aria-hidden />{caterer ? t('Add a donation') : t('List surplus food')}</ButtonLink>}
      />
      <VerificationNotice />
      <Async query={query} loadingLabel={t('Loading listings')}>
        {(listings) => {
          const count = (s) => listings.filter((l) => l.status === s).length;
          const needle = search.trim().toLowerCase();
          const rows = listings.filter((l) => (tab === 'ALL' || l.status === tab) && (!category || String(l.categoryId) === category) && (!needle || `${l.description} ${l.event?.name ?? ''}`.toLowerCase().includes(needle)));
          const open = listings.filter((l) => l.status === 'OPEN');
          return (
            <>
              {listings.length > 0 && (
                <Figures className="mb-6" items={[
                  { label: t('Open listings'), value: open.length, note: t('waiting for an NGO or a rider'), icon: Soup, chip: 'clay' },
                  { label: t('Still free'), value: sum(open, (l) => l.quantities.remaining), note: t('servings not offered yet'), icon: Clock3, chip: 'blue' },
                  { label: t('Delivered'), value: sum(listings, (l) => l.quantities.delivered), note: t('servings, all listings'), icon: CircleCheckBig, chip: 'green' },
                ]} />
              )}
              <div className="toolbar">
                <Tabs value={tab} onChange={setTab} label={t('Filter')} options={[['OPEN', t('Open'), count('OPEN')], ['CLOSED', t('Closed'), count('CLOSED')], ['EXPIRED', t('Expired'), count('EXPIRED')], ['ALL', t('All'), listings.length]]} />
              </div>
              <div className="toolbar">
                <SearchInput value={search} onChange={setSearch} placeholder={caterer ? t('Search food or event') : t('Search food')} label={t('Search')} />
                <Select className="sm:!w-64" aria-label={t('Category')} value={category} onChange={(e) => setCategory(e.target.value)} placeholder={t('All categories')} options={(categories.data ?? []).map((c) => [String(c.id), c.name])} />
              </div>
              <DataTable
                key={`${tab}${category}${needle}`}
                rows={rows}
                empty={<EmptyState icon={Soup} title={t('No listings here')} tips={caterer ? [t('Open the event after it starts and confirm the leftovers')] : [t('Use the Daily planner first to cook closer to demand'), t('If food is still left, list it here: NGOs nearby get an offer within minutes')]}>{caterer ? t('After an event, confirm the leftovers and they appear here.') : t('List surplus food and the matching engine looks for an NGO that needs it.')}</EmptyState>}
                columns={[
                  { header: t('Food'), cell: (l) => (<><Link className="font-semibold hover:underline" to={`${base}/listings/${l.id}`}>{l.description}</Link><p className="text-sm text-ink-soft">{l.category.name}</p>{l.event && <p className="text-sm text-ink-soft">{t('Event')}: {l.event.name}</p>}</>) },
                  { header: t('Status'), cell: (l) => <Status value={l.status} /> },
                  { header: t('Safe time'), cell: (l) => (l.status === 'OPEN' ? <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} /> : dateTime(l.safeUntil)) },
                  { header: t('Collect by'), cell: (l) => dateTime(l.collectionDeadline) },
                  { header: t('Listed'), align: 'right', cell: (l) => l.quantities.confirmed },
                  { header: t('Still free'), align: 'right', cell: (l) => l.quantities.remaining },
                  { header: t('Delivered'), align: 'right', cell: (l) => l.quantities.delivered },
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
const MAX_SERVINGS = 100000;
const TIME_KEYS = ['preparedAt', 'safeUntil', 'collectionDeadline'];

function listingErrors(f, category, t) {
  const e = {};
  const now = Date.now();
  const at = (v) => (v ? new Date(fromLocalInput(v)).getTime() : NaN);
  const prepared = at(f.preparedAt);
  const safe = at(f.safeUntil);
  const collect = at(f.collectionDeadline);
  if (!f.categoryId) e.categoryId = t('Choose a category');
  if ((f.description ?? '').trim().length < 3) e.description = t('Describe the food');
  if (String(f.confirmedQuantity ?? '').trim() === '') e.confirmedQuantity = t('Enter the number of servings');
  else if (!Number.isInteger(Number(f.confirmedQuantity))) e.confirmedQuantity = t('Enter a whole number of servings');
  else if (!isWhole(f.confirmedQuantity, 1, MAX_SERVINGS)) e.confirmedQuantity = t('From 1 to {max} servings', { max: MAX_SERVINGS });
  if (Number.isNaN(prepared)) e.preparedAt = t('Enter when the food was prepared');
  else if (prepared > now + 5 * 60_000) e.preparedAt = t('Prepared time cannot be in the future');
  if (Number.isNaN(safe)) e.safeUntil = t('Enter the safe-until time');
  else if (safe <= now) e.safeUntil = t('Safe-until time must be in the future');
  else if (safe <= prepared) e.safeUntil = t('Safe-until must be after the prepared time');
  else if (category && safe > prepared + category.defaultSafeHours * HOUR) e.safeUntil = t('{category} is only safe for {hours} hours after preparation', { category: category.name, hours: category.defaultSafeHours });
  if (Number.isNaN(collect)) e.collectionDeadline = t('Enter the collection deadline');
  else if (collect <= now) e.collectionDeadline = t('Collection deadline must be in the future');
  else if (collect > safe) e.collectionDeadline = t('Collection deadline cannot be later than the safe-until time');
  else if (category && !Number.isNaN(prepared) && !Number.isNaN(safe)) {
    // Same rule as the server: time to collect, then time to serve even if the rider is delayed
    const { collectMs, serveMs } = timeWindows(category);
    if (safe - prepared < collectMs + serveMs) e.safeUntil = t('This food is not safe long enough to donate: it needs {c} to be collected and {s} more to be served', { c: hoursText(collectMs), s: hoursText(serveMs) });
    else if (collect < prepared + collectMs) e.collectionDeadline = t('Give NGOs and riders at least {h} to collect (from when the food was prepared)', { h: hoursText(collectMs) });
    else if (collect > safe - serveMs) e.collectionDeadline = t('Leave at least {h} between Collect by and Safe until, so the food is still safe if the rider is delayed', { h: hoursText(serveMs) });
  }
  return e;
}

// Listing time rules (the server checks the same, decided 2026-12-20): at least 2 hours to
// collect and 3 hours to serve; food safe for under 5 hours (salads, raita) scales to a quarter
// and a half of its safe time.
export function timeWindows(category) {
  const life = category.defaultSafeHours * HOUR;
  if (life >= 5 * HOUR) return { collectMs: 2 * HOUR, serveMs: 3 * HOUR };
  return { collectMs: life / 4, serveMs: life / 2 };
}
const hoursText = (ms) => { const h = ms / HOUR; return `${Number.isInteger(h) ? h : h.toFixed(1)} hour${h === 1 ? '' : 's'}`; };

/**
 * Suggested times: safe for the category's full allowance, and Collect by as late as the rules
 * allow (leaving the serving time), never earlier than the collect window or the present.
 */
function suggestTimes(preparedAt, category) {
  if (!preparedAt || !category) return {};
  const prepared = new Date(fromLocalInput(preparedAt)).getTime();
  const safe = prepared + category.defaultSafeHours * HOUR;
  if (Number.isNaN(safe)) return {};
  const { collectMs, serveMs } = timeWindows(category);
  const collect = Math.max(safe - serveMs, prepared + collectMs, Date.now() + 30 * 60_000);
  return { safeUntil: toLocalInput(safe), collectionDeadline: toLocalInput(Math.min(collect, safe)) };
}

export function NewListing() {
  const { user } = useAuth();
  const base = basePath(user);
  const caterer = user.donorType === 'MARQUEE_CATERER';
  const t = useT();
  useTitle(caterer ? t('Add a donation') : t('List surplus food'));
  const navigate = useNavigate();
  const [params] = useSearchParams();
  // Restaurants and marquees have separate category lists
  const categories = useCategories(caterer ? 'EVENT' : 'RESTAURANT');
  const events = useApi(() => eventApi.list(), [], { enabled: caterer });
  // Only events that started in the last 24 hours and are not confirmed yet (the server checks again)
  const openEvents = (events.data ?? []).filter((ev) => leftoverWindowOpen(ev));
  const [f, setF] = useState(() => ({ preparedAt: toLocalInput(), safetyConfirmed: false, otherLocation: false, address: '', area: '', latitude: null, longitude: null }));
  const [eventId, setEventId] = useState(params.get('event') ?? '');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const form = useRef(null);
  const set = (patch) => setF((v) => ({ ...v, ...patch }));
  const bind = (key) => ({ value: f[key] ?? '', onChange: (e) => set({ [key]: e.target.value }) });
  const category = categories.data?.find((c) => String(c.id) === String(f.categoryId));
  // Times the donor typed by hand are theirs: later category or prepared-time changes leave them alone
  const handTimes = useRef(new Set());
  const bindTime = (key) => ({ value: f[key] ?? '', onChange: (e) => { handTimes.current.add(key); set({ [key]: e.target.value }); } });

  useEffect(() => {
    const suggested = suggestTimes(f.preparedAt, category);
    set(Object.fromEntries(Object.entries(suggested).filter(([k]) => !handTimes.current.has(k))));
  }, [f.categoryId, f.preparedAt, categories.data]);

  const submit = (e) => {
    e.preventDefault();
    const found = listingErrors(f, category, t);
    if (caterer && !eventId) found.eventId = t('Choose the event this food is left over from');
    if (f.otherLocation && !f.address.trim()) found.address = t('Enter the pickup address');
    if (f.otherLocation && !f.area.trim()) found.area = t('Choose the pickup area');
    if (!f.safetyConfirmed) found.safetyConfirmed = t('You must confirm the food is safe to eat');
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => form.current.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    run(() => listingApi.create(listingBody(f, { eventId: caterer ? eventId : undefined })), {
      success: t('Food listed. Matching has started.'),
      onDone: (l) => navigate(`${base}/listings/${l.id}`),
      onError: (err) => { setError(err); setErrors(err.fieldErrors); window.scrollTo(0, 0); return true; },
    });
  };

  return (
    <div className="max-w-3xl">
      <PageHeader back={[`${base}/listings`, t('Back to listings')]} icon={Plus} title={caterer ? t('Add a donation') : t('List surplus food')} description={t('Only list food that has been stored safely. Quantities are whole servings.')} />
      <VerificationNotice />
      <form ref={form} onSubmit={submit} noValidate className="grid gap-5">
        <FormError error={error} />
        {caterer && (
          <Board title={t('The event')} icon={CalendarDays} tone="violet">
            <Field label={t('Which event is it from?')} error={errors.eventId} hint={t('Finished an event? Confirming its leftovers on the event page lists them all at once.')}>
              <Select value={eventId} onChange={(e) => setEventId(e.target.value)} placeholder={events.loading ? t('Loading events…') : t('Choose an event')} options={openEvents.map((ev) => [String(ev.id), `${ev.name} (${date(ev.date)})`])} />
            </Field>
            {events.data?.length === 0 && <p className="mt-2 text-sm">{t('You have no events yet.')} <Link className="link" to={`${base}/events/new`}>{t('Plan an event first')}</Link>.</p>}
            {events.data?.length > 0 && openEvents.length === 0 && <p className="mt-2 text-sm">{t('Only events that started in the last 24 hours, and whose leftovers are not confirmed yet, can take a donation.')}</p>}
          </Board>
        )}
        <Board title={t('The food')} description={t('What it is and how many servings')} icon={UtensilsCrossed}>
          <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Category')} error={errors.categoryId}><Select {...bind('categoryId')} placeholder={t('Choose one')} options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
          <Field label={t('Servings')} error={errors.confirmedQuantity}><Input type="number" min={1} max={MAX_SERVINGS} step={1} inputMode="numeric" {...bind('confirmedQuantity')} /></Field>
          <Field label={t('What is it?')} error={errors.description} className="sm:col-span-2"><Input {...bind('description')} placeholder={t('e.g. Chicken pulao and raita, in covered trays')} maxLength={500} /></Field>
          <Field label={t('Dietary information')} optional><Input {...bind('dietaryInfo')} placeholder={t('e.g. Halal, contains dairy')} maxLength={200} /></Field>
          <Field label={t('Handling notes')} optional><Input {...bind('handlingNotes')} placeholder={t('e.g. Keep warm')} maxLength={500} /></Field>
          </div>
        </Board>
        <Board title={t('Safety times')} icon={Clock3} tone="clay"
          description={<>{t('Pakistan time.')}{category && ` ${t('{category} can be safe for at most {hours} hours after preparation.', { category: category.name, hours: category.defaultSafeHours })} ${t('Allow at least {c} to collect and {s} to serve after collection.', { c: hoursText(timeWindows(category).collectMs), s: hoursText(timeWindows(category).serveMs) })}`}</>}>
          <div className="grid gap-4 sm:grid-cols-3">
          <Field label={t('Prepared at')} error={errors.preparedAt}><Input type="datetime-local" {...bind('preparedAt')} /></Field>
          <Field label={t('Safe until')} error={errors.safeUntil}><Input type="datetime-local" {...bindTime('safeUntil')} /></Field>
          <Field label={t('Collect by')} error={errors.collectionDeadline}><Input type="datetime-local" {...bindTime('collectionDeadline')} /></Field>
          </div>
        </Board>
        <Board title={t('Pickup place')} icon={MapPin} tone="blue"
          description={f.otherLocation ? t('This listing uses a different pickup place.') : `${user.organisation.address}, ${user.organisation.area} ${t('(from your profile)')}`}>
          <Checkbox className={f.otherLocation ? 'mb-4' : undefined} label={t('Pick up from a different address')} checked={f.otherLocation} onChange={(e) => set({ otherLocation: e.target.checked })} />
          {f.otherLocation && <LocationFields values={f} set={set} errors={errors} addressLabel="Pickup address" />}
        </Board>
        <FormFooter actions={<Button type="submit" size="lg" loading={!!pending} disabled={!user.verified}><ShieldCheck size={17} aria-hidden />{t('List this food')}</Button>}>
          <Checkbox label={t('I confirm this food is safe to eat and has been stored properly')} checked={f.safetyConfirmed} onChange={(e) => set({ safetyConfirmed: e.target.checked })} error={errors.safetyConfirmed} />
        </FormFooter>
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
  const t = useT();
  const locked = listing.quantities.committed > 0;
  const [f, setF] = useState(() => toForm(listing));
  const [error, setError] = useState(null);
  const [errors, setErrors] = useState({});
  const [run, pending] = useAction();
  const categories = useCategories(listing.sourceType === 'EVENT' ? 'EVENT' : 'RESTAURANT');
  const category = categories.data?.find((c) => String(c.id) === String(f.categoryId));
  const bind = (key) => ({ value: f[key], onChange: (e) => { setF((v) => ({ ...v, [key]: e.target.value })); setErrors((x) => ({ ...x, [key]: undefined })); } });

  const submit = (e) => {
    e.preventDefault();
    const changes = changedFields(toForm(listing), f);
    if (Object.keys(changes).length === 0) return onClose();
    // Same checks as creating, but only for what was changed: an untouched old time that has
    // since passed must not block a fix to the description
    const all = listingErrors(f, category, t);
    const timesChanged = TIME_KEYS.some((k) => k in changes) || 'categoryId' in changes;
    const found = Object.fromEntries(Object.entries(all).filter(([k]) => k in changes || (timesChanged && TIME_KEYS.includes(k))));
    if ('area' in changes && f.area.trim().length < 2) found.area = t('Enter the pickup area');
    if ('address' in changes && f.address.trim().length < 3) found.address = t('Enter the pickup address');
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return undefined;
    for (const k of ['categoryId', 'confirmedQuantity']) if (k in changes) changes[k] = Number(changes[k]);
    for (const k of TIME_KEYS) if (k in changes) changes[k] = fromLocalInput(changes[k]);
    for (const k of ['description', 'handlingNotes', 'dietaryInfo', 'area', 'address']) if (k in changes) changes[k] = changes[k].trim();
    // A new area must not keep the old map point; the server then uses the area's centre
    if ('area' in changes) Object.assign(changes, { latitude: null, longitude: null });
    return run(() => listingApi.update(listing.id, changes), { success: t('Listing updated.'), onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); setErrors(err.fieldErrors ?? {}); return true; } });
  };

  return (
    <Modal open wide onClose={onClose} title={t('Edit listing')}>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          {locked && <Notice tone="warn" className="mb-3">{t('Food from this listing is already offered or delivered, so only the description, notes and dietary information can change. To change anything else, withdraw it and create a new listing.')}</Notice>}
          <FormError error={error} />
        </div>
        <Field label={t('Description')} className="sm:col-span-2" error={errors.description}><Input {...bind('description')} maxLength={500} /></Field>
        <Field label={t('Handling notes')} optional error={errors.handlingNotes}><Textarea {...bind('handlingNotes')} maxLength={500} /></Field>
        <Field label={t('Dietary information')} optional error={errors.dietaryInfo}><Textarea {...bind('dietaryInfo')} maxLength={200} /></Field>
        <Field label={t('Category')} error={errors.categoryId}><Select {...bind('categoryId')} disabled={locked} options={(categories.data ?? [listing.category]).map((c) => [String(c.id), c.name])} /></Field>
        <Field label={t('Servings')} error={errors.confirmedQuantity}><Input type="number" min={1} max={MAX_SERVINGS} step={1} inputMode="numeric" {...bind('confirmedQuantity')} disabled={locked} /></Field>
        <Field label={t('Prepared at')} error={errors.preparedAt}><Input type="datetime-local" {...bind('preparedAt')} disabled={locked} /></Field>
        <Field label={t('Safe until')} error={errors.safeUntil}><Input type="datetime-local" {...bind('safeUntil')} disabled={locked} /></Field>
        <Field label={t('Collect by')} error={errors.collectionDeadline}><Input type="datetime-local" {...bind('collectionDeadline')} disabled={locked} /></Field>
        <Field label={t('Pickup area')} hint={!locked ? t('Changing the area moves the map point to the centre of the new area.') : undefined} error={errors.area ?? errors.latitude ?? errors.longitude}><Input {...bind('area')} disabled={locked} maxLength={100} /></Field>
        <Field label={t('Pickup address')} className="sm:col-span-2" error={errors.address}><Input {...bind('address')} disabled={locked} maxLength={300} /></Field>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button variant="quiet" onClick={onClose}>{t('Go back')}</Button>
          <Button type="submit" loading={!!pending}>{t('Save changes')}</Button>
        </div>
      </form>
    </Modal>
  );
}

export function ListingDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = basePath(user);
  const t = useT();
  useTitle(t('Listing #{id}', { id }));
  const query = useApi(() => listingApi.get(id), [id], { poll: 30_000 });
  const [dialog, setDialog] = useState(null);
  const [run, pending] = useAction();
  const back = user.role === 'ADMIN' ? ['/admin/monitoring?tab=listings', t('All listings')] : [`${base}/listings`, t('Back to listings')];

  return (
    <Async query={query} loadingLabel={t('Loading listing')}>
      {(l) => (
        <>
          <PageHeader back={back} icon={Soup} title={l.description} description={`${l.category.name} · ${l.donorName}`}
            actions={l.status === 'OPEN' && (<><Button variant="quiet" onClick={() => setDialog('edit')}>{t('Edit')}</Button><Button variant="danger" onClick={() => setDialog('withdraw')}>{t('Withdraw')}</Button></>)} />
          <div className="-mt-3 mb-5 flex flex-wrap gap-2">
            <Status value={l.status} />
            {l.status === 'OPEN' && <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} />}
            <FromEvent listing={l} />
          </div>
          <Columns aside={(
            <Board title={t('Details')} icon={Clock3} tone="clay">
              <Facts columns={1} className="!gap-y-3" items={[
                [t('Prepared'), dateTime(l.preparedAt)], [t('Safe until'), dateTime(l.safeUntil)], [t('Collect by'), dateTime(l.collectionDeadline)],
                [t('Pickup'), l.address ? `${l.address}, ${l.area}` : l.area], [t('Dietary information'), l.dietaryInfo], [t('Handling notes'), l.handlingNotes],
                [t('Event'), l.event && (user.donorType === 'MARQUEE_CATERER' ? <Link className="link" to={`/caterer/events/${l.event.id}`}>{l.event.name}</Link> : l.event.name)],
              ]} />
            </Board>
          )}>
            <Board title={t('{n} servings listed', { n: l.quantities.confirmed })} icon={Soup}>
              <QuantityBar label={t('Servings')} total={l.quantities.confirmed} parts={quantityParts(l.quantities).map((p) => ({ ...p, label: t(p.label) }))} />
            </Board>
            <Board title={t('NGOs offered this food')} description={t('The NGO decides whether to accept. You will see a pickup code once it does.')} icon={ListChecks} tone="blue" pad={false}>
              {l.allocations.length === 0 ? <BoardEmpty icon={HandHeart} title={t('No offers yet')}>{t("Offers appear when an NGO's request matches this food.")}</BoardEmpty> : (
                <ul className="divide-line divide-y">
                  {l.allocations.map((a) => (
                    <li key={a.id} className="hover:bg-green-soft/40 flex flex-wrap items-center gap-3 px-4 py-4 transition-colors sm:px-5">
                      <div className="min-w-0 flex-1 basis-52">
                        <Link className="link" to={`${base}/offers/${a.id}`}>{a.request.ngo.name}</Link>
                        <p className="text-ink-soft text-sm">{t('{n} servings', { n: a.quantity })}</p>
                      </div>
                      <JourneyTrail compact status={a.status} task={a.task} />
                      <Status value={a.status} />
                      {a.task && a.task.status !== 'CANCELLED' && <Link className="btn btn-quiet btn-sm" to={`${base}/tasks/${a.task.id}`}>{t('Open task')}</Link>}
                    </li>
                  ))}
                </ul>
              )}
            </Board>
          </Columns>
          {dialog === 'edit' && <EditListing listing={l} onClose={() => setDialog(null)} onDone={query.reload} />}
          <ConfirmDialog open={dialog === 'withdraw'} onClose={() => setDialog(null)} title={t('Withdraw this listing?')} confirmLabel={t('Withdraw listing')} danger pending={!!pending}
            reason={{ label: t('Reason') }}
            onConfirm={(reason) => run(() => listingApi.withdraw(l.id, reason), { success: (r) => t('Listing withdrawn. {n} offer(s) cancelled.', { n: r.cancelledAllocations }), onDone: query.reload })}>
            {t('Offers that are not picked up yet will be cancelled. Food already picked up continues to its NGO.')}
          </ConfirmDialog>
        </>
      )}
    </Async>
  );
}
