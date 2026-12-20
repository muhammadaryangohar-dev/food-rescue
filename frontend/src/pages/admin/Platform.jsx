// Admin platform tools: users, categories and areas, matching, reliability, settings, demo tools.
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Bike, CircleCheckBig, Clock3, FlaskConical, Gauge, Hand, HeartHandshake, Info, KeyRound, LoaderCircle, MapPinned, Pencil, Play, Plus, Scale, Search, ShieldCheck, Shuffle, SlidersHorizontal, Soup, Tags, Timer, Trash2, TriangleAlert, Users as UsersIcon, Zap } from 'lucide-react';
import { adminApi, categoryApi, listingApi, requestApi } from '../../api/index.js';
import { API_URL } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { DONOR_TYPE_LABEL, ROLE_LABEL, SCORE_PARTS } from '../../lib/constants.js';
import { date, dateTime, num } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, Field, FormError, Input, Modal, Notice, PageHeader, Panel, SearchInput, Section, Select, Status, Tabs, Tag, cx } from '../../components/ui/index.jsx';
import { useCategories } from '../../components/domain/Common.jsx';
import { Avatar, Board } from '../../components/ui/dashboard.jsx';
import { useAreas } from '../../components/domain/LocationFields.jsx';
import { isWhole } from '../../lib/validate.js';
import { Stars } from '../../components/domain/RatingPanel.jsx';

/** One tool on a page: the same card, icon and heading everywhere on the admin pages. */
function ToolPanel({ icon: Icon, title, description, children, className, tone = 'green' }) {
  return (
    <section className={cx('panel fade-in flex min-w-0 flex-col overflow-hidden', className)}>
      <header className="border-line flex items-start gap-3.5 border-b px-5 py-4">
        {Icon && <span className="icon-chip" data-tone={tone}><Icon size={18} strokeWidth={2} aria-hidden /></span>}
        <div className="min-w-0">
          <h2 className="text-[1.05rem]">{title}</h2>
          {description && <p className="text-ink-soft mt-0.5 max-w-[70ch] text-[0.88rem]">{description}</p>}
        </div>
      </header>
      <div className="min-w-0 flex-1 p-5">{children}</div>
    </section>
  );
}

/** A section heading with an icon badge in front. */
const SectionTitle = ({ icon: Icon, tone = 'green', children }) => (
  <span className="inline-flex items-center gap-2.5"><span className="icon-chip sm" data-tone={tone}><Icon size={15} aria-hidden /></span>{children}</span>
);

// ---------------------------------------------------------------- users

function OrganisationRating({ organisation, onClose }) {
  const t = useT();
  const query = useApi(() => adminApi.organisationRating(organisation.id), [organisation.id]);
  return (
    <Modal open onClose={onClose} title={t('How riders rate {name}', { name: organisation.name })}>
      <Async query={query}>
        {(r) => {
          const side = organisation.type === 'NGO' ? r.asNgo : r.asDonor;
          return (
            <>
              <p>{side.average === null ? t('{n} rating(s). An average appears after {from}.', { n: side.count, from: r.shownFrom }) : <><Stars value={side.average} /> {t('{avg} from {n} ratings', { avg: side.average, n: side.count })}</>}</p>
              {r.recentComments.length === 0 ? <p className="text-ink-soft mt-3 text-sm">{t('No written comments yet.')}</p> : (
                <ul className="divide-line stagger mt-3 divide-y">{r.recentComments.map((c, i) => <li key={i} className="py-2"><Stars value={c.stars} /><p>{c.comment}</p></li>)}</ul>
              )}
            </>
          );
        }}
      </Async>
    </Modal>
  );
}

export function Users() {
  const t = useT();
  useTitle(t('Users'));
  const { user: me } = useAuth();
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const [search, setSearch] = useState('');
  const query = useApi(() => adminApi.users({ role, active }), [role, active]);
  const [target, setTarget] = useState(null);
  const [rating, setRating] = useState(null);
  const [run, pending] = useAction();
  const needle = search.trim().toLowerCase();
  const filtered = !!(needle || role || active);

  return (
    <>
      <PageHeader icon={UsersIcon} title={t('Users')} description={t('Every account and the organisation it belongs to. A deactivated user is blocked on their next request.')} />
      <div className="toolbar panel p-3">
        <SearchInput value={search} onChange={setSearch} label={t('Search')} placeholder={t('Search name, email or organisation')} />
        <Select className="sm:!w-44" aria-label={t('Role')} value={role} onChange={(e) => setRole(e.target.value)} placeholder={t('All roles')} options={Object.entries(ROLE_LABEL).map(([k, v]) => [k, t(v)])} />
        <Select className="sm:!w-44" aria-label={t('Account state')} value={active} onChange={(e) => setActive(e.target.value)} placeholder={t('All accounts')} options={[['true', t('Active')], ['false', t('Deactivated')]]} />
      </div>
      <Async query={query} loadingLabel={t('Loading users')}>
        {(users) => (
          <div key={`${role}${active}`} className="fade-in">
            <DataTable key={`${role}${active}${needle}`} pageSize={15}
              empty={<EmptyState icon={UsersIcon} title={filtered ? t('No users match') : t('No users yet')} tips={filtered ? [t('Check the spelling, or search part of the name'), t('Set the role and account filters back to "All"')] : undefined} />}
              rows={users.filter((u) => `${u.name} ${u.email} ${u.organisation?.name ?? ''}`.toLowerCase().includes(needle))}
              columns={[
                { header: t('User'), cell: (u) => (<div className="flex items-center gap-3"><span className="max-md:hidden"><Avatar name={u.name} size="sm" /></span><div className="min-w-0"><span className="font-semibold">{u.name}</span><p className="text-sm break-all text-ink-soft">{u.email}</p></div></div>) },
                { header: t('Role'), cell: (u) => t(u.role === 'DONOR' ? DONOR_TYPE_LABEL[u.donorType] ?? ROLE_LABEL.DONOR : ROLE_LABEL[u.role]) },
                { header: t('Organisation'), cell: (u) => (u.organisation ? (<><button type="button" className="link cursor-pointer text-left" onClick={() => setRating(u.organisation)}>{u.organisation.name}</button><div><Status value={u.organisation.verificationStatus} /></div></>) : u.volunteerProfile ? <Status value={u.volunteerProfile.approvalStatus} label={u.volunteerProfile.approvalStatus === 'REJECTED' ? t('Blocked') : undefined} /> : '-') },
                { header: t('Joined'), cell: (u) => date(u.createdAt) },
                { header: t('Account'), cell: (u) => <Tag tone={u.active ? 'good' : 'bad'}>{u.active ? t('Active') : t('Deactivated')}</Tag> },
                { header: '', cell: (u) => u.id !== me.id && <Button variant={u.active ? 'danger' : 'quiet'} size="sm" onClick={() => setTarget(u)}>{u.active ? t('Deactivate') : t('Reactivate')}</Button> },
              ]} />
          </div>
        )}
      </Async>
      <ConfirmDialog open={!!target} onClose={() => setTarget(null)} title={target ? t(target.active ? 'Deactivate {name}?' : 'Reactivate {name}?', { name: target.name }) : ''} confirmLabel={target?.active ? t('Deactivate') : t('Reactivate')} danger={target?.active} pending={!!pending}
        onConfirm={() => run(() => adminApi.setUserActive(target.id, !target.active), { success: t('Account updated.'), onDone: query.reload })}>
        {target?.active ? t('They will not be able to use FoodRescue until reactivated.') : t('They will be able to log in again.')}
      </ConfirmDialog>
      {rating && <OrganisationRating organisation={rating} onClose={() => setRating(null)} />}
    </>
  );
}

// ---------------------------------------------------------------- categories and areas

function CategoryDialog({ category, onClose, onDone }) {
  const t = useT();
  const [name, setName] = useState(category?.name ?? '');
  const [hours, setHours] = useState(String(category?.defaultSafeHours ?? ''));
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const submit = (e) => {
    e.preventDefault();
    const h = Number(hours);
    if (name.trim().length < 2 || !Number.isInteger(h) || h < 1 || h > 168) return setError({ message: t('Give a name and safe hours from 1 to 168') });
    const body = { name: name.trim(), defaultSafeHours: h };
    return run(() => (category ? categoryApi.update(category.id, body) : categoryApi.create(body)), { success: t('Category saved.'), onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={category ? t('Edit category') : t('Add a category')}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        <Field label={t('Name')}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
        <Field label={t('Default safe hours')} hint={t('The longest a listing in this category may be marked safe after preparation.')}><Input type="number" min={1} max={168} value={hours} onChange={(e) => setHours(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>{t('Go back')}</Button><Button type="submit" loading={!!pending}>{t('Save')}</Button></div>
      </form>
    </Modal>
  );
}

export function Categories() {
  const t = useT();
  useTitle(t('Categories and areas'));
  const categories = useCategories();
  const areas = useAreas();
  const [editing, setEditing] = useState(undefined);
  return (
    <>
      <PageHeader icon={Tags} title={t('Categories and areas')} description={t('The food categories donors list under, with how long each stays safe, and the built-in list of areas.')} actions={<Button onClick={() => setEditing(null)}><Plus size={16} aria-hidden />{t('Add category')}</Button>} />
      <Section title={<SectionTitle icon={Tags} tone="clay">{t('Food categories')}</SectionTitle>} description={t('Categories can be added and edited. The API does not offer deletion.')}>
        <Async query={categories} loadingLabel={t('Loading categories')}>
          {(rows) => (
            <div className="fade-in">
              <DataTable rows={rows} pageSize={20} empty={<EmptyState icon={Tags} title={t('No categories yet')} action={<Button size="sm" onClick={() => setEditing(null)}><Plus size={15} aria-hidden />{t('Add category')}</Button>}>{t('Donors pick a category for every listing, so add at least one.')}</EmptyState>} columns={[
                { header: t('Category'), cell: (c) => <span className="inline-flex items-center gap-2.5 font-semibold"><span className="icon-chip sm !size-7 max-md:hidden" data-tone="clay"><Soup size={14} aria-hidden /></span>{c.name}</span> },
                { header: t('Safe hours'), align: 'right', cell: (c) => <Tag tone="info" icon={Clock3}>{c.defaultSafeHours}</Tag> },
                { header: '', align: 'right', cell: (c) => <Button variant="quiet" size="sm" onClick={() => setEditing(c)}><Pencil size={14} aria-hidden />{t('Edit')}</Button> },
              ]} />
            </div>
          )}
        </Async>
      </Section>
      <Section title={<SectionTitle icon={MapPinned} tone="blue">{t('Areas')}</SectionTitle>} description={t('This list is built into the back-end and is read-only here. It is used when someone picks an area instead of a map point.')}>
        <Async query={areas} loadingLabel={t('Loading areas')}>
          {(rows) => (rows.length === 0 ? <EmptyState compact icon={MapPinned} title={t('No areas found')} /> : (
            <Panel className="fade-in">
              <ul className="flex flex-wrap gap-2">{rows.map((a) => <li key={a.name} className="border-line bg-sand/50 inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[0.86rem]"><MapPinned size={13} className="text-green shrink-0" aria-hidden />{a.name}</li>)}</ul>
            </Panel>
          ))}
        </Async>
      </Section>
      {editing !== undefined && <CategoryDialog category={editing} onClose={() => setEditing(undefined)} onDone={categories.reload} />}
    </>
  );
}

// ---------------------------------------------------------------- matching

function RunMatching() {
  const t = useT();
  const [result, setResult] = useState(null);
  const [run, pending] = useAction();
  const r = result?.result;
  return (
    <ToolPanel icon={Play} title={t('Run matching now')} description={t('Matching also runs by itself when food or a request is added, or an offer is released.')}>
      <Button loading={!!pending} onClick={() => run(() => adminApi.runMatching(), { success: t('Matching run finished.'), onDone: setResult })}><Play size={15} aria-hidden />{t('Run matching')}</Button>
      {result && !result.ran && <Notice tone="warn" className="pop-in mt-4">{result.message}</Notice>}
      {r && (
        <div className="pop-in mt-4" role="status">
          {r.message && <Notice tone="sand" className="mb-3">{r.message}</Notice>}
          <dl className="stagger grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[[t('Pairs considered'), r.considered], [t('Eligible'), r.eligible], [t('Offers made'), r.offers], [t('Servings offered'), r.servings]].map(([label, value]) => (
              <div key={label} className="border-line bg-sand/50 flex min-w-0 flex-col-reverse rounded-xl border px-4 py-3">
                <dt className="text-ink-soft mt-1 text-[0.78rem] font-semibold">{label}</dt>
                <dd className="font-display text-[1.5rem] leading-none font-bold tabular-nums">{value ?? '-'}</dd>
              </div>
            ))}
          </dl>
          {r.more && <p className="mt-2 text-sm">{t('The run reached its offer limit; another run is queued.')}</p>}
        </div>
      )}
    </ToolPanel>
  );
}

const blankSet = (n) => ({ name: `Option ${n}`, weights: { freshness: '20', feasibility: '20', quantityFit: '20', proximity: '20', fairness: '20' } });

function CompareWeights() {
  const t = useT();
  const [sets, setSets] = useState([blankSet(1)]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const total = (s) => SCORE_PARTS.reduce((sum, [k]) => sum + Number(s.weights[k] || 0), 0);
  const patch = (i, next) => setSets((list) => list.map((s, j) => (j === i ? { ...s, ...next } : s)));
  const submit = (e) => {
    e.preventDefault();
    if (sets.some((s) => SCORE_PARTS.some(([k]) => !isWhole(s.weights[k], 0, 100)))) return setError({ message: t('Every weight must be a whole number from 0 to 100') });
    const bad = sets.find((s) => !s.name.trim() || Math.abs(total(s) - 100) > 0.001);
    if (bad) return setError({ message: t('Every set needs a name and weights that add up to 100') });
    setError(null);
    return run(() => adminApi.compareWeights(sets.map((s) => ({ name: s.name.trim(), weights: Object.fromEntries(SCORE_PARTS.map(([k]) => [k, Number(s.weights[k] || 0)])) }))), { onDone: setResult, onError: (err) => { setError(err); return true; } });
  };
  const METRICS = [['Offers', 'allocations'], ['Servings', 'totalServings'], ['NGOs served', 'ngosServed'], ['Spread between NGOs (lower is fairer)', 'fairnessSpread'], ['Avg hours to safe-until (lower is rescue-first)', 'avgHoursToSafeUntil'], ['Average score', 'avgScore']];
  return (
    <ToolPanel icon={Scale} tone="violet" title={t('Compare weight settings')} description={t('Runs the real engine on current data, once per set, and always rolls back. Nothing is saved.')}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        {sets.map((s, i) => (
          <fieldset key={i} className="border-line bg-sand pop-in rounded-md border p-4">
            <legend className="sr-only">{t('Weight set {n}', { n: i + 1 })}</legend>
            <div className="mb-3 flex items-end gap-2">
              <Field label={t('Name')} className="max-w-xs flex-1"><Input value={s.name} onChange={(e) => patch(i, { name: e.target.value })} maxLength={60} /></Field>
              {sets.length > 1 && <button type="button" className="btn btn-quiet !px-3" onClick={() => setSets((l) => l.filter((_, j) => j !== i))} aria-label={t('Remove {name}', { name: s.name })}><Trash2 size={16} aria-hidden /></button>}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {SCORE_PARTS.map(([k, label]) => <Field key={k} label={t(label)} error={isWhole(s.weights[k], 0, 100) ? null : t('Whole number, 0 to 100')}><Input type="number" min={0} max={100} step={1} inputMode="numeric" value={s.weights[k]} onChange={(e) => patch(i, { weights: { ...s.weights, [k]: e.target.value } })} /></Field>)}
            </div>
            <p className={`mt-2 text-sm font-semibold ${Math.abs(total(s) - 100) < 0.001 ? 'text-green' : 'text-danger'}`}>{t('Total {n} / 100', { n: total(s) })}</p>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="quiet" disabled={sets.length >= 4} onClick={() => setSets((l) => [...l, blankSet(l.length + 1)])}><Plus size={15} aria-hidden />{t('Add another set')}</Button>
          <Button type="submit" loading={!!pending}>{pending ? t('Comparing, this can take a while') : t('Compare')}</Button>
        </div>
      </form>
      {result && (
        <div className="border-line pop-in mt-6 overflow-x-auto rounded-md border" role="status">
          <table className="data min-w-[34rem]">
            <caption className="sr-only">{t('Comparison of weight sets')}</caption>
            <thead><tr><th scope="col">{t('Measure')}</th>{result.results.map((r) => <th key={r.name} scope="col" className="text-right">{r.name}</th>)}</tr></thead>
            <tbody>
              {METRICS.map(([label, key]) => <tr key={key}><th scope="row">{t(label)}</th>{result.results.map((r) => <td key={r.name} className="text-right">{r[key] ?? '-'}</td>)}</tr>)}
              <tr><th scope="row">{t('Weights (freshness / feasibility / fit / proximity / fairness)')}</th>{result.results.map((r) => <td key={r.name} className="text-right">{SCORE_PARTS.map(([k]) => r.weights[k]).join(' / ')}</td>)}</tr>
              <tr><th scope="row">{t('Servings per NGO')}</th>{result.results.map((r) => <td key={r.name} className="text-right text-sm">{r.perNgo.length ? r.perNgo.map((n) => <div key={n.ngo}>{n.ngo}: {n.servings}</div>) : t('No offers')}</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
    </ToolPanel>
  );
}

function ManualAllocation() {
  const t = useT();
  const listings = useApi(() => listingApi.list({ status: 'OPEN' }), []);
  const requests = useApi(() => requestApi.list({ status: 'OPEN' }), []);
  const [listingId, setListingId] = useState('');
  const [requestId, setRequestId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const [quantityError, setQuantityError] = useState(null);
  const listing = listings.data?.find((l) => String(l.id) === listingId);
  const matching = (requests.data ?? []).filter((r) => r.quantities.remainingNeed > 0 && (!listing || r.categoryId === listing.categoryId));
  const request = matching.find((r) => String(r.id) === requestId);
  // The most that can be offered: what is still free and what is still needed, when known
  const most = Math.min(listing?.quantities.remaining ?? Infinity, request?.quantities.remainingNeed ?? Infinity);
  const freeFood = (listings.data ?? []).filter((l) => l.quantities.remaining > 0);
  const submit = (e) => {
    e.preventDefault();
    if (!listingId || !requestId) return setError({ message: t('Choose food and a request') });
    const tooMany = Number.isFinite(most) && Number(quantity) > most;
    const problem = String(quantity).trim() === '' ? t('Enter the number of servings')
      : !isWhole(quantity, 1) ? t('Enter a whole number of servings, at least 1')
        : tooMany ? t('At most {n} servings (what is free and still needed)', { n: most }) : null;
    setQuantityError(problem);
    if (problem) return setError(null);
    setError(null);
    return run(() => adminApi.manualAllocation({ listingId: Number(listingId), requestId: Number(requestId), quantity: Number(quantity), ...(explanation.trim() ? { explanation: explanation.trim() } : {}) }), {
      success: t('Offer created.'),
      onDone: async () => { setQuantity(''); setRequestId(''); await Promise.all([listings.reload(), requests.reload()]); },
      onError: (err) => { setError(err); return true; },
    });
  };
  return (
    <ToolPanel icon={Hand} tone="clay" title={t('Manual offer')} description={t('Every matching rule is still checked, under the same lock.')}>
      {listings.data && requests.data && (freeFood.length === 0 || requests.data.length === 0) && (
        <Notice tone="sand" className="mb-4">{freeFood.length === 0 ? t('There is no open food with free servings right now, so there is nothing to offer.') : t('There are no open NGO requests right now.')}</Notice>
      )}
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError error={error} /></div>
        <Field label={t('Food')} className="sm:col-span-2"><Select value={listingId} onChange={(e) => { setListingId(e.target.value); setRequestId(''); }} placeholder={t('Choose an open listing')} options={freeFood.map((l) => [String(l.id), `#${l.id} ${t('{n} free', { n: l.quantities.remaining })} · ${l.category.name} · ${l.donorName}`])} /></Field>
        <Field label={t('Request')} className="sm:col-span-2" hint={listing ? t('Only requests of the same category are listed.') : undefined}><Select value={requestId} onChange={(e) => setRequestId(e.target.value)} placeholder={t('Choose an open request')} options={matching.map((r) => [String(r.id), `#${r.id} ${t('{ngo} needs {n}', { ngo: r.ngo.name, n: r.quantities.remainingNeed })} · ${r.category.name}`])} /></Field>
        <Field label={t('Servings')} error={quantityError} hint={Number.isFinite(most) ? t('At most {n}.', { n: most }) : undefined}><Input type="number" min={1} max={Number.isFinite(most) ? most : 100000} step={1} inputMode="numeric" value={quantity} onChange={(e) => { setQuantity(e.target.value); setQuantityError(null); }} /></Field>
        <Field label={t('Explanation')} optional><Input value={explanation} onChange={(e) => setExplanation(e.target.value)} maxLength={300} /></Field>
        <Button type="submit" loading={!!pending} className="justify-self-start">{t('Create offer')}</Button>
      </form>
    </ToolPanel>
  );
}

export function Matching() {
  const t = useT();
  useTitle(t('Matching'));
  const [tool, setTool] = useState('run');
  return (
    <>
      <PageHeader icon={Shuffle} title={t('Matching')} description={t('Run the engine, try other weights safely, or make an offer by hand. Permanent weights are changed in Settings.')} />
      {/* the three tools as picker cards (same choices as the old tabs) */}
      <div role="group" aria-label={t('Matching tool')} className="stagger mb-5 grid gap-3 sm:grid-cols-3">
        {[
          ['run', Play, 'green', t('Run matching'), t('Make offers now')],
          ['compare', Scale, 'violet', t('Compare weights'), t('Try settings safely')],
          ['manual', Hand, 'clay', t('Manual offer'), t('Pair food by hand')],
        ].map(([value, Icon, tone, label, hint]) => (
          <button key={value} type="button" aria-pressed={tool === value} onClick={() => setTool(value)}
            className={cx('tile w-full cursor-pointer text-left', tool === value && '!border-green ring-green-soft ring-4')}>
            <span className="icon-chip sm" data-tone={tone}><Icon size={16} aria-hidden /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[0.92rem] font-semibold">{label}</span>
              <span className="text-ink-soft block truncate text-[0.79rem]">{hint}</span>
            </span>
            {tool === value && <CircleCheckBig size={17} className="text-green shrink-0" aria-hidden />}
          </button>
        ))}
      </div>
      <div key={tool}>
        {tool === 'run' && <RunMatching />}
        {tool === 'compare' && <CompareWeights />}
        {tool === 'manual' && <ManualAllocation />}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- reliability

export function ReliabilityPage() {
  const t = useT();
  useTitle(t('Reliability'));
  const [role, setRole] = useState('NGO');
  // The rows carry the role they were loaded for. Right after a tab switch the page
  // draws once more with the previous tab's rows, so the columns must follow the rows,
  // not the tab (NGO rows have no `tasks`, which crashed the Food Riders tab).
  const query = useApi(async () => ({ role, rows: await adminApi.reliability(role) }), [role]);
  return (
    <>
      <PageHeader icon={Gauge} title={t('Reliability')} description={t('Worked out from history. Lowest scores first, so you can see who may need help; new accounts are last.')} />
      <div className="mb-5"><Tabs label={t('Who to show')} value={role} onChange={setRole} options={[
        ['NGO', <span key="n" className="inline-flex items-center gap-1.5"><HeartHandshake size={15} aria-hidden />{t('NGOs')}</span>],
        ['VOLUNTEER', <span key="v" className="inline-flex items-center gap-1.5"><Bike size={15} aria-hidden />{t('Food Riders')}</span>],
      ]} /></div>
      <Async query={query} loadingLabel={t('Loading scores')}>
        {({ role: shown, rows }) => (
          <div key={shown} className="fade-in">
            <DataTable key={shown} rows={rows} pageSize={20} rowKey={(r) => r.organisationId ?? r.volunteerId}
              empty={<EmptyState icon={Gauge} title={shown === 'NGO' ? t('No NGO scores yet') : t('No rider scores yet')}>{t('Scores appear once there is some history of offers and deliveries.')}</EmptyState>}
              columns={[
                { header: shown === 'NGO' ? t('NGO') : t('Rider'), cell: (r) => <span className="inline-flex items-center gap-2.5 font-semibold"><span className="max-md:hidden"><Avatar name={r.name} size="sm" /></span>{r.name}</span> },
                { header: t('Level'), cell: (r) => <Status value={r.level} /> },
                { header: t('Score'), align: 'right', cell: (r) => <span className="font-display text-[1.05rem] font-bold tabular-nums">{r.score ?? '-'}</span> },
                ...(shown === 'NGO'
                  ? [{ header: t('Accepted'), align: 'right', cell: (r) => r.offers.accepted }, { header: t('Rejected'), align: 'right', cell: (r) => r.offers.rejected }, { header: t('Ignored'), align: 'right', cell: (r) => r.offers.unanswered }, { header: t('Servings'), align: 'right', cell: (r) => num(r.servingsReceived) }]
                  : [{ header: t('Claimed'), align: 'right', cell: (r) => r.tasks.claimed }, { header: t('Delivered'), align: 'right', cell: (r) => r.tasks.delivered }, { header: t('Late'), align: 'right', cell: (r) => r.tasks.lateDeliveries }, { header: t('No-shows'), align: 'right', cell: (r) => r.tasks.noShows }]),
                { header: t('Why'), cell: (r) => <span className="text-sm text-ink-soft">{r.explanation}</span> },
              ]} />
          </div>
        )}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- settings

// Keys counted in whole units (minutes, hours, days, servings, tries, people): decimals make no sense
const WHOLE_KEY = /_(MINUTES|SECONDS|HOURS|DAYS|LIMIT|ATTEMPTS|SERVINGS|ORGANISATIONS|TASKS|RATINGS|WARNING|BLOCK)$/;

/** What is wrong with a numeric setting value, or null (English; shown through t). The server checks again. */
function configProblem(key, value) {
  const v = value.trim();
  if (v === '' || Number.isNaN(Number(v))) return 'Enter a number';
  const n = Number(v);
  if (key.startsWith('WEIGHT_')) return isWhole(v, 0, 100) ? null : 'A whole number from 0 to 100';
  if (key === 'AVERAGE_SPEED_KMH') return n > 0 && n <= 200 ? null : 'More than 0 and at most 200 km/h';
  if (WHOLE_KEY.test(key)) return isWhole(v, 0, 1000000) ? null : 'A whole number, 0 or more';
  return n >= 0 ? null : 'Cannot be negative';
}

function ConfigRow({ row, onDone }) {
  const t = useT();
  const [value, setValue] = useState(String(row.value));
  const [run, pending] = useAction();
  const dirty = value !== String(row.value);
  const problem = row.default !== null && dirty ? configProblem(row.key, value) : null;
  const invalid = !!problem;
  return (
    <li className={cx('relative grid gap-3 p-4 transition-colors sm:grid-cols-[minmax(0,1fr)_15rem] sm:items-center sm:px-5', dirty && 'bg-sand')}>
      {dirty && <span className="bg-clay absolute inset-y-2 left-0 w-[3px] rounded-r" aria-hidden />}
      <div className="min-w-0">
        <p className="text-[0.92rem] font-semibold">{row.description}</p>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-soft">
          <code className="border-line bg-sand/60 rounded-md border px-1.5 py-0.5 font-mono text-[0.72rem] break-all">{row.key}</code>
          <span>{t('Default {value}', { value: row.default ?? '-' })}{row.updatedBy && ` · ${t('changed by {name}, {when}', { name: row.updatedBy, when: dateTime(row.updatedAt) })}`}</span>
        </p>
      </div>
      <div>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (dirty && !invalid) run(() => adminApi.setConfig(row.key, value.trim()), { success: t('{key} saved.', { key: row.key }), onDone }); }}>
          <Input aria-label={row.key} aria-invalid={invalid || undefined} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} maxLength={20} />
          <Button type="submit" size="sm" disabled={!dirty || invalid} loading={!!pending}>{t('Save')}</Button>
        </form>
        {problem && <p className="text-danger mt-1 text-[0.83rem] font-medium" role="alert">{t(problem)}</p>}
      </div>
    </li>
  );
}

const SETTING_GROUPS = [
  ['Matching weights', Shuffle, 'violet', (k) => k.startsWith('WEIGHT_')],
  ['Food Riders', Bike, 'blue', (k) => k.startsWith('RIDER_') || k.startsWith('VOLUNTEER_')],
  ['Offers, pickups and safety', Clock3, 'clay', () => true],
];

function groupSettings(rows) {
  const left = [...rows];
  return SETTING_GROUPS.map(([title, icon, tone, test]) => {
    const mine = left.filter((r) => test(r.key));
    for (const r of mine) left.splice(left.indexOf(r), 1);
    return { title, icon, tone, rows: mine };
  }).filter((g) => g.rows.length);
}

export function SettingsPage() {
  const t = useT();
  useTitle(t('Settings'));
  const query = useApi(() => adminApi.config(), []);
  const [search, setSearch] = useState('');
  return (
    <>
      <PageHeader icon={SlidersHorizontal} title={t('Settings')} description={t('Rules, time windows and matching weights. Changes apply to everyone, usually within 30 seconds.')} />
      <div className="toolbar panel p-3"><SearchInput value={search} onChange={setSearch} label={t('Search')} placeholder={t('Search settings')} /></div>
      <Async query={query} loadingLabel={t('Loading settings')}>
        {(rows) => {
          const weights = rows.filter((r) => r.key.startsWith('WEIGHT_')).reduce((s, r) => s + Number(r.value), 0);
          const shown = rows.filter((r) => `${r.key} ${r.description}`.toLowerCase().includes(search.toLowerCase()));
          return (
            <>
              {Math.abs(weights - 100) > 0.001 && <Notice tone="warn" className="mb-4">{t('The matching weights add up to {n}, not 100. The engine rescales them.', { n: weights })}</Notice>}
              {shown.length === 0 ? <EmptyState compact icon={Search} title={t('No setting matches')} tips={[t('Search a word from the description, such as "pickup" or "weight"'), t('Or search part of the setting key')]} /> : (
                <div className="stagger grid gap-5">
                  {groupSettings(shown).map((g) => (
                    <Board key={g.title} icon={g.icon} tone={g.tone} title={t(g.title)} description={t('{n} settings', { n: g.rows.length })} pad={false}>
                      <ul className="divide-line divide-y">{g.rows.map((r) => <ConfigRow key={`${r.key}-${r.value}`} row={r} onDone={query.reload} />)}</ul>
                    </Board>
                  ))}
                </div>
              )}
            </>
          );
        }}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- demo tools

function DemoResult({ title, r }) {
  const t = useT();
  return (
    <div className={cx('pop-in min-w-0 rounded-xl border-2 p-4', r.overAllocated ? 'border-danger bg-danger-soft' : 'border-green bg-green-soft')}>
      <h3 className="flex items-center gap-2 text-lg">{r.overAllocated ? <TriangleAlert size={18} className="text-danger" aria-hidden /> : <ShieldCheck size={18} className="text-green" aria-hidden />}{title}</h3>
      <p className="font-display mt-1 text-3xl font-semibold">{r.servingsAllocated} <span className="text-base">{t('of {n} servings allocated', { n: r.servingsConfirmed })}</span></p>
      <p className="mt-1 font-semibold">{r.overAllocated ? t('Over-allocated: food was promised twice') : t('No over-allocation')}</p>
      <p className="text-sm">{t('{ok} succeeded, {no} refused, of {n} · {ms} ms', { ok: r.succeeded, no: r.refused, n: r.attempts, ms: r.durationMs })}</p>
      {r.refusalReasons.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm">{r.refusalReasons.map((x) => <li key={x}>{x}</li>)}</ul>}
    </div>
  );
}

/**
 * Before a live demo: fetch road distances (and optionally look up addresses) so screens
 * do not wait for OpenStreetMap; and compare the code key across laptops (item 1).
 */
function MapsAndKeys() {
  const t = useT();
  // Poll only while a warm-up is running (the first answer says whether one is)
  const [watching, setWatching] = useState(true);
  const status = useApi(() => adminApi.mapsStatus(), [], { poll: watching ? 5_000 : 0 });
  useEffect(() => { if (status.data) setWatching(!!status.data.running); }, [status.data]);
  const health = useApi(async () => (await fetch(`${API_URL}/health`)).json(), []);
  const [geocode, setGeocode] = useState(false);
  const [run, pending] = useAction();
  const s = status.data;
  return (
    <ToolPanel icon={MapPinned} tone="blue" title={t('Before a live demo')} description={t('Two checks that make the demo smooth on every laptop.')}>
      <div className="grid items-stretch gap-4 md:grid-cols-2">
        <div className="border-line bg-sand/40 flex min-w-0 flex-col rounded-xl border p-4">
          <h3 className="flex items-center gap-2.5 font-semibold"><span className="icon-chip sm" data-tone="violet"><KeyRound size={15} aria-hidden /></span>{t('1. Same code key on every laptop')}</h3>
          <p className="text-ink-soft mt-2 text-sm">{t('Pickup and delivery codes only work across laptops when every back-end uses the same OTP_SECRET. Compare this fingerprint on each laptop (it is not the key itself):')}</p>
          <p className="border-line mt-auto rounded-lg border bg-[var(--color-surface)] px-4 py-3 text-center font-mono text-2xl font-semibold tracking-widest break-all">{health.data?.codeKey ?? '...'}</p>
        </div>
        <div className="border-line bg-sand/40 min-w-0 rounded-xl border p-4">
          <h3 className="flex items-center gap-2.5 font-semibold"><span className="icon-chip sm" data-tone="blue"><Timer size={15} aria-hidden /></span>{t('2. Real road distances')}</h3>
          <p className="text-ink-soft mt-2 text-sm">{t('Fetches the road distance from every restaurant, marquee and open listing to the NGOs that could take its food, from OpenStreetMap (about one request a second, a few minutes). Results are saved, so matching and trips are fast during the demo.')}</p>
          <div className="mt-3 grid gap-3">
            <Checkbox label={t('Also look up addresses that only have an area centre')} checked={geocode} onChange={(e) => setGeocode(e.target.checked)} />
            <Button className="justify-self-start" loading={!!pending} disabled={s?.running} onClick={() => run(() => adminApi.warmMaps(geocode), { success: t('Started. Progress shows below.'), onDone: status.reload })}>{t('Fetch road distances')}</Button>
          </div>
          {s && (
            <p className={cx('mt-3 flex items-start gap-2 text-sm', s.running && 'text-green-deep font-medium')} role="status">
              {s.running ? <LoaderCircle size={15} className="spin mt-0.5 shrink-0" aria-hidden /> : <Info size={15} className="text-ink-soft mt-0.5 shrink-0" aria-hidden />}
              {!s.mapsEnabled ? t('Maps are turned off on this server (MAPS_PROVIDER=off or tests): straight-line distances are used.')
                : s.running ? `${t('Working...')} ${s.pairs ? t('{n} pairs to check', { n: s.pairs }) : t('looking up addresses')}${s.geocoded ? `, ${t('{n} addresses found', { n: s.geocoded })}` : ''}.`
                  : s.finishedAt ? `${t('Last run finished {when}: {routed} new road distances, {geo} addresses found', { when: dateTime(s.finishedAt), routed: s.routed, geo: s.geocoded })}${s.error ? `. ${t('Stopped early: {error}', { error: s.error })}` : ''}. ${t('{n} distances ready.', { n: s.cachedRoutes })}`
                    : t('{n} road distances ready in memory.', { n: s.cachedRoutes })}
            </p>
          )}
        </div>
      </div>
    </ToolPanel>
  );
}

export function DemoTools() {
  const t = useT();
  useTitle(t('Demo tools'));
  const [attempts, setAttempts] = useState('10');
  const [compare, setCompare] = useState(true);
  const [result, setResult] = useState(null);
  const [disabled, setDisabled] = useState(false);
  const [target, setTarget] = useState({ kind: 'taskId', id: '' });
  const [confirm, setConfirm] = useState(null);
  const [run, pending] = useAction();
  const off = (err) => { if (err.code === 'DEMO_TOOLS_DISABLED') { setDisabled(true); return true; } return false; };
  const n = Number(attempts);
  const attemptsOk = isWhole(attempts, 2, 30);
  const KINDS = { taskId: t('Claimed task (simulate a no-show)'), allocationId: t('Offer'), listingId: t('Listing'), requestId: t('Request') };

  return (
    <>
      <PageHeader icon={FlaskConical} title={t('Demo tools')} description={t('For demonstrations. Both tools write to the database the server is connected to, and the server turns them off in production.')} />
      {disabled && <Notice tone="warn" className="pop-in mb-5" title={t('Demo tools are turned off on this server')}>{t('They can be enabled by whoever runs the back-end.')}</Notice>}
      <div className="stagger grid gap-5">
        <MapsAndKeys />
        <div className="grid items-stretch gap-5 lg:grid-cols-2">
          <ToolPanel icon={Zap} tone="violet" className="@container" title={t('Live concurrency demo')} description={t('Creates a demo listing of 50 servings and fires several requests for 10 at the same moment, then cleans up. On a remote database keep the number small; each attempt can take a few seconds.')}>
            <form className="flex flex-wrap items-end gap-4" onSubmit={(e) => { e.preventDefault(); if (attemptsOk) setConfirm('concurrency'); }}>
              <Field label={t('Simultaneous requests (2 to 30)')} className="w-full sm:w-56" error={attemptsOk ? null : t('A whole number from 2 to 30')}><Input type="number" min={2} max={30} step={1} inputMode="numeric" value={attempts} onChange={(e) => setAttempts(e.target.value)} /></Field>
              <Checkbox className="pb-3" label={t('Also run without the lock, to compare')} checked={compare} onChange={(e) => setCompare(e.target.checked)} />
              <Button type="submit" loading={pending === 'concurrency'} disabled={disabled || !attemptsOk}><Zap size={15} aria-hidden />{t('Run demo')}</Button>
            </form>
            {result && (
              <div className="mt-5" role="status">
                <p className="mb-3">{result.scenario}</p>
                <div className="grid gap-3 @lg:grid-cols-2">
                  <DemoResult title={t('With the lock')} r={result.withLock} />
                  {result.withoutLock && <DemoResult title={t('Without the lock')} r={result.withoutLock} />}
                </div>
              </div>
            )}
          </ToolPanel>
          <ToolPanel icon={Timer} tone="red" title={t('Simulate expiry')} description={<>{t('Moves one real deadline into the past and runs the sweep. This cannot be undone. Find IDs in')} <Link className="link" to="/admin/monitoring">{t('Monitoring')}</Link>.</>}>
            <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (isWhole(target.id, 1, Number.MAX_SAFE_INTEGER)) setConfirm('expire'); }}>
              <Field label={t('What to expire')} className="w-full sm:w-72"><Select value={target.kind} onChange={(e) => setTarget((x) => ({ ...x, kind: e.target.value }))} options={Object.entries(KINDS)} /></Field>
              <Field label={t('ID')} className="w-32"><Input type="number" min={1} step={1} inputMode="numeric" value={target.id} onChange={(e) => setTarget((x) => ({ ...x, id: e.target.value }))} /></Field>
              <Button type="submit" variant="danger" disabled={disabled || !isWhole(target.id, 1, Number.MAX_SAFE_INTEGER)} loading={pending === 'expire'}>{t('Expire it')}</Button>
            </form>
            <p className="text-danger mt-4 flex items-start gap-1.5 text-[0.82rem]"><TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />{t('This cannot be undone.')}</p>
          </ToolPanel>
        </div>
      </div>
      <ConfirmDialog open={confirm === 'concurrency'} onClose={() => setConfirm(null)} title={t('Run the concurrency demo?')} confirmLabel={t('Run demo')} pending={!!pending}
        onConfirm={() => { setResult(null); run(() => adminApi.concurrencyDemo(n, compare), { key: 'concurrency', onDone: setResult, onError: off }); return true; }}>
        {t('It adds temporary demo rows to the connected database and removes or cancels them afterwards. If your team shares this database, tell them first.')}
      </ConfirmDialog>
      <ConfirmDialog open={confirm === 'expire'} onClose={() => setConfirm(null)} title={t('Expire this record?')} confirmLabel={t('Expire it')} danger pending={!!pending}
        onConfirm={() => run(() => adminApi.simulateExpiry({ [target.kind]: Number(target.id) }), { key: 'expire', success: t('Deadline moved and sweep run.'), onError: off })}>
        {t('{what} #{id} will be expired in the shared data.', { what: KINDS[target.kind], id: target.id })}
      </ConfirmDialog>
    </>
  );
}
