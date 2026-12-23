// Marquees and caterers: an agenda of events, event planning, and leftover confirmation.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarDays, CalendarPlus, CircleCheckBig, KeyRound, ListChecks, Plus, Soup, Trash2, UtensilsCrossed, ClipboardCheck, Clock3, UsersRound, PartyPopper, HandHeart, Hourglass } from 'lucide-react';
import { allocationApi, eventApi, foodApi, insightApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useNow, useTitle } from '../../hooks/useApi.js';
import { eventBody, leftoversBody, planLines } from '../../lib/payloads.js';
import { isWhole } from '../../lib/validate.js';
import { dateTime, fromLocalInput, num, percent, time, toLocalInput } from '../../lib/format.js';
import { EVENT_TYPE_LABEL, EVENT_LEFTOVER_HOURS, leftoverWindowOpen } from '../../lib/constants.js';
import { Async, Button, ButtonLink, Checkbox, ConfirmDialog, DataTable, EmptyState, Field, Figures, FormError, Input, Notice, PageHeader, Select, Skeleton, Status, Tabs, Tag, cx } from '../../components/ui/index.jsx';
import { VerificationNotice, useCategories } from '../../components/domain/Common.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, greeting } from '../../components/ui/dashboard.jsx';
import { CommandBanner, Glance } from '../admin/CommandCentre.jsx';
import { NewMenuItem } from './Planner.jsx';
import { FormFooter, HeroStats, SectionTitle } from './DonorKit.jsx';
import { PickupBoard, awaitingPickup } from './Handovers.jsx';

const started = (e, now) => new Date(e.date).getTime() <= now;
const monthOf = (d) => new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'Asia/Karachi' }).format(new Date(d));
const dayOf = (d) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', timeZone: 'Asia/Karachi' }).format(new Date(d));
const weekdayOf = (d) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'Asia/Karachi' }).format(new Date(d));

/** "in 3 days", "in 5 h", "started 2 h ago": the countdown on an event card. */
function countdown(date, now, t) {
  const diff = new Date(date).getTime() - now;
  const abs = Math.abs(diff);
  const n = abs < 3_600_000 ? Math.max(1, Math.round(abs / 60_000)) : abs < 172_800_000 ? Math.round(abs / 3_600_000) : Math.round(abs / 86_400_000);
  const unit = abs < 3_600_000 ? 'min' : abs < 172_800_000 ? 'h' : 'days';
  return diff >= 0 ? t(`in {n} ${unit}`, { n }) : t(`started {n} ${unit} ago`, { n });
}

/** The calendar-leaf date used on every event. */
function DateLeaf({ date, tone = 'sand' }) {
  const t = useT();
  return (
    <span className={cx('crop-arch grid h-16 w-14 shrink-0 content-center text-center', tone === 'clay' ? 'bg-[var(--color-surface)]' : 'bg-sand')} aria-hidden>
      <span className="font-display text-green block text-xl leading-none font-extrabold">{dayOf(date)}</span>
      <span className="text-clay-ink text-xs font-bold">{t(monthOf(date))}</span>
    </span>
  );
}

const typeLabel = (e, t) => (e.eventType ? t(EVENT_TYPE_LABEL[e.eventType] ?? e.eventType) : null);

/** A run of events with a calendar-leaf date: the full events list. */
function EventRows({ events, action }) {
  const t = useT();
  return (
    <ol className="panel divide-line stagger divide-y overflow-hidden">
      {events.map((e) => (
        <li key={e.id} className="hover:bg-green-soft/40 flex flex-wrap items-center gap-4 px-4 py-4 transition-colors sm:px-5">
          <DateLeaf date={e.date} />
          <div className="min-w-0 flex-1 basis-44">
            <Link to={`/caterer/events/${e.id}`} className="font-display text-[1rem] font-semibold hover:underline">{e.name}</Link>
            <p className="text-ink-soft text-sm">{typeLabel(e, t) && `${typeLabel(e, t)} · `}{time(e.date)} · {e.venue} · {t('{n} guests', { n: num(e.expectedGuests) })}</p>
            <p className="text-ink-soft text-[0.82rem]">
              {t('{planned} servings planned for about {needed} needed', { planned: num(e.estimate.plannedServings), needed: num(e.estimate.neededServings) })}
              {e.listings.length > 0 && ` · ${t('{n} leftover listing(s)', { n: e.listings.length })}`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2"><Status value={e.status} />{action?.(e)}</div>
        </li>
      ))}
    </ol>
  );
}

/** One event as a compact row: date leaf, name and place, tags, and (when it waits) the confirm button. */
function EventLine({ event: e, now, waiting, verified }) {
  const t = useT();
  const soon = !waiting && new Date(e.date).getTime() - now < 86_400_000;
  return (
    <li className={cx('flex flex-wrap items-center gap-x-4 gap-y-2.5 px-5 py-3.5 transition-colors hover:bg-sand/60', waiting && 'bg-clay-soft/40')}>
      <DateLeaf date={e.date} tone={waiting ? 'clay' : 'sand'} />
      <div className="min-w-0 flex-1 basis-56">
        <Link to={`/caterer/events/${e.id}`} className="font-display text-[1rem] font-semibold hover:underline">{e.name}</Link>
        <p className="text-ink-soft truncate text-[0.82rem]" title={e.venue}>{t(weekdayOf(e.date))} · {time(e.date)} · {e.venue}</p>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {typeLabel(e, t) && <Tag tone="info" icon={false}>{typeLabel(e, t)}</Tag>}
          <Tag tone="neutral" icon={UsersRound}>{t('{n} guests', { n: num(e.expectedGuests) })}</Tag>
          <Tag tone={waiting ? 'warn' : soon ? 'active' : 'neutral'} icon={Clock3}>{countdown(e.date, now, t)}</Tag>
        </div>
      </div>
      <div className="flex min-w-0 flex-col items-start gap-2 sm:items-end">
        <p className="text-ink-soft text-[0.8rem] sm:text-right">
          {t('{planned} servings planned for about {needed} needed', { planned: num(e.estimate.plannedServings), needed: num(e.estimate.neededServings) })}
          {e.estimate.overPlanned > 0 && <span className="text-clay-ink block font-semibold">{t('{n} above need', { n: num(e.estimate.overPlanned) })}</span>}
        </p>
        {waiting && verified && (
          <Link className="btn btn-primary btn-sm" to={`/caterer/events/${e.id}#leftovers`}><ClipboardCheck size={15} aria-hidden />{t('Confirm leftovers')}</Link>
        )}
      </div>
    </li>
  );
}

/** Planned against needed, over the events that are still open. */
function PlanningCheck({ events }) {
  const t = useT();
  const open = events.filter((e) => e.status !== 'CONFIRMED');
  const planned = open.reduce((n, e) => n + e.estimate.plannedServings, 0);
  const needed = open.reduce((n, e) => n + e.estimate.neededServings, 0);
  const over = open.reduce((n, e) => n + e.estimate.overPlanned, 0);
  const share = planned > 0 ? Math.min(100, Math.round((needed / planned) * 100)) : 0;
  return (
    <Board icon={ListChecks} tone="blue" title={t('Planning check')} description={t('Across your open events')} className="h-full">
      {open.length === 0 ? <p className="text-ink-soft text-sm">{t('Plan an event to see how much food it really needs.')}</p> : (
        <div className="flex h-full flex-col justify-center">
          <dl className="grid grid-cols-3 gap-3 text-center">
            <div><dd className="font-display text-[2rem] leading-none font-semibold tabular-nums">{num(planned)}</dd><dt className="text-ink-soft mt-1 text-[0.74rem]">{t('planned')}</dt></div>
            <div><dd className="font-display text-[2rem] leading-none font-semibold tabular-nums">{num(needed)}</dd><dt className="text-ink-soft mt-1 text-[0.74rem]">{t('needed')}</dt></div>
            <div><dd className={cx('font-display text-[2rem] leading-none font-semibold tabular-nums', over > 0 && 'text-clay-ink')}>{num(over)}</dd><dt className="text-ink-soft mt-1 text-[0.74rem]">{t('above need')}</dt></div>
          </dl>
          <div className="bg-sand-deep/60 mt-4 h-2 overflow-hidden rounded-full" role="img" aria-label={t('{n}% of the planned food is needed', { n: share })}><span className="bg-green block h-full rounded-full" style={{ width: `${share}%` }} /></div>
          <p className="text-ink-soft mt-2 text-[0.8rem]">{over > 0 ? t('Planning closer to need leaves less to throw away.') : t('Your plans match what the guests need.')}</p>
        </div>
      )}
    </Board>
  );
}

export function CatererOverview() {
  useTitle('Agenda');
  const t = useT();
  const { user } = useAuth();
  const now = useNow(60_000);
  const events = useApi(() => eventApi.list(), []);
  const tasks = useApi(() => taskApi.mine(), [], { poll: 30_000 });
  const offers = useApi(() => allocationApi.list({ status: 'PROPOSED,ACCEPTED,PICKED_UP' }), [], { poll: 45_000 });
  const impact = useApi(() => insightApi.impact({ scope: 'mine', days: 30 }), []);
  const waiting = awaitingPickup(tasks.data ?? []);
  const allEvents = events.data ?? null;
  const follow = allEvents ? allEvents.filter((e) => e.status !== 'CONFIRMED' && started(e, now)).sort((a, b) => new Date(a.date) - new Date(b.date)) : [];
  const upcoming = allEvents ? allEvents.filter((e) => e.status === 'PLANNED' && !started(e, now)).sort((a, b) => new Date(a.date) - new Date(b.date)) : [];
  const toConfirm = allEvents ? follow.length : undefined;
  const ready = tasks.data ? waiting.length : undefined;
  const needsYou = toConfirm !== undefined && ready !== undefined ? toConfirm + ready : undefined;
  const totals = impact.data?.totals;

  return (
    <>
      <div className="@container mb-6">
      <div className="grid gap-5 @5xl:grid-cols-[minmax(0,1fr)_21rem]">
      <CommandBanner
        className="!mb-0"
        hello={`${t(greeting())}, ${user.name.split(' ')[0]}`}
        kicker={t('Your event agenda')}
        statement={needsYou === undefined ? t('Gathering your agenda') : needsYou === 0 ? t('All clear. Nothing is waiting on you.') : `${needsYou} ${needsYou === 1 ? t('thing needs') : t('things need')} ${t('you right now.')}`}
        action={user.verified && <ButtonLink to="/caterer/events/new" variant="accent"><Plus size={16} aria-hidden />{t('Plan an event')}</ButtonLink>}
        figures={[
          { label: t('Coming up'), value: allEvents ? upcoming.length : undefined },
          { label: t('Ready to hand over'), value: ready },
          { label: t('Offers in progress'), value: offers.data?.length },
          { label: t('Leftovers to confirm'), value: toConfirm },
        ]}
        label={t('Right now')}
        side={false} />
      {allEvents ? <PlanningCheck events={allEvents} /> : <Skeleton className="h-full min-h-40 w-full !rounded-[var(--radius-lg)]" />}
      </div>
      </div>
      <VerificationNotice />
      <Glance title={t('Last 30 days')} items={[
        { label: t('Rescued, 30 days'), value: totals ? num(totals.rescued) : '-', note: totals ? t('{n} verified deliveries', { n: num(totals.deliveries) }) : undefined },
        { label: t('Listed, 30 days'), value: totals ? num(totals.listed) : '-', note: t('servings offered to NGOs') },
        { label: t('Rescue rate'), value: totals ? percent(totals.rescueRate) : '-', note: t('of what you listed') },
        { label: t('Lost, 30 days'), value: totals ? num(totals.lost) : '-', note: t('expired or lost on the way') },
      ]} />

      <Columns aside={(
        <>
          {waiting.length > 0 && (
            <Board title={t('Leaving your venue now')} icon={KeyRound} tone="clay" pad={false} action={<BoardLink to="/caterer/handovers">{t('All handovers')}</BoardLink>}>
              <PickupBoard tasks={waiting.slice(0, 3)} base="/caterer" />
            </Board>
          )}
          <Shortcuts title={t('Quick actions')} items={[
            user.verified && { to: '/caterer/events/new', icon: Plus, label: t('Plan an event'), hint: t('See how much food it really needs') },
            { to: '/caterer/events', icon: CalendarDays, label: t('All events'), hint: t('Planned, held and confirmed') },
            { to: '/caterer/listings', icon: Soup, label: t('Donations'), hint: t('Everything you have offered') },
            { to: '/caterer/handovers', icon: KeyRound, label: t('Handovers'), hint: t('Enter the rider\'s pickup code') },
          ]} />
        </>
      )}>
        <Async query={events} loadingLabel={t('Loading events')}>
          {() => (
            <div className="grid gap-5">
              {follow.length > 0 && (
                <Board icon={Hourglass} tone="clay" title={t('Waiting for your leftovers')} description={t('These events have started. Confirm what is left while it is still safe.')} pad={false}
                  action={<Tag tone="warn">{t('{n} to confirm', { n: follow.length })}</Tag>}>
                  <ul className="divide-line stagger divide-y">
                    {follow.map((e) => <EventLine key={e.id} event={e} now={now} waiting verified={user.verified} />)}
                  </ul>
                </Board>
              )}
              <Board icon={PartyPopper} tone="green" title={t('Coming up')} pad={false} action={<BoardLink to="/caterer/events">{t('All events')}</BoardLink>}>
                {upcoming.length ? (
                  <ul className="divide-line stagger divide-y">
                    {upcoming.slice(0, 6).map((e) => <EventLine key={e.id} event={e} now={now} />)}
                  </ul>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
                    <span className="icon-chip" data-tone="green" aria-hidden><CalendarDays size={18} /></span>
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="font-semibold">{t('No upcoming events')}</p>
                      <p className="text-ink-soft text-[0.85rem]">{t('Plan each booking with its guest count: the suggested menu shows how much food it really needs.')}</p>
                    </div>
                    {user.verified && <ButtonLink to="/caterer/events/new" size="sm">{t('Plan an event')}</ButtonLink>}
                  </div>
                )}
              </Board>
            </div>
          )}
        </Async>
      </Columns>
    </>
  );
}

export function Events() {
  useTitle('Events');
  const t = useT();
  const { user } = useAuth();
  const query = useApi(() => eventApi.list(), []);
  const [tab, setTab] = useState('ALL');
  return (
    <>
      <PageHeader icon={CalendarDays} title={t('Events')} description={t('Every event and where it stands.')} actions={user.verified && <ButtonLink to="/caterer/events/new"><Plus size={17} aria-hidden />{t('Plan an event')}</ButtonLink>} />
      <VerificationNotice />
      <Async query={query} loadingLabel={t('Loading events')}>
        {(all) => {
          const rows = all.filter((e) => tab === 'ALL' || e.status === tab);
          const count = (s) => all.filter((e) => e.status === s).length;
          return (
            <>
              <div className="toolbar"><Tabs label={t('Filter')} value={tab} onChange={setTab} options={[['ALL', t('All'), all.length], ['PLANNED', t('Planned'), count('PLANNED')], ['COMPLETED', t('Held'), count('COMPLETED')], ['CONFIRMED', t('Confirmed'), count('CONFIRMED')]]} /></div>
              {rows.length ? <EventRows key={tab} events={rows} /> : (
                <EmptyState icon={CalendarDays} title={t('No events here')} tips={tab === 'ALL' ? [t('Plan each booking with its guest count.'), t('After the event, confirm the leftovers so they reach an NGO.')] : undefined}>
                  {t('Events you plan appear in this list.')}
                </EmptyState>
              )}
            </>
          );
        }}
      </Async>
    </>
  );
}


// ---------------------------------------------------------------- create / edit

// Server limits (backend event.routes.js)
const MAX_DISHES = 50;
const MAX_LEFTOVER_LINES = 30;
const MAX_SERVINGS = 100000;

// Comparable snapshot of the form, to tell whether anything was edited
const formKey = (f) => JSON.stringify({ ...f, useSuggestedMenu: undefined, plans: f.plans.map((p) => [p.foodItemId, String(p.plannedServings).trim()]) });

const blankEvent = () => ({ eventType: '', name: '', date: toLocalInput(Date.now() + 86_400_000), venue: '', expectedGuests: '', servingsPerGuest: '1', plans: [], useSuggestedMenu: true });

export function EventForm() {
  const { id } = useParams();
  const editing = !!id;
  const t = useT();
  useTitle(editing ? t('Edit event') : t('Plan an event'));
  const { user } = useAuth();
  const navigate = useNavigate();
  const existing = useApi(() => eventApi.get(id), [id], { enabled: editing });
  const items = useApi(() => foodApi.items(), [], { enabled: user.verified });
  const [f, setF] = useState(blankEvent);
  const [loaded, setLoaded] = useState(null); // the saved event as form values (edit mode)
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [run, pending] = useAction();
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((v) => ({ ...v, [k]: e.target.value })) });
  const setPlan = (i, patch) => setF((v) => ({ ...v, plans: v.plans.map((p, j) => (j === i ? { ...p, ...patch } : p)) }));

  useEffect(() => {
    const e = existing.data;
    if (!e) return;
    const values = { eventType: e.eventType ?? '', useSuggestedMenu: false, name: e.name, date: toLocalInput(e.date), venue: e.venue, expectedGuests: String(e.expectedGuests), servingsPerGuest: String(e.servingsPerGuest), plans: e.foodPlans.map((p) => ({ foodItemId: String(p.foodItemId), plannedServings: String(p.plannedServings) })) };
    setF(values);
    setLoaded(values);
  }, [existing.data]);
  const dirty = editing && !!loaded && formKey(f) !== formKey(loaded);
  const plansChanged = !!loaded && JSON.stringify(planLines(f.plans)) !== JSON.stringify(planLines(loaded.plans));

  // Same arithmetic as the server's estimate, shown while typing
  const needed = Math.ceil(Math.round(Number(f.expectedGuests || 0) * Number(f.servingsPerGuest || 0) * 100) / 100);
  const planned = f.plans.reduce((s, p) => s + Number(p.plannedServings || 0), 0);

  const submit = (e) => {
    e.preventDefault();
    const found = {};
    if (f.name.trim().length < 3) found.name = t('At least 3 characters');
    if (!fromLocalInput(f.date)) found.date = t('Enter the date and time');
    // A new event is planned ahead; an existing one may be corrected after its date
    else if (!editing && new Date(fromLocalInput(f.date)).getTime() <= Date.now()) found.date = t('Choose a date and time in the future');
    if (f.venue.trim().length < 3) found.venue = t('At least 3 characters');
    if (!isWhole(f.expectedGuests, 1, MAX_SERVINGS)) found.expectedGuests = t('A whole number of guests from 1 to {max}', { max: num(MAX_SERVINGS) });
    if (!(Number(f.servingsPerGuest) >= 0.1 && Number(f.servingsPerGuest) <= 10)) found.servingsPerGuest = t('Between 0.1 and 10');
    const chosen = f.plans.filter((p) => p.foodItemId);
    if (new Set(chosen.map((p) => p.foodItemId)).size !== chosen.length) found.plans = t('Each menu item can appear only once in a food plan');
    if (f.plans.some((p) => !p.foodItemId || !isWhole(p.plannedServings, 1, MAX_SERVINGS))) found.plans = t('Choose a dish and a whole number of servings (1 to {max}) on every line, or remove the line', { max: num(MAX_SERVINGS) });
    if (f.plans.length > MAX_DISHES) found.plans = t('A food plan has at most {n} dishes', { n: MAX_DISHES });
    if (!f.eventType) found.eventType = t('Choose the kind of event');
    setErrors(found);
    setError(null);
    if (Object.keys(found).length) return;
    // A new event with no dishes chosen starts from the suggested menu for its type
    const createBody = { ...eventBody(f), ...(f.useSuggestedMenu && f.plans.length === 0 ? { useSuggestedMenu: true } : {}) };
    run(() => (editing ? eventApi.update(id, eventBody(f, { withPlans: plansChanged })) : eventApi.create(createBody)), {
      success: editing ? t('Event updated.') : t('Event planned.'),
      onDone: (saved) => navigate(`/caterer/events/${saved.id}`),
      onError: (err) => { setError(err); setErrors(err.fieldErrors); return true; },
    });
  };

  if (editing && existing.data === undefined) return <Async query={existing}>{() => null}</Async>;

  return (
    <div className="max-w-3xl">
      <PageHeader back={[editing ? `/caterer/events/${id}` : '/caterer', t('Back')]} icon={editing ? CalendarDays : CalendarPlus} title={editing ? t('Edit event') : t('Plan an event')}
        description={t('Plan the food with the guest count, so you cook what the event really needs.')} />
      <VerificationNotice />
      <form onSubmit={submit} noValidate className="grid gap-5">
        <FormError error={error} />
        <Board title={t('The event')} description={t('Kind, time, place and guests')} icon={PartyPopper}>
          <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Kind of event')} error={errors.eventType}><Select {...bind('eventType')} placeholder={t('Choose one')} options={Object.entries(EVENT_TYPE_LABEL).map(([k, v]) => [k, t(v)])} /></Field>
          <Field label={t('Event name')} error={errors.name}><Input {...bind('name')} placeholder={t('e.g. Walima reception')} maxLength={120} /></Field>
          <Field label={t('Date and time')} hint={t('Pakistan time')} error={errors.date}><Input type="datetime-local" {...bind('date')} /></Field>
          <Field label={t('Venue')} error={errors.venue}><Input {...bind('venue')} maxLength={200} /></Field>
          <Field label={t('Expected guests')} error={errors.expectedGuests}><Input type="number" min={1} max={MAX_SERVINGS} step={1} inputMode="numeric" {...bind('expectedGuests')} /></Field>
          <Field label={t('Servings per guest')} error={errors.servingsPerGuest}><Input type="number" min={0.1} max={10} step="0.1" {...bind('servingsPerGuest')} /></Field>
          </div>
        </Board>
        <Board title={t('Food plan')} description={t('The dishes and how many servings of each')} icon={UtensilsCrossed} tone="clay"
          action={<Button variant="quiet" size="sm" onClick={() => setAdding(true)} disabled={!user.verified}><Plus size={15} aria-hidden />{t('New menu item')}</Button>}>
          <div className="grid gap-3">
            {f.plans.map((p, i) => (
              <div key={i} className="pop-in grid grid-cols-[minmax(0,1fr)_6.5rem_auto] items-center gap-2">
                <Select aria-label={t('Dish {n}', { n: i + 1 })} value={p.foodItemId} onChange={(e) => setPlan(i, { foodItemId: e.target.value })} placeholder={t('Choose a dish')} options={(items.data ?? []).map((m) => [String(m.id), m.name])} />
                <Input aria-label={t('Servings of dish {n}', { n: i + 1 })} type="number" min={1} max={MAX_SERVINGS} step={1} inputMode="numeric" placeholder={t('Servings')} value={p.plannedServings} onChange={(e) => setPlan(i, { plannedServings: e.target.value })} />
                <button type="button" className="btn btn-quiet !px-3" onClick={() => setF((v) => ({ ...v, plans: v.plans.filter((_, j) => j !== i) }))} aria-label={t('Remove dish {n}', { n: i + 1 })}><Trash2 size={16} aria-hidden /></button>
              </div>
            ))}
          </div>
          <Button variant="quiet" size="sm" className={f.plans.length ? 'mt-3' : undefined} disabled={f.plans.length >= MAX_DISHES} onClick={() => setF((v) => ({ ...v, plans: [...v.plans, { foodItemId: '', plannedServings: '' }] }))}><Plus size={15} aria-hidden />{t('Add a dish to the plan')}</Button>
          {f.plans.length >= MAX_DISHES && <p className="text-ink-soft mt-1 text-sm">{t('A food plan has at most {n} dishes', { n: MAX_DISHES })}.</p>}
          {errors.plans && <p className="mt-2 text-sm font-medium text-danger" role="alert">{errors.plans}</p>}
          {f.eventType && <SuggestedMenu eventType={f.eventType} guests={Number(f.expectedGuests) || 100} editing={editing} dirty={dirty} useIt={f.useSuggestedMenu && f.plans.length === 0} onUse={(v) => setF((x) => ({ ...x, useSuggestedMenu: v }))} eventId={id} onApplied={(saved) => navigate(`/caterer/events/${saved.id}`)} />}
          {needed > 0 && <Notice tone={planned > needed ? 'warn' : 'sand'} className="mt-4">{t('About {needed} servings needed; {planned} planned.', { needed, planned })}{planned > needed && ` ${t('About {n} may be left over.', { n: planned - needed })}`} {t('This is for information only.')}</Notice>}
        </Board>
        <FormFooter actions={<Button type="submit" size="lg" loading={!!pending} disabled={!user.verified}>{editing ? t('Save event') : t('Create event')}</Button>}>
          <p className="text-ink-soft text-[0.85rem]">{editing ? t('Changes are saved to this event.') : t('You can edit the event and its food plan later.')}</p>
        </FormFooter>
      </form>
      {adding && <NewMenuItem onClose={() => setAdding(false)} onDone={items.reload} />}
    </div>
  );
}

/** The traditional menu for the event type, sized for the guests (servings follow the guest count). */
function SuggestedMenu({ eventType, guests, editing, dirty, useIt, onUse, eventId, onApplied }) {
  const t = useT();
  const types = useApi(() => eventApi.types(guests), [guests]);
  const [run, pending] = useAction();
  const menu = types.data?.find((x) => x.type === eventType)?.suggestedMenu ?? [];
  if (!menu.length) return null;
  return (
    <div className="bg-green-soft/50 border-line mt-4 rounded-[var(--radius-lg)] border p-4">
      <p className="flex items-center gap-2 font-semibold"><UtensilsCrossed size={16} className="text-green shrink-0" aria-hidden />{t('Suggested menu for a {type} of {n} guests', { type: t(EVENT_TYPE_LABEL[eventType] ?? eventType), n: guests })}</p>
      <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">{menu.map((d) => <li key={d.name}>{d.name} <span className="text-ink-soft">({d.category}): {t('{n} servings', { n: d.plannedServings })}</span></li>)}</ul>
      {editing
        // Applying the menu saves on the server and reloads, which would drop unsaved edits
        ? (
          <>
            <Button size="sm" className="mt-3" loading={!!pending} disabled={dirty} onClick={() => run(() => eventApi.suggestedMenu(eventId, eventType), { success: t('Food plan replaced with the suggested menu.'), onDone: onApplied })}>{t('Use this menu (replaces the plan)')}</Button>
            {dirty && <p className="text-ink-soft mt-1 text-sm">{t('Save your changes first, then you can use this menu.')}</p>}
          </>
        )
        : <Checkbox className="mt-3" label={t('Start with this menu (you can edit it after creating the event)')} checked={useIt} onChange={(e) => onUse(e.target.checked)} />}
    </div>
  );
}

// ---------------------------------------------------------------- detail and leftovers

/** closeOnly: the 24-hour window for listing leftovers has passed; the event can only be closed. */
function Leftovers({ event, onDone, closeOnly = false }) {
  const t = useT();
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
    success: (r) => (r.listingsCreated ? t('{n} listing(s) created. Matching has started.', { n: r.listingsCreated }) : t('Confirmed: no leftovers.')),
    onDone,
    onError: (err) => { setProblem(err); return true; },
  });

  const timeProblem = (r) => {
    const safeAt = r.safeUntil ? new Date(fromLocalInput(r.safeUntil)).getTime() : null;
    const collectAt = r.collectionDeadline ? new Date(fromLocalInput(r.collectionDeadline)).getTime() : null;
    if (safeAt !== null && safeAt <= Date.now()) return t('"Safe until" must be in the future');
    if (collectAt !== null && collectAt <= Date.now()) return t('"Collect by" must be in the future');
    if (safeAt !== null && collectAt !== null && collectAt >= safeAt) return t('"Collect by" must be before "Safe until"');
    return null;
  };

  const submit = (e) => {
    e.preventDefault();
    let message = null;
    const badTimes = rows.findIndex((r) => timeProblem(r));
    if (rows.length === 0) message = t('Add at least one leftover dish, or choose "There were no leftovers"');
    else if (rows.length > MAX_LEFTOVER_LINES) message = t('List at most {n} leftover dishes', { n: MAX_LEFTOVER_LINES });
    else if (rows.some((r) => !r.categoryId || r.description.trim().length < 3)) message = t('Give every line a category and a description');
    else if (rows.some((r) => !isWhole(r.quantity, 1, MAX_SERVINGS))) message = t('Enter a whole number of servings (1 to {max}) on every line', { max: num(MAX_SERVINGS) });
    else if (badTimes >= 0) message = `${t('Leftover {n}', { n: badTimes + 1 })}: ${timeProblem(rows[badTimes])}`;
    else if (planned > 0 && total > planned) message = t('Leftovers ({total} servings) cannot be more than the {planned} servings planned', { total, planned });
    else if (!safe) message = t('You must confirm the food is safe to eat');
    setProblem(message && { message });
    if (!message) send(rows);
  };

  const noneDialog = (
    <ConfirmDialog open={confirmNone} onClose={() => setConfirmNone(false)} title={t('Confirm there were no leftovers?')} confirmLabel={t('Confirm no leftovers')} pending={!!pending} onConfirm={() => send([])}>
      {t('This closes the event. You will not be able to add leftovers later.')}
    </ConfirmDialog>
  );
  if (closeOnly) {
    return (
      <Board title={t('What was left?')} icon={ClipboardCheck} tone="clay">
        <FormError error={problem} />
        <p className="text-ink-soft mb-4 text-[0.9rem]">{t('More than {h} hours have passed since this event started, so its leftovers can no longer be listed for NGOs. You can still close the event.', { h: EVENT_LEFTOVER_HOURS })}</p>
        <Button variant="quiet" onClick={() => setConfirmNone(true)}>{t('There were no leftovers')}</Button>
        {noneDialog}
      </Board>
    );
  }

  return (
    <Board title={t('What was left?')} icon={ClipboardCheck} tone="clay">
      <p className="text-ink-soft mb-4 text-[0.9rem]">{t("Each line becomes a listing for NGOs. By default it counts as prepared at the event time, safe for its category's hours, with collection closing early enough for a rider to reach the nearest NGO in time.")}</p>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={problem} />
        {rows.map((r, i) => (
          <fieldset key={i} className="pop-in border-line bg-sand grid gap-3 rounded-[var(--radius-lg)] border p-4 sm:grid-cols-[1fr_1.4fr_6.5rem]">
            <legend className="sr-only">{t('Leftover {n}', { n: i + 1 })}</legend>
            <p className="flex items-center gap-2 text-[0.8rem] font-semibold sm:col-span-3" aria-hidden><span className="bg-clay-soft text-clay-ink grid size-6 place-items-center rounded-full text-[0.75rem] font-bold">{i + 1}</span>{t('Leftover {n}', { n: i + 1 })}</p>
            <Field label={t('Category')}><Select value={r.categoryId} onChange={(e) => setRow(i, { categoryId: e.target.value })} placeholder={t('Choose')} options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
            <Field label={t('Description')}><Input value={r.description} onChange={(e) => setRow(i, { description: e.target.value })} maxLength={500} /></Field>
            <Field label={t('Servings')}><Input type="number" min={1} max={MAX_SERVINGS} step={1} inputMode="numeric" value={r.quantity} onChange={(e) => setRow(i, { quantity: e.target.value })} /></Field>
            <details className="sm:col-span-3">
              <summary className="cursor-pointer text-sm font-semibold text-green">{t('Times and notes (optional)')}</summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Field label={t('Safe until')} optional><Input type="datetime-local" value={r.safeUntil ?? ''} onChange={(e) => setRow(i, { safeUntil: e.target.value })} /></Field>
                <Field label={t('Collect by')} optional><Input type="datetime-local" value={r.collectionDeadline ?? ''} onChange={(e) => setRow(i, { collectionDeadline: e.target.value })} /></Field>
                <Field label={t('Handling notes')} optional><Input value={r.handlingNotes ?? ''} onChange={(e) => setRow(i, { handlingNotes: e.target.value })} maxLength={500} /></Field>
                <Field label={t('Dietary information')} optional><Input value={r.dietaryInfo ?? ''} onChange={(e) => setRow(i, { dietaryInfo: e.target.value })} maxLength={200} /></Field>
              </div>
            </details>
            <button type="button" className="link cursor-pointer justify-self-start text-sm sm:col-span-3" onClick={() => setRows((list) => list.filter((_, j) => j !== i))}>{t('Remove this line')}</button>
          </fieldset>
        ))}
        <Button variant="quiet" className="justify-self-start" disabled={rows.length >= MAX_LEFTOVER_LINES} onClick={() => setRows((list) => [...list, { categoryId: '', description: '', quantity: '' }])}><Plus size={16} aria-hidden />{t('Add a leftover dish')}</Button>
        {rows.length > 0 && <Checkbox label={t('I confirm this food is safe to eat and has been stored properly')} checked={safe} onChange={(e) => setSafe(e.target.checked)} />}
        <div className="border-line flex flex-wrap gap-2 border-t pt-4">
          <Button type="submit" loading={!!pending}>{total ? t('Confirm and list {n} servings', { n: total }) : t('Confirm and list servings')}</Button>
          <Button variant="quiet" onClick={() => setConfirmNone(true)}>{t('There were no leftovers')}</Button>
        </div>
      </form>
      {noneDialog}
    </Board>
  );
}

export function EventDetail() {
  const { id } = useParams();
  const t = useT();
  useTitle(t('Event'));
  const { user } = useAuth();
  const now = useNow(60_000);
  const query = useApi(() => eventApi.get(id), [id]);
  const [run, pending] = useAction();
  return (
    <Async query={query} loadingLabel={t('Loading event')}>
      {(e) => (
        <>
          <PageHeader back={['/caterer/events', t('All events')]} icon={PartyPopper} title={e.name} description={`${dateTime(e.date)} · ${e.venue}`}
            actions={user.verified && e.status === 'PLANNED' && (
              <>
                <ButtonLink to={`/caterer/events/${e.id}/edit`} variant="quiet">{t('Edit')}</ButtonLink>
                {started(e, now) && <Button loading={!!pending} onClick={() => run(() => eventApi.complete(e.id), { success: t('Event marked as held.'), onDone: query.reload })}>{t('Mark as held')}</Button>}
              </>
            )} />
          <div className="-mt-3 mb-5 flex flex-wrap items-center gap-2">
            <Status value={e.status} />
            {typeLabel(e, t) && <Tag tone="info" icon={false}>{typeLabel(e, t)}</Tag>}
            <Tag tone="neutral" icon={Clock3}>{countdown(e.date, now, t)}</Tag>
          </div>
          <VerificationNotice />
          <Figures className="mb-6" items={[
            { label: t('Expected guests'), value: num(e.expectedGuests), note: t('{n} serving(s) each', { n: e.servingsPerGuest }), icon: UsersRound },
            { label: t('Servings needed'), value: num(e.estimate.neededServings), note: t('estimate'), icon: UtensilsCrossed },
            { label: t('Servings planned'), value: num(e.estimate.plannedServings), icon: ClipboardCheck },
            { label: t('Planned above need'), value: num(e.estimate.overPlanned), tone: e.estimate.overPlanned ? 'warn' : undefined, icon: Soup },
          ]} />
          <Columns aside={(
            <Board title={t('Food plan')} description={t('{n} servings planned', { n: num(e.estimate.plannedServings) })} icon={UtensilsCrossed} tone="clay" pad={false}>
              {e.foodPlans.length ? (
                <ul className="divide-line divide-y">
                  {e.foodPlans.map((p) => <li key={p.foodItem.id} className="flex justify-between gap-3 px-4 py-3 text-sm sm:px-5"><span className="font-semibold">{p.foodItem.name}</span><span className="text-ink-soft whitespace-nowrap">{t('{n} servings', { n: p.plannedServings })}</span></li>)}
                </ul>
              ) : <BoardEmpty title={t('No dishes planned')} />}
            </Board>
          )}>
            {e.estimate.warning && <Notice tone="warn">{e.estimate.warning}</Notice>}
            <div id="leftovers" className="grid gap-5">
              {e.status !== 'CONFIRMED' && started(e, now) && user.verified && <Leftovers event={e} onDone={query.reload} closeOnly={!leftoverWindowOpen(e, now)} />}
              {e.status !== 'CONFIRMED' && !started(e, now) && <Notice tone="sand">{t('You can confirm leftovers once the event has started.')}</Notice>}
            </div>
            {e.status === 'CONFIRMED' && (
              <section>
                <SectionTitle icon={HandHeart} title={t('Leftovers donated')} />
                <DataTable rows={e.listings} empty={<EmptyState compact title={t('No leftovers were reported for this event')} />} columns={[
                  { header: t('Food'), cell: (l) => <Link className="link" to={`/caterer/listings/${l.id}`}>{l.description}</Link> },
                  { header: t('Category'), cell: (l) => l.category.name },
                  { header: t('Servings'), align: 'right', cell: (l) => l.confirmedQuantity },
                  { header: t('Safe until'), cell: (l) => dateTime(l.safeUntil) },
                  { header: t('Status'), cell: (l) => <Status value={l.status} /> },
                ]} />
              </section>
            )}
          </Columns>
        </>
      )}
    </Async>
  );
}
