// Marquees and caterers: an agenda of events, event planning, and leftover confirmation.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Bike, CalendarDays, CircleCheckBig, KeyRound, ListChecks, Plus, Soup, Trash2, UtensilsCrossed, ClipboardCheck } from 'lucide-react';
import { allocationApi, eventApi, foodApi, insightApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useNow, useTitle } from '../../hooks/useApi.js';
import { eventBody, leftoversBody } from '../../lib/payloads.js';
import { dateTime, fromLocalInput, num, relative, time, toLocalInput } from '../../lib/format.js';
import { EVENT_TYPE_LABEL } from '../../lib/constants.js';
import { Async, Button, ButtonLink, Checkbox, ConfirmDialog, DataTable, EmptyState, Field, Figures, FormError, Input, Notice, PageHeader, Panel, Section, Select, Status, Tabs } from '../../components/ui/index.jsx';
import { VerificationNotice, useCategories } from '../../components/domain/Common.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';
import { NewMenuItem } from './Planner.jsx';
import { PickupBoard, awaitingPickup } from './Handovers.jsx';

const started = (e, now) => new Date(e.date).getTime() <= now;
const monthOf = (d) => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'Asia/Karachi' }).format(new Date(d));
const dayOf = (d) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'Asia/Karachi' }).format(new Date(d));

/** A run of events with a calendar-leaf date: the caterer's main view. `bare` fits inside a Board. */
function EventRows({ events, action, bare }) {
  return (
    <ol className={bare ? 'divide-line divide-y' : 'panel divide-line divide-y'}>
      {events.map((e) => (
        <li key={e.id} className="flex flex-wrap items-center gap-4 px-4 py-4 sm:px-5">
          <span className="crop-arch bg-sand grid h-16 w-14 shrink-0 content-center text-center" aria-hidden>
            <span className="font-display text-green block text-xl leading-none font-extrabold">{dayOf(e.date)}</span>
            <span className="text-clay-ink text-xs font-bold">{monthOf(e.date)}</span>
          </span>
          <div className="min-w-0 flex-1 basis-44">
            <Link to={`/caterer/events/${e.id}`} className="link">{e.name}</Link>
            <p className="text-ink-soft text-sm">{e.eventType ? `${EVENT_TYPE_LABEL[e.eventType]} · ` : ""}{time(e.date)} · {e.venue} · {num(e.expectedGuests)} guests</p>
            <p className="text-ink-soft text-[0.82rem]">{e.estimate.plannedServings} servings planned for about {e.estimate.neededServings} needed{e.listings.length > 0 && ` · ${e.listings.length} leftover listing(s)`}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2"><Status value={e.status} />{action?.(e)}</div>
        </li>
      ))}
    </ol>
  );
}

export function CatererOverview() {
  useTitle('Agenda');
  const { user } = useAuth();
  const now = useNow(60_000);
  const events = useApi(() => eventApi.list(), []);
  const tasks = useApi(() => taskApi.mine(), [], { poll: 30_000 });
  const offers = useApi(() => allocationApi.list({ status: 'PROPOSED,ACCEPTED,PICKED_UP' }), [], { poll: 45_000 });
  const impact = useApi(() => insightApi.impact({ scope: 'mine', days: 30 }), []);
  const waiting = awaitingPickup(tasks.data ?? []);

  return (
    <>
      <Welcome hello={`${greeting()}, ${user.name.split(' ')[0]}`} title="Your event agenda" description="Plan the food, and when an event ends, pass on what was left."
        actions={user.verified && <ButtonLink to="/caterer/events/new" variant="accent"><Plus size={17} aria-hidden />Plan an event</ButtonLink>} />
      <VerificationNotice />
      {impact.data && (
        <Figures className="mb-5" items={[
          { label: 'Rescued, 30 days', value: num(impact.data.totals.rescued), note: `${impact.data.totals.deliveries} verified deliveries`, icon: CircleCheckBig },
          { label: 'Listed, 30 days', value: num(impact.data.totals.listed), note: 'servings offered to NGOs', icon: Soup },
          { label: 'Lost, 30 days', value: num(impact.data.totals.lost), note: 'expired or lost on the way', icon: Trash2 },
          { label: 'Offers in progress', value: offers.data?.length ?? '-', note: 'with NGOs now', icon: ListChecks },
        ]} />
      )}

      <Columns aside={(
        <>
          {waiting.length > 0 && (
            <Board title="Leaving your venue now" icon={KeyRound} pad={false}>
              <PickupBoard tasks={waiting.slice(0, 3)} base="/caterer" />
            </Board>
          )}
          <Shortcuts items={[
            { to: '/caterer/listings', icon: Soup, label: 'Donations', hint: 'Everything you have offered' },
            { to: '/caterer/handovers', icon: KeyRound, label: 'Pickup codes', hint: 'Show a code at handover' },
            { to: '/caterer/riders', icon: Bike, label: 'Food Riders', hint: 'Applications and your team' },
          ]} />
        </>
      )}>
        <Async query={events} loadingLabel="Loading events">
          {(all) => {
            const follow = all.filter((e) => e.status !== 'CONFIRMED' && started(e, now)).sort((a, b) => new Date(a.date) - new Date(b.date));
            const upcoming = all.filter((e) => e.status === 'PLANNED' && !started(e, now)).sort((a, b) => new Date(a.date) - new Date(b.date));
            return (
              <>
                {follow.length > 0 && (
                  <Board title="Waiting for your leftovers" description="These events have started. Confirm what is left while it is still safe." icon={ClipboardCheck} pad={false}>
                    <EventRows bare events={follow} action={(e) => user.verified && <Link className="btn btn-primary btn-sm" to={`/caterer/events/${e.id}#leftovers`}>Confirm leftovers</Link>} />
                  </Board>
                )}
                <Board title="Coming up" icon={CalendarDays} pad={false} action={<BoardLink to="/caterer/events">All events</BoardLink>}>
                  {upcoming.length ? <EventRows bare events={upcoming.slice(0, 5)} action={(e) => <span className="text-sm font-bold">{relative(e.date, now)}</span>} />
                    : <BoardEmpty icon={CalendarDays} title="No upcoming events">Plan an event to see how much food it really needs.</BoardEmpty>}
                </Board>
              </>
            );
          }}
        </Async>
      </Columns>
    </>
  );
}

export function Events() {
  useTitle('Events');
  const { user } = useAuth();
  const query = useApi(() => eventApi.list(), []);
  const [tab, setTab] = useState('ALL');
  return (
    <>
      <PageHeader title="Events" description="Every event and where it stands." actions={user.verified && <ButtonLink to="/caterer/events/new"><Plus size={17} aria-hidden />Plan an event</ButtonLink>} />
      <VerificationNotice />
      <Async query={query}>
        {(all) => {
          const rows = all.filter((e) => tab === 'ALL' || e.status === tab);
          const count = (s) => all.filter((e) => e.status === s).length;
          return (
            <>
              <div className="mb-4"><Tabs value={tab} onChange={setTab} options={[['ALL', 'All', all.length], ['PLANNED', 'Planned', count('PLANNED')], ['COMPLETED', 'Held', count('COMPLETED')], ['CONFIRMED', 'Confirmed', count('CONFIRMED')]]} /></div>
              {rows.length ? <EventRows events={rows} /> : <EmptyState icon={CalendarDays} title="No events here">Events you plan appear in this list.</EmptyState>}
            </>
          );
        }}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- create / edit

const blankEvent = () => ({ eventType: '', name: '', date: toLocalInput(Date.now() + 86_400_000), venue: '', expectedGuests: '', servingsPerGuest: '1', plans: [], useSuggestedMenu: true });

export function EventForm() {
  const { id } = useParams();
  const editing = !!id;
  useTitle(editing ? 'Edit event' : 'Plan an event');
  const { user } = useAuth();
  const navigate = useNavigate();
  const existing = useApi(() => eventApi.get(id), [id], { enabled: editing });
  const items = useApi(() => foodApi.items(), [], { enabled: user.verified });
  const [f, setF] = useState(blankEvent);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [run, pending] = useAction();
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((v) => ({ ...v, [k]: e.target.value })) });
  const setPlan = (i, patch) => setF((v) => ({ ...v, plans: v.plans.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));

  useEffect(() => {
    const e = existing.data;
    if (!e) return;
    setF({ eventType: e.eventType ?? '', useSuggestedMenu: false, name: e.name, date: toLocalInput(e.date), venue: e.venue, expectedGuests: String(e.expectedGuests), servingsPerGuest: String(e.servingsPerGuest), plans: e.foodPlans.map((p) => ({ foodItemId: String(p.foodItemId), plannedServings: String(p.plannedServings) })) });
  }, [existing.data]);

  // Same arithmetic as the server's estimate, shown while typing
  const needed = Math.ceil(Math.round(Number(f.expectedGuests || 0) * Number(f.servingsPerGuest || 0) * 100) / 100);
  const planned = f.plans.reduce((s, p) => s + Number(p.plannedServings || 0), 0);

  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (f.name.trim().length < 3) found.name = 'At least 3 characters';
    if (!fromLocalInput(f.date)) found.date = 'Enter the date and time';
    if (f.venue.trim().length < 3) found.venue = 'At least 3 characters';
    if (!Number.isInteger(Number(f.expectedGuests)) || Number(f.expectedGuests) < 1) found.expectedGuests = 'At least 1 guest';
    if (!(Number(f.servingsPerGuest) >= 0.1 && Number(f.servingsPerGuest) <= 10)) found.servingsPerGuest = 'Between 0.1 and 10';
    const chosen = f.plans.filter((p) => p.foodItemId);
    if (new Set(chosen.map((p) => p.foodItemId)).size !== chosen.length) found.plans = 'Each menu item can appear only once in a food plan';
    if (f.plans.some((p) => !p.foodItemId || !(Number(p.plannedServings) >= 1))) found.plans = 'Choose a dish and at least 1 serving on every line, or remove the line';
    if (!f.eventType) found.eventType = 'Choose the kind of event';
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    // A new event with no dishes chosen starts from the suggested menu for its type
    const createBody = { ...eventBody(f), ...(f.useSuggestedMenu && f.plans.length === 0 ? { useSuggestedMenu: true } : {}) };
    run(() => (editing ? eventApi.update(id, eventBody(f)) : eventApi.create(createBody)), {
      success: editing ? 'Event updated.' : 'Event planned.',
      onDone: (saved) => navigate(`/caterer/events/${saved.id}`),
      onError: (err) => { setError(err); setErrors(err.fieldErrors); return true; },
    });
  };

  if (editing && existing.data === undefined) return <Async query={existing}>{() => null}</Async>;

  return (
    <div className="max-w-3xl">
      <PageHeader back={[editing ? `/caterer/events/${id}` : '/caterer', 'Back']} title={editing ? 'Edit event' : 'Plan an event'} />
      <VerificationNotice />
      <form onSubmit={submit} noValidate className="grid gap-5">
        <FormError error={error} />
        <Panel className="grid gap-4 sm:grid-cols-2">
          <Field label="Kind of event" error={errors.eventType}><Select {...bind('eventType')} placeholder="Choose one" options={Object.entries(EVENT_TYPE_LABEL)} /></Field>
          <Field label="Event name" error={errors.name}><Input {...bind('name')} placeholder="e.g. Walima reception" maxLength={120} /></Field>
          <Field label="Date and time" hint="Pakistan time" error={errors.date}><Input type="datetime-local" {...bind('date')} /></Field>
          <Field label="Venue" error={errors.venue}><Input {...bind('venue')} maxLength={200} /></Field>
          <Field label="Expected guests" error={errors.expectedGuests}><Input type="number" min={1} inputMode="numeric" {...bind('expectedGuests')} /></Field>
          <Field label="Servings per guest" error={errors.servingsPerGuest}><Input type="number" min={0.1} max={10} step="0.1" {...bind('servingsPerGuest')} /></Field>
        </Panel>
        <Panel>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-bold">Food plan</h2>
            <Button variant="quiet" size="sm" onClick={() => setAdding(true)} disabled={!user.verified}><Plus size={15} aria-hidden />New menu item</Button>
          </div>
          <div className="grid gap-3">
            {f.plans.map((p, i) => (
              <div key={i} className="grid grid-cols-[1fr_6.5rem_auto] items-center gap-2">
                <Select aria-label={`Dish ${i + 1}`} value={p.foodItemId} onChange={(e) => setPlan(i, { foodItemId: e.target.value })} placeholder="Choose a dish" options={(items.data ?? []).map((m) => [String(m.id), m.name])} />
                <Input aria-label={`Servings of dish ${i + 1}`} type="number" min={1} placeholder="Servings" value={p.plannedServings} onChange={(e) => setPlan(i, { plannedServings: e.target.value })} />
                <button type="button" className="btn btn-quiet !px-3" onClick={() => setF((v) => ({ ...v, plans: v.plans.filter((_, j) => j !== i) }))} aria-label={`Remove dish ${i + 1}`}><Trash2 size={16} aria-hidden /></button>
              </div>
            ))}
          </div>
          <Button variant="quiet" size="sm" className="mt-3" onClick={() => setF((v) => ({ ...v, plans: [...v.plans, { foodItemId: '', plannedServings: '' }] }))}>Add a dish to the plan</Button>
          {errors.plans && <p className="mt-2 text-sm font-medium text-danger" role="alert">{errors.plans}</p>}
          {f.eventType && <SuggestedMenu eventType={f.eventType} guests={Number(f.expectedGuests) || 100} editing={editing} useIt={f.useSuggestedMenu && f.plans.length === 0} onUse={(v) => setF((x) => ({ ...x, useSuggestedMenu: v }))} eventId={id} onApplied={(saved) => navigate(`/caterer/events/${saved.id}`)} />}
          {needed > 0 && <Notice tone={planned > needed ? 'warn' : 'sand'} className="mt-4">About {needed} servings needed; {planned} planned.{planned > needed && ` About ${planned - needed} may be left over.`} This is for information only.</Notice>}
        </Panel>
        <Button type="submit" size="lg" className="justify-self-start" loading={!!pending} disabled={!user.verified}>{editing ? 'Save event' : 'Create event'}</Button>
      </form>
      {adding && <NewMenuItem onClose={() => setAdding(false)} onDone={items.reload} />}
    </div>
  );
}

/** The traditional menu for the event type, sized for the guests (servings follow the guest count). */
function SuggestedMenu({ eventType, guests, editing, useIt, onUse, eventId, onApplied }) {
  const types = useApi(() => eventApi.types(guests), [guests]);
  const [run, pending] = useAction();
  const menu = types.data?.find((t) => t.type === eventType)?.suggestedMenu ?? [];
  if (!menu.length) return null;
  return (
    <div className="bg-sand mt-4 rounded-lg p-4">
      <p className="font-semibold">Suggested menu for a {EVENT_TYPE_LABEL[eventType]} of {guests} guests</p>
      <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{menu.map((d) => <li key={d.name}>{d.name} <span className="text-ink-soft">({d.category}): {d.plannedServings} servings</span></li>)}</ul>
      {editing
        ? <Button size="sm" className="mt-3" loading={!!pending} onClick={() => run(() => eventApi.suggestedMenu(eventId, eventType), { success: 'Food plan replaced with the suggested menu.', onDone: onApplied })}>Use this menu (replaces the plan)</Button>
        : <Checkbox className="mt-3" label="Start with this menu (you can edit it after creating the event)" checked={useIt} onChange={(e) => onUse(e.target.checked)} />}
    </div>
  );
}

// ---------------------------------------------------------------- detail and leftovers

function Leftovers({ event, onDone }) {
  const categories = useCategories('EVENT');
  const [rows, setRows] = useState(() => event.foodPlans.slice(0, 1).map((p) => ({ categoryId: String(p.foodItem.categoryId), description: p.foodItem.name, quantity: '' })));
  const [safe, setSafe] = useState(false);
  const [problem, setProblem] = useState(null);
  const [confirmNone, setConfirmNone] = useState(false);
  const [run, pending] = useAction();
  const planned = event.estimate.plannedServings;
  const total = rows.reduce((s, r) => s + Number(r.quantity || 0), 0);
  const setRow = (i, patch) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const send = (list) => run(() => eventApi.leftovers(event.id, leftoversBody(list, safe)), {
    success: (r) => (r.listingsCreated ? `${r.listingsCreated} listing(s) created. Matching has started.` : 'Confirmed: no leftovers.'),
    onDone,
    onError: (err) => { setProblem(err); return true; },
  });

  const submit = (e) => {
    e.preventDefault();
    let message = null;
    if (rows.length === 0) message = 'Add at least one leftover dish, or choose "There were no leftovers"';
    else if (rows.some((r) => !r.categoryId || r.description.trim().length < 3 || !(Number(r.quantity) >= 1))) message = 'Give every line a category, a description and at least 1 serving';
    else if (planned > 0 && total > planned) message = `Leftovers (${total} servings) cannot be more than the ${planned} servings planned`;
    else if (!safe) message = 'You must confirm the food is safe to eat';
    setProblem(message && { message });
    if (!message) send(rows);
  };

  return (
    <Panel>
      <h2 className="text-xl font-bold">What was left?</h2>
      <p className="mb-4 text-ink-soft">Each line becomes a listing for NGOs. By default it counts as prepared at the event time, safe for its category's hours, with collection closing early enough for a rider to reach the nearest NGO in time.</p>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={problem} />
        {rows.map((r, i) => (
          <fieldset key={i} className="grid gap-3 rounded-md bg-sand/60 p-4 sm:grid-cols-[1fr_1.4fr_6.5rem]">
            <legend className="sr-only">Leftover {i + 1}</legend>
            <Field label="Category"><Select value={r.categoryId} onChange={(e) => setRow(i, { categoryId: e.target.value })} placeholder="Choose" options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
            <Field label="Description"><Input value={r.description} onChange={(e) => setRow(i, { description: e.target.value })} maxLength={500} /></Field>
            <Field label="Servings"><Input type="number" min={1} inputMode="numeric" value={r.quantity} onChange={(e) => setRow(i, { quantity: e.target.value })} /></Field>
            <details className="sm:col-span-3">
              <summary className="cursor-pointer text-sm font-semibold text-green">Times and notes (optional)</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label="Safe until" optional><Input type="datetime-local" value={r.safeUntil ?? ''} onChange={(e) => setRow(i, { safeUntil: e.target.value })} /></Field>
                <Field label="Collect by" optional><Input type="datetime-local" value={r.collectionDeadline ?? ''} onChange={(e) => setRow(i, { collectionDeadline: e.target.value })} /></Field>
                <Field label="Handling notes" optional><Input value={r.handlingNotes ?? ''} onChange={(e) => setRow(i, { handlingNotes: e.target.value })} /></Field>
                <Field label="Dietary information" optional><Input value={r.dietaryInfo ?? ''} onChange={(e) => setRow(i, { dietaryInfo: e.target.value })} /></Field>
              </div>
            </details>
            <button type="button" className="link cursor-pointer justify-self-start text-sm sm:col-span-3" onClick={() => setRows((list) => list.filter((_, j) => j !== i))}>Remove this line</button>
          </fieldset>
        ))}
        <Button variant="quiet" className="justify-self-start" onClick={() => setRows((list) => [...list, { categoryId: '', description: '', quantity: '' }])}><Plus size={16} aria-hidden />Add a leftover dish</Button>
        {rows.length > 0 && <Checkbox label="I confirm this food is safe to eat and has been stored properly" checked={safe} onChange={(e) => setSafe(e.target.checked)} />}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={!!pending}>Confirm and list {total || ''} servings</Button>
          <Button variant="quiet" onClick={() => setConfirmNone(true)}>There were no leftovers</Button>
        </div>
      </form>
      <ConfirmDialog open={confirmNone} onClose={() => setConfirmNone(false)} title="Confirm there were no leftovers?" confirmLabel="Confirm no leftovers" onConfirm={() => send([])}>
        This closes the event. You will not be able to add leftovers later.
      </ConfirmDialog>
    </Panel>
  );
}

export function EventDetail() {
  const { id } = useParams();
  useTitle('Event');
  const { user } = useAuth();
  const now = useNow(60_000);
  const query = useApi(() => eventApi.get(id), [id]);
  const [run, pending] = useAction();
  return (
    <Async query={query} loadingLabel="Loading event">
      {(e) => (
        <>
          <PageHeader back={['/caterer/events', 'All events']} title={e.name} description={`${dateTime(e.date)} · ${e.venue}`}
            actions={user.verified && e.status === 'PLANNED' && (
              <>
                <ButtonLink to={`/caterer/events/${e.id}/edit`} variant="quiet">Edit</ButtonLink>
                {started(e, now) && <Button loading={!!pending} onClick={() => run(() => eventApi.complete(e.id), { success: 'Event marked as held.', onDone: query.reload })}>Mark as held</Button>}
              </>
            )} />
          <VerificationNotice />
          <div className="mb-4"><Status value={e.status} /></div>
          <Figures className="mb-5" items={[
            { label: 'Expected guests', value: num(e.expectedGuests), note: `${e.servingsPerGuest} serving(s) each`, icon: CalendarDays },
            { label: 'Servings needed', value: num(e.estimate.neededServings), note: 'estimate', icon: UtensilsCrossed },
            { label: 'Servings planned', value: num(e.estimate.plannedServings), icon: ClipboardCheck },
            { label: 'Planned above need', value: num(e.estimate.overPlanned), tone: e.estimate.overPlanned ? 'warn' : undefined, icon: Soup },
          ]} />
          <Columns aside={(
            <Board title="Food plan" icon={UtensilsCrossed} pad={false}>
              {e.foodPlans.length ? (
                <ul className="divide-line divide-y">
                  {e.foodPlans.map((p) => <li key={p.foodItem.id} className="flex justify-between gap-3 px-4 py-3 text-sm sm:px-5"><span className="font-semibold">{p.foodItem.name}</span><span className="text-ink-soft whitespace-nowrap">{p.plannedServings} servings</span></li>)}
                </ul>
              ) : <BoardEmpty title="No dishes planned" />}
            </Board>
          )}>
            {e.estimate.warning && <Notice tone="warn">{e.estimate.warning}</Notice>}
            <div id="leftovers" className="grid gap-5">
              {e.status !== 'CONFIRMED' && started(e, now) && user.verified && <Leftovers event={e} onDone={query.reload} />}
              {e.status !== 'CONFIRMED' && !started(e, now) && <Notice tone="sand">You can confirm leftovers once the event has started.</Notice>}
            </div>
            {e.status === 'CONFIRMED' && (
              <Section title="Leftovers donated" className="!mb-0">
                <DataTable rows={e.listings} empty={<EmptyState compact title="No leftovers were reported for this event" />} columns={[
                  { header: 'Food', cell: (l) => <Link className="link" to={`/caterer/listings/${l.id}`}>{l.description}</Link> },
                  { header: 'Category', cell: (l) => l.category.name },
                  { header: 'Servings', align: 'right', cell: (l) => l.confirmedQuantity },
                  { header: 'Safe until', cell: (l) => dateTime(l.safeUntil) },
                  { header: 'Status', cell: (l) => <Status value={l.status} /> },
                ]} />
              </Section>
            )}
          </Columns>
        </>
      )}
    </Async>
  );
}
