// Admin platform tools: users, categories and areas, matching, reliability, settings, demo tools.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, Clock3, Plus, Shuffle, Trash2 } from 'lucide-react';
import { adminApi, categoryApi, listingApi, requestApi } from '../../api/index.js';
import { API_URL } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { DONOR_TYPE_LABEL, ROLE_LABEL, SCORE_PARTS } from '../../lib/constants.js';
import { date, dateTime, num } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, Facts, Field, FormError, Input, Modal, Notice, PageHeader, Panel, SearchInput, Section, Select, Status, Tabs, Tag } from '../../components/ui/index.jsx';
import { useCategories } from '../../components/domain/Common.jsx';
import { Board } from '../../components/ui/dashboard.jsx';
import { useAreas } from '../../components/domain/LocationFields.jsx';
import { Stars } from '../../components/domain/RatingPanel.jsx';

// ---------------------------------------------------------------- users

function OrganisationRating({ organisation, onClose }) {
  const query = useApi(() => adminApi.organisationRating(organisation.id), [organisation.id]);
  return (
    <Modal open onClose={onClose} title={`How riders rate ${organisation.name}`}>
      <Async query={query}>
        {(r) => {
          const side = organisation.type === 'NGO' ? r.asNgo : r.asDonor;
          return (
            <>
              <p>{side.average === null ? `${side.count} rating(s). An average appears after ${r.shownFrom}.` : <><Stars value={side.average} /> {side.average} from {side.count} ratings</>}</p>
              <ul className="mt-3 divide-y divide-line">{r.recentComments.map((c, i) => <li key={i} className="py-2"><Stars value={c.stars} /><p>{c.comment}</p></li>)}</ul>
            </>
          );
        }}
      </Async>
    </Modal>
  );
}

export function Users() {
  useTitle('Users');
  const { user: me } = useAuth();
  const [role, setRole] = useState('');
  const [active, setActive] = useState('');
  const [search, setSearch] = useState('');
  const query = useApi(() => adminApi.users({ role, active }), [role, active]);
  const [target, setTarget] = useState(null);
  const [rating, setRating] = useState(null);
  const [run, pending] = useAction();
  const needle = search.trim().toLowerCase();

  return (
    <>
      <PageHeader title="Users" description="Every account and the organisation it belongs to. A deactivated user is blocked on their next request." />
      <div className="toolbar">
        <SearchInput value={search} onChange={setSearch} placeholder="Search name, email or organisation" />
        <Select className="sm:!w-44" aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)} placeholder="All roles" options={Object.entries(ROLE_LABEL)} />
        <Select className="sm:!w-44" aria-label="Account state" value={active} onChange={(e) => setActive(e.target.value)} placeholder="All accounts" options={[['true', 'Active'], ['false', 'Deactivated']]} />
      </div>
      <Async query={query} loadingLabel="Loading users">
        {(users) => (
          <DataTable key={`${role}${active}${needle}`} pageSize={15} empty={<EmptyState title="No users match" />}
            rows={users.filter((u) => `${u.name} ${u.email} ${u.organisation?.name ?? ''}`.toLowerCase().includes(needle))}
            columns={[
              { header: 'User', cell: (u) => (<><span className="font-semibold">{u.name}</span><p className="text-sm break-all text-ink-soft">{u.email}</p></>) },
              { header: 'Role', cell: (u) => (u.role === 'DONOR' ? DONOR_TYPE_LABEL[u.donorType] : ROLE_LABEL[u.role]) },
              { header: 'Organisation', cell: (u) => (u.organisation ? (<><button type="button" className="link cursor-pointer text-left" onClick={() => setRating(u.organisation)}>{u.organisation.name}</button><div><Status value={u.organisation.verificationStatus} /></div></>) : u.volunteerProfile ? <Status value={u.volunteerProfile.approvalStatus} label={u.volunteerProfile.approvalStatus === 'REJECTED' ? 'Blocked' : undefined} /> : '-') },
              { header: 'Joined', cell: (u) => date(u.createdAt) },
              { header: 'Account', cell: (u) => <Tag tone={u.active ? 'good' : 'bad'}>{u.active ? 'Active' : 'Deactivated'}</Tag> },
              { header: '', cell: (u) => u.id !== me.id && <Button variant={u.active ? 'danger' : 'quiet'} size="sm" onClick={() => setTarget(u)}>{u.active ? 'Deactivate' : 'Reactivate'}</Button> },
            ]} />
        )}
      </Async>
      <ConfirmDialog open={!!target} onClose={() => setTarget(null)} title={`${target?.active ? 'Deactivate' : 'Reactivate'} ${target?.name}?`} confirmLabel={target?.active ? 'Deactivate' : 'Reactivate'} danger={target?.active} pending={!!pending}
        onConfirm={() => run(() => adminApi.setUserActive(target.id, !target.active), { success: 'Account updated.', onDone: query.reload })}>
        {target?.active ? 'They will not be able to use FoodRescue until reactivated.' : 'They will be able to log in again.'}
      </ConfirmDialog>
      {rating && <OrganisationRating organisation={rating} onClose={() => setRating(null)} />}
    </>
  );
}

// ---------------------------------------------------------------- categories and areas

function CategoryDialog({ category, onClose, onDone }) {
  const [name, setName] = useState(category?.name ?? '');
  const [hours, setHours] = useState(String(category?.defaultSafeHours ?? ''));
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const submit = (e) => {
    e.preventDefault();
    const h = Number(hours);
    if (name.trim().length < 2 || !Number.isInteger(h) || h < 1 || h > 168) return setError({ message: 'Give a name and safe hours from 1 to 168' });
    const body = { name: name.trim(), defaultSafeHours: h };
    return run(() => (category ? categoryApi.update(category.id, body) : categoryApi.create(body)), { success: 'Category saved.', onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={category ? 'Edit category' : 'Add a category'}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        <Field label="Name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></Field>
        <Field label="Default safe hours" hint="The longest a listing in this category may be marked safe after preparation."><Input type="number" min={1} max={168} value={hours} onChange={(e) => setHours(e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>Go back</Button><Button type="submit" loading={!!pending}>Save</Button></div>
      </form>
    </Modal>
  );
}

export function Categories() {
  useTitle('Categories and areas');
  const categories = useCategories();
  const areas = useAreas();
  const [editing, setEditing] = useState(undefined);
  return (
    <>
      <PageHeader title="Categories and areas" actions={<Button onClick={() => setEditing(null)}><Plus size={16} aria-hidden />Add category</Button>} />
      <Section title="Food categories" description="Categories can be added and edited. The API does not offer deletion.">
        <Async query={categories}>
          {(rows) => (
            <DataTable rows={rows} pageSize={20} columns={[
              { header: 'Category', cell: (c) => <span className="font-semibold">{c.name}</span> },
              { header: 'Safe hours', align: 'right', cell: (c) => c.defaultSafeHours },
              { header: '', align: 'right', cell: (c) => <Button variant="quiet" size="sm" onClick={() => setEditing(c)}>Edit</Button> },
            ]} />
          )}
        </Async>
      </Section>
      <Section title="Areas" description="This list is built into the back-end and is read-only here. It is used when someone picks an area instead of a map point.">
        <Async query={areas}>
          {(rows) => <Panel><ul className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3">{rows.map((a) => <li key={a.name}>{a.name}</li>)}</ul></Panel>}
        </Async>
      </Section>
      {editing !== undefined && <CategoryDialog category={editing} onClose={() => setEditing(undefined)} onDone={categories.reload} />}
    </>
  );
}

// ---------------------------------------------------------------- matching

function RunMatching() {
  const [result, setResult] = useState(null);
  const [run, pending] = useAction();
  const r = result?.result;
  return (
    <Panel>
      <h2 className="text-xl font-bold">Run matching now</h2>
      <p className="mt-1 mb-4 text-ink-soft">Matching also runs by itself when food or a request is added, or an offer is released.</p>
      <Button loading={!!pending} onClick={() => run(() => adminApi.runMatching(), { success: 'Matching run finished.', onDone: setResult })}>Run matching</Button>
      {result && !result.ran && <Notice tone="warn" className="mt-4">{result.message}</Notice>}
      {r && (
        <div className="mt-4" role="status">
          {r.message && <Notice tone="sand" className="mb-3">{r.message}</Notice>}
          <Facts columns={3} items={[['Pairs considered', r.considered], ['Eligible', r.eligible], ['Offers made', r.offers], ['Servings offered', r.servings]]} />
          {r.more && <p className="mt-2 text-sm">The run reached its offer limit; another run is queued.</p>}
        </div>
      )}
    </Panel>
  );
}

const blankSet = (n) => ({ name: `Option ${n}`, weights: { freshness: '20', feasibility: '20', quantityFit: '20', proximity: '20', fairness: '20' } });

function CompareWeights() {
  const [sets, setSets] = useState([blankSet(1)]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const total = (s) => SCORE_PARTS.reduce((t, [k]) => t + Number(s.weights[k] || 0), 0);
  const patch = (i, next) => setSets((list) => list.map((s, j) => (j === i ? { ...s, ...next } : s)));
  const submit = (e) => {
    e.preventDefault();
    const bad = sets.find((s) => !s.name.trim() || Math.abs(total(s) - 100) > 0.001);
    if (bad) return setError({ message: 'Every set needs a name and weights that add up to 100' });
    setError(null);
    return run(() => adminApi.compareWeights(sets.map((s) => ({ name: s.name.trim(), weights: Object.fromEntries(SCORE_PARTS.map(([k]) => [k, Number(s.weights[k] || 0)])) }))), { onDone: setResult, onError: (err) => { setError(err); return true; } });
  };
  const METRICS = [['Offers', 'allocations'], ['Servings', 'totalServings'], ['NGOs served', 'ngosServed'], ['Spread between NGOs (lower is fairer)', 'fairnessSpread'], ['Avg hours to safe-until (lower is rescue-first)', 'avgHoursToSafeUntil'], ['Average score', 'avgScore']];
  return (
    <Panel>
      <h2 className="text-xl font-bold">Compare weight settings</h2>
      <p className="mt-1 mb-4 text-ink-soft">Runs the real engine on current data, once per set, and always rolls back. Nothing is saved.</p>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        {sets.map((s, i) => (
          <fieldset key={i} className="rounded-md bg-sand/60 p-4">
            <legend className="sr-only">Weight set {i + 1}</legend>
            <div className="mb-3 flex items-end gap-2">
              <Field label="Name" className="max-w-xs flex-1"><Input value={s.name} onChange={(e) => patch(i, { name: e.target.value })} maxLength={60} /></Field>
              {sets.length > 1 && <button type="button" className="btn btn-quiet !px-3" onClick={() => setSets((l) => l.filter((_, j) => j !== i))} aria-label={`Remove ${s.name}`}><Trash2 size={16} aria-hidden /></button>}
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {SCORE_PARTS.map(([k, label]) => <Field key={k} label={label}><Input type="number" min={0} max={100} value={s.weights[k]} onChange={(e) => patch(i, { weights: { ...s.weights, [k]: e.target.value } })} /></Field>)}
            </div>
            <p className={`mt-2 text-sm font-semibold ${Math.abs(total(s) - 100) < 0.001 ? 'text-green' : 'text-danger'}`}>Total {total(s)} / 100</p>
          </fieldset>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button variant="quiet" disabled={sets.length >= 4} onClick={() => setSets((l) => [...l, blankSet(l.length + 1)])}>Add another set</Button>
          <Button type="submit" loading={!!pending}>{pending ? 'Comparing, this can take a while' : 'Compare'}</Button>
        </div>
      </form>
      {result && (
        <div className="mt-6 overflow-x-auto" role="status">
          <table className="data min-w-[34rem]">
            <caption className="sr-only">Comparison of weight sets</caption>
            <thead><tr><th scope="col">Measure</th>{result.results.map((r) => <th key={r.name} scope="col" className="text-right">{r.name}</th>)}</tr></thead>
            <tbody>
              {METRICS.map(([label, key]) => <tr key={key}><th scope="row">{label}</th>{result.results.map((r) => <td key={r.name} className="text-right">{r[key] ?? '-'}</td>)}</tr>)}
              <tr><th scope="row">Weights (freshness / feasibility / fit / proximity / fairness)</th>{result.results.map((r) => <td key={r.name} className="text-right">{SCORE_PARTS.map(([k]) => r.weights[k]).join(' / ')}</td>)}</tr>
              <tr><th scope="row">Servings per NGO</th>{result.results.map((r) => <td key={r.name} className="text-right text-sm">{r.perNgo.length ? r.perNgo.map((n) => <div key={n.ngo}>{n.ngo}: {n.servings}</div>) : 'No offers'}</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function ManualAllocation() {
  const listings = useApi(() => listingApi.list({ status: 'OPEN' }), []);
  const requests = useApi(() => requestApi.list({ status: 'OPEN' }), []);
  const [listingId, setListingId] = useState('');
  const [requestId, setRequestId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [explanation, setExplanation] = useState('');
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const listing = listings.data?.find((l) => String(l.id) === listingId);
  const matching = (requests.data ?? []).filter((r) => r.quantities.remainingNeed > 0 && (!listing || r.categoryId === listing.categoryId));
  const submit = (e) => {
    e.preventDefault();
    if (!listingId || !requestId || !(Number(quantity) >= 1)) return setError({ message: 'Choose food, a request and a quantity' });
    setError(null);
    return run(() => adminApi.manualAllocation({ listingId: Number(listingId), requestId: Number(requestId), quantity: Number(quantity), ...(explanation.trim() ? { explanation: explanation.trim() } : {}) }), {
      success: 'Offer created.',
      onDone: async () => { setQuantity(''); setRequestId(''); await Promise.all([listings.reload(), requests.reload()]); },
      onError: (err) => { setError(err); return true; },
    });
  };
  return (
    <Panel>
      <h2 className="text-xl font-bold">Manual offer</h2>
      <p className="mt-1 mb-4 text-ink-soft">Every matching rule is still checked, under the same lock.</p>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2"><FormError error={error} /></div>
        <Field label="Food" className="sm:col-span-2"><Select value={listingId} onChange={(e) => { setListingId(e.target.value); setRequestId(''); }} placeholder="Choose an open listing" options={(listings.data ?? []).filter((l) => l.quantities.remaining > 0).map((l) => [String(l.id), `#${l.id} ${l.quantities.remaining} free · ${l.category.name} · ${l.donorName}`])} /></Field>
        <Field label="Request" className="sm:col-span-2" hint={listing ? 'Only requests of the same category are listed.' : undefined}><Select value={requestId} onChange={(e) => setRequestId(e.target.value)} placeholder="Choose an open request" options={matching.map((r) => [String(r.id), `#${r.id} ${r.ngo.name} needs ${r.quantities.remainingNeed} · ${r.category.name}`])} /></Field>
        <Field label="Servings"><Input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} /></Field>
        <Field label="Explanation" optional><Input value={explanation} onChange={(e) => setExplanation(e.target.value)} maxLength={300} /></Field>
        <Button type="submit" loading={!!pending} className="justify-self-start">Create offer</Button>
      </form>
    </Panel>
  );
}

export function Matching() {
  useTitle('Matching');
  const [tool, setTool] = useState('run');
  return (
    <>
      <PageHeader title="Matching" description="Run the engine, try other weights safely, or make an offer by hand. Permanent weights are changed in Settings." />
      <div className="mb-4"><Tabs label="Matching tool" value={tool} onChange={setTool} options={[['run', 'Run matching'], ['compare', 'Compare weights'], ['manual', 'Manual offer']]} /></div>
      {tool === 'run' && <RunMatching />}
      {tool === 'compare' && <CompareWeights />}
      {tool === 'manual' && <ManualAllocation />}
    </>
  );
}

// ---------------------------------------------------------------- reliability

export function ReliabilityPage() {
  useTitle('Reliability');
  const [role, setRole] = useState('NGO');
  const query = useApi(() => adminApi.reliability(role), [role]);
  return (
    <>
      <PageHeader title="Reliability" description="Worked out from history. Lowest scores first, so you can see who may need help; new accounts are last." />
      <div className="mb-4"><Tabs value={role} onChange={setRole} options={[['NGO', 'NGOs'], ['VOLUNTEER', 'Food Riders']]} /></div>
      <Async query={query}>
        {(rows) => (
          <DataTable key={role} rows={rows} pageSize={20} rowKey={(r) => r.organisationId ?? r.volunteerId} columns={[
            { header: role === 'NGO' ? 'NGO' : 'Rider', cell: (r) => <span className="font-semibold">{r.name}</span> },
            { header: 'Level', cell: (r) => <Status value={r.level} /> },
            { header: 'Score', align: 'right', cell: (r) => r.score ?? '-' },
            ...(role === 'NGO'
              ? [{ header: 'Accepted', align: 'right', cell: (r) => r.offers.accepted }, { header: 'Rejected', align: 'right', cell: (r) => r.offers.rejected }, { header: 'Ignored', align: 'right', cell: (r) => r.offers.unanswered }, { header: 'Servings', align: 'right', cell: (r) => num(r.servingsReceived) }]
              : [{ header: 'Claimed', align: 'right', cell: (r) => r.tasks.claimed }, { header: 'Delivered', align: 'right', cell: (r) => r.tasks.delivered }, { header: 'Late', align: 'right', cell: (r) => r.tasks.lateDeliveries }, { header: 'No-shows', align: 'right', cell: (r) => r.tasks.noShows }]),
            { header: 'Why', cell: (r) => <span className="text-sm text-ink-soft">{r.explanation}</span> },
          ]} />
        )}
      </Async>
    </>
  );
}

// ---------------------------------------------------------------- settings

function ConfigRow({ row, onDone }) {
  const [value, setValue] = useState(String(row.value));
  const [run, pending] = useAction();
  const dirty = value !== String(row.value);
  const invalid = row.default !== null && (value.trim() === '' || Number.isNaN(Number(value)) || Number(value) < 0);
  return (
    <li className="grid gap-3 p-4 sm:grid-cols-[1fr_15rem] sm:items-center sm:px-5">
      <div className="min-w-0">
        <p className="font-mono text-sm font-medium break-all">{row.key}</p>
        <p className="text-sm">{row.description}</p>
        <p className="text-xs text-ink-soft">Default {row.default ?? '-'}{row.updatedBy && ` · changed by ${row.updatedBy}, ${dateTime(row.updatedAt)}`}</p>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (dirty && !invalid) run(() => adminApi.setConfig(row.key, value.trim()), { success: `${row.key} saved.`, onDone }); }}>
        <Input aria-label={row.key} aria-invalid={invalid || undefined} inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" size="sm" disabled={!dirty || invalid} loading={!!pending}>Save</Button>
      </form>
    </li>
  );
}

const SETTING_GROUPS = [
  ['Matching weights', Shuffle, (k) => k.startsWith('WEIGHT_')],
  ['Food Riders', Bike, (k) => k.startsWith('RIDER_') || k.startsWith('VOLUNTEER_')],
  ['Offers, pickups and safety', Clock3, () => true],
];

function groupSettings(rows) {
  const left = [...rows];
  return SETTING_GROUPS.map(([title, icon, test]) => {
    const mine = left.filter((r) => test(r.key));
    for (const r of mine) left.splice(left.indexOf(r), 1);
    return { title, icon, rows: mine };
  }).filter((g) => g.rows.length);
}

export function SettingsPage() {
  useTitle('Settings');
  const query = useApi(() => adminApi.config(), []);
  const [search, setSearch] = useState('');
  return (
    <>
      <PageHeader title="Settings" description="Rules, time windows and matching weights. Changes apply to everyone, usually within 30 seconds." />
      <div className="mb-4 flex"><SearchInput value={search} onChange={setSearch} placeholder="Search settings" /></div>
      <Async query={query}>
        {(rows) => {
          const weights = rows.filter((r) => r.key.startsWith('WEIGHT_')).reduce((s, r) => s + Number(r.value), 0);
          const shown = rows.filter((r) => `${r.key} ${r.description}`.toLowerCase().includes(search.toLowerCase()));
          return (
            <>
              {Math.abs(weights - 100) > 0.001 && <Notice tone="warn" className="mb-4">The matching weights add up to {weights}, not 100. The engine rescales them.</Notice>}
              {shown.length === 0 ? <EmptyState compact title="No setting matches" /> : (
                <div className="grid gap-5">
                  {groupSettings(shown).map((g) => (
                    <Board key={g.title} title={g.title} icon={g.icon} pad={false}>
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
  return (
    <div className={`rounded-lg border-2 p-4 ${r.overAllocated ? 'border-danger bg-danger-soft' : 'border-green bg-green-soft'}`}>
      <h3 className="text-lg font-bold">{title}</h3>
      <p className="font-display mt-1 text-3xl font-bold">{r.servingsAllocated} <span className="text-base">of {r.servingsConfirmed} servings allocated</span></p>
      <p className="mt-1 font-semibold">{r.overAllocated ? 'Over-allocated: food was promised twice' : 'No over-allocation'}</p>
      <p className="text-sm">{r.succeeded} succeeded, {r.refused} refused, of {r.attempts} · {r.durationMs} ms</p>
      {r.refusalReasons.length > 0 && <ul className="mt-2 list-disc pl-5 text-sm">{r.refusalReasons.map((x) => <li key={x}>{x}</li>)}</ul>}
    </div>
  );
}

/**
 * Before a live demo: fetch road distances (and optionally look up addresses) so screens
 * do not wait for OpenStreetMap; and compare the code key across laptops (item 1).
 */
function MapsAndKeys() {
  const status = useApi(() => adminApi.mapsStatus(), [], { poll: 5_000 });
  const health = useApi(async () => (await fetch(`${API_URL}/health`)).json(), []);
  const [geocode, setGeocode] = useState(false);
  const [run, pending] = useAction();
  const s = status.data;
  return (
    <Panel>
      <h2 className="text-xl font-bold">Before a live demo</h2>
      <h3 className="mt-3 font-semibold">1. Same code key on every laptop</h3>
      <p className="text-ink-soft max-w-[70ch] text-sm">Pickup and delivery codes only work across laptops when every back-end uses the same <code>OTP_SECRET</code>. Compare this fingerprint on each laptop (it is not the key itself):</p>
      <p className="mt-1 font-mono text-2xl font-semibold tracking-widest">{health.data?.codeKey ?? '...'}</p>
      <h3 className="mt-5 font-semibold">2. Real road distances</h3>
      <p className="text-ink-soft max-w-[70ch] text-sm">Fetches the road distance from every restaurant, marquee and open listing to the NGOs that could take its food, from OpenStreetMap (about one request a second, a few minutes). Results are saved, so matching and trips are fast during the demo.</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        <Checkbox label="Also look up addresses that only have an area centre" checked={geocode} onChange={(e) => setGeocode(e.target.checked)} />
        <Button loading={!!pending} disabled={s?.running} onClick={() => run(() => adminApi.warmMaps(geocode), { success: 'Started. Progress shows below.', onDone: status.reload })}>Fetch road distances</Button>
      </div>
      {s && (
        <p className="mt-3 text-sm" role="status">
          {!s.mapsEnabled ? 'Maps are turned off on this server (MAPS_PROVIDER=off or tests): straight-line distances are used.'
            : s.running ? `Working... ${s.pairs ? `${s.pairs} pairs to check` : 'looking up addresses'}${s.geocoded ? `, ${s.geocoded} addresses found` : ''}.`
              : s.finishedAt ? `Last run finished ${dateTime(s.finishedAt)}: ${s.routed} new road distances, ${s.geocoded} addresses found${s.error ? `. Stopped early: ${s.error}` : ''}. ${s.cachedRoutes} distances ready.`
                : `${s.cachedRoutes} road distances ready in memory.`}
        </p>
      )}
    </Panel>
  );
}

export function DemoTools() {
  useTitle('Demo tools');
  const [attempts, setAttempts] = useState('10');
  const [compare, setCompare] = useState(true);
  const [result, setResult] = useState(null);
  const [disabled, setDisabled] = useState(false);
  const [target, setTarget] = useState({ kind: 'taskId', id: '' });
  const [confirm, setConfirm] = useState(null);
  const [run, pending] = useAction();
  const off = (err) => { if (err.code === 'DEMO_TOOLS_DISABLED') { setDisabled(true); return true; } return false; };
  const n = Number(attempts);
  const KINDS = { taskId: 'Claimed task (simulate a no-show)', allocationId: 'Offer', listingId: 'Listing', requestId: 'Request' };

  return (
    <>
      <PageHeader title="Demo tools" description="For demonstrations. Both tools write to the database the server is connected to, and the server turns them off in production." />
      {disabled && <Notice tone="warn" className="mb-5" title="Demo tools are turned off on this server">They can be enabled by whoever runs the back-end.</Notice>}
      <div className="grid gap-5">
        <MapsAndKeys />
        <Panel>
          <h2 className="text-xl font-bold">Live concurrency demo</h2>
          <p className="mt-1 mb-4 max-w-[70ch] text-ink-soft">Creates a demo listing of 50 servings and fires several requests for 10 at the same moment, then cleans up. On a remote database keep the number small; each attempt can take a few seconds.</p>
          <form className="flex flex-wrap items-end gap-4" onSubmit={(e) => { e.preventDefault(); if (Number.isInteger(n) && n >= 2 && n <= 30) setConfirm('concurrency'); }}>
            <Field label="Simultaneous requests (2 to 30)" className="w-56"><Input type="number" min={2} max={30} value={attempts} onChange={(e) => setAttempts(e.target.value)} /></Field>
            <Checkbox className="pb-3" label="Also run without the lock, to compare" checked={compare} onChange={(e) => setCompare(e.target.checked)} />
            <Button type="submit" loading={pending === 'concurrency'} disabled={disabled || !(n >= 2 && n <= 30)}>Run demo</Button>
          </form>
          {result && (
            <div className="mt-5" role="status">
              <p className="mb-3">{result.scenario}</p>
              <div className="grid gap-3 md:grid-cols-2">
                <DemoResult title="With the lock" r={result.withLock} />
                {result.withoutLock && <DemoResult title="Without the lock" r={result.withoutLock} />}
              </div>
            </div>
          )}
        </Panel>
        <Panel>
          <h2 className="text-xl font-bold">Simulate expiry</h2>
          <p className="mt-1 mb-4 text-ink-soft">Moves one real deadline into the past and runs the sweep. This cannot be undone. Find IDs in <Link className="link" to="/admin/monitoring">Monitoring</Link>.</p>
          <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); if (Number(target.id) >= 1) setConfirm('expire'); }}>
            <Field label="What to expire" className="w-72"><Select value={target.kind} onChange={(e) => setTarget((t) => ({ ...t, kind: e.target.value }))} options={Object.entries(KINDS)} /></Field>
            <Field label="ID" className="w-32"><Input type="number" min={1} value={target.id} onChange={(e) => setTarget((t) => ({ ...t, id: e.target.value }))} /></Field>
            <Button type="submit" variant="danger" disabled={disabled || !(Number(target.id) >= 1)} loading={pending === 'expire'}>Expire it</Button>
          </form>
        </Panel>
      </div>
      <ConfirmDialog open={confirm === 'concurrency'} onClose={() => setConfirm(null)} title="Run the concurrency demo?" confirmLabel="Run demo" pending={!!pending}
        onConfirm={() => { setResult(null); run(() => adminApi.concurrencyDemo(n, compare), { key: 'concurrency', onDone: setResult, onError: off }); return true; }}>
        It adds temporary demo rows to the connected database and removes or cancels them afterwards. If your team shares this database, tell them first.
      </ConfirmDialog>
      <ConfirmDialog open={confirm === 'expire'} onClose={() => setConfirm(null)} title="Expire this record?" confirmLabel="Expire it" danger pending={!!pending}
        onConfirm={() => run(() => adminApi.simulateExpiry({ [target.kind]: Number(target.id) }), { key: 'expire', success: 'Deadline moved and sweep run.', onError: off })}>
        {KINDS[target.kind]} #{target.id} will be expired in the shared data.
      </ConfirmDialog>
    </>
  );
}
