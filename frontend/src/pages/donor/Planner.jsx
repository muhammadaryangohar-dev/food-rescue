// Prevention (restaurants): forecast, plan (locks once saved), then actual figures.
import { useState } from 'react';
import { Lock, Plus } from 'lucide-react';
import { foodApi } from '../../api/index.js';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { actualsBody } from '../../lib/payloads.js';
import { dateOnly, dayShort, percent, pkDate } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, EmptyState, Facts, Field, FormError, Input, Modal, Notice, PageHeader, Panel, Select, Tag, cx } from '../../components/ui/index.jsx';
import { VerificationNotice, useCategories } from '../../components/domain/Common.jsx';
import { EXCEPTION_KIND_LABEL } from '../../lib/constants.js';
import { useAuth } from '../../context/AuthContext.jsx';

export function NewMenuItem({ onClose, onDone }) {
  const { user } = useAuth();
  const categories = useCategories(user.donorType === 'MARQUEE_CATERER' ? 'EVENT' : 'RESTAURANT');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const submit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (name.trim().length < 2 || !categoryId) return setError({ message: 'Give the dish a name and a category' });
    return run(() => foodApi.createItem({ name: name.trim(), categoryId: Number(categoryId) }), { success: 'Menu item added.', onDone: async (item) => { onClose(); await onDone(item); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title="Add a menu item">
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        <Field label="Dish name"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <Field label="Category"><Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} placeholder="Choose one" options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>Go back</Button><Button type="submit" loading={!!pending}>Add item</Button></div>
      </form>
    </Modal>
  );
}

const asText = (v) => (v === null || v === undefined ? '' : String(v));

function ActualsForm({ item, record, day, onClose, onDone }) {
  const [f, setF] = useState({ prepared: asText(record.prepared), sold: asText(record.sold), wasted: asText(record.wasted), wasteReason: record.wasteReason ?? '', soldOut: record.soldOut });
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((v) => ({ ...v, [k]: e.target.value })) });
  const submit = (e) => {
    e.preventDefault();
    const n = (v) => (v === '' ? null : Number(v));
    const [prepared, sold, wasted] = [n(f.prepared), n(f.sold), n(f.wasted)];
    let problem = null;
    if (prepared === null) problem = 'Enter how much was prepared';
    else if ([prepared, sold, wasted].some((v) => v !== null && (!Number.isInteger(v) || v < 0))) problem = 'Use whole numbers of servings';
    else if (sold > prepared) problem = 'Sold cannot be more than prepared';
    else if (wasted > prepared) problem = 'Wasted cannot be more than prepared';
    else if ((sold ?? 0) + (wasted ?? 0) > prepared) problem = 'Sold plus wasted cannot be more than prepared';
    else if (f.soldOut && wasted) problem = 'A sold-out item cannot also have waste';
    setError(problem && { message: problem });
    if (problem) return;
    run(() => foodApi.saveActuals(actualsBody(item.id, day, f)), { success: 'Figures saved.', onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={`What happened: ${item.name}`}>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3"><p className="mb-2 text-ink-soft">{dateOnly(day)} · you planned {record.planned} servings. Figures lock 2 days after the day.</p><FormError error={error} /></div>
        <Field label="Prepared"><Input type="number" min={0} inputMode="numeric" {...bind('prepared')} /></Field>
        <Field label="Sold" optional><Input type="number" min={0} inputMode="numeric" {...bind('sold')} /></Field>
        <Field label="Wasted" optional hint="Left blank: prepared minus sold."><Input type="number" min={0} inputMode="numeric" {...bind('wasted')} /></Field>
        <Field label="Why was food left over?" optional className="sm:col-span-3"><Input {...bind('wasteReason')} maxLength={200} /></Field>
        <Checkbox className="sm:col-span-3" label="It sold out" hint="Sold-out days are treated carefully, because demand may have been higher than sales." checked={f.soldOut} onChange={(e) => setF((v) => ({ ...v, soldOut: e.target.checked }))} />
        <div className="flex justify-end gap-2 sm:col-span-3"><Button variant="quiet" onClick={onClose}>Go back</Button><Button type="submit" loading={!!pending}>Save figures</Button></div>
      </form>
    </Modal>
  );
}

function ItemRow({ entry, day, offset, reload }) {
  const { foodItem, forecast, basedOn, note, record } = entry;
  const [planned, setPlanned] = useState('');
  const [problem, setProblem] = useState('');
  const [dialog, setDialog] = useState(null);
  const [run, pending] = useAction();
  const canPlan = offset >= 0;
  const canRecord = offset <= 0 && offset >= -2;

  const ask = (e) => {
    e.preventDefault();
    const n = Number(planned);
    if (planned === '' || !Number.isInteger(n) || n < 0) return setProblem('Enter a whole number of servings');
    setProblem('');
    return setDialog('plan');
  };

  return (
    <li className="p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-[1fr_7rem_1.4fr] md:items-start">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">{foodItem.name}</h2>
          <p className="text-sm text-ink-soft">{foodItem.category}</p>
          {basedOn.length > 0 && (
            <details className="mt-1 text-sm">
              <summary className="cursor-pointer text-green underline decoration-dotted">How this forecast was made</summary>
              <ul className="mt-1 text-ink-soft">{basedOn.map((b) => <li key={b.date}>{dayShort(b.date)}: sold {b.sold}{b.soldOut ? ' (sold out)' : ''} · {b.used ? `weight ${b.weight}` : 'left out'}</li>)}</ul>
              {entry.factors && (
                <ul className="mt-1 text-ink-soft">
                  <li>{entry.factors.dayType === 'WEEKEND' ? 'Weekend' : 'Weekday'}{entry.factors.weekendVsWeekday ? ` (weekends sell ${Math.round(entry.factors.weekendVsWeekday * 100)}% of weekdays)` : ''} · season: {entry.factors.season.toLowerCase()}{entry.factors.seasonFactor !== 1 ? ` (x${entry.factors.seasonFactor})` : ''}</li>
                  {entry.factors.bakeryBlend != null && <li>Bakery: blended with the last 7 days ({entry.factors.bakeryBlend})</li>}
                  {entry.factors.exceptions.map((x) => <li key={x.label}>{x.label}: {x.upliftPercent > 0 ? '+' : ''}{x.upliftPercent}% ({x.source})</li>)}
                  {entry.baseForecast != null && entry.baseForecast !== entry.forecast && <li>Normal day forecast: {entry.baseForecast}</li>}
                </ul>
              )}
            </details>
          )}
        </div>
        <div>
          <p className="font-display text-3xl leading-none font-bold">{record ? record.forecastShown ?? '-' : forecast ?? '-'}</p>
          <p className="text-sm text-ink-soft">{record ? 'forecast shown' : 'forecast'}</p>
        </div>
        <div className="min-w-0">
          {!record && canPlan && (
            <form onSubmit={ask} noValidate className="flex flex-wrap items-end gap-2">
              <Field label="Your plan (servings)" error={problem} className="w-44"><Input type="number" min={0} inputMode="numeric" value={planned} onChange={(e) => setPlanned(e.target.value)} /></Field>
              <Button type="submit">Save plan</Button>
            </form>
          )}
          {!record && !canPlan && <p className="text-ink-soft">No plan was saved for this day, so there is nothing to record.</p>}
          {record && (
            <>
              <p className="flex items-center gap-1.5 font-semibold"><Lock size={14} aria-hidden />Planned {record.planned} servings (locked)</p>
              {record.warning && (
                <Notice tone={record.warning.level === 'HIGH' ? 'warn' : 'sand'} className="mt-2" title={record.warning.level === 'HIGH' ? 'High surplus warning' : 'A little above the forecast'}>{record.warning.message}</Notice>
              )}
              {record.prepared !== null && (
                <Facts className="mt-3 !grid-cols-3 !gap-x-4" items={[
                  ['Prepared', record.prepared], ['Sold', record.sold], ['Wasted', record.wasted], ['Waste ratio', record.wasteRatio === null ? null : percent(record.wasteRatio, 1)],
                  ['Prevented', record.prevented > 0 ? <Tag tone="good">{record.prevented} servings</Tag> : 0], ['Reason', record.wasteReason],
                ]} />
              )}
              {canRecord && <Button variant="quiet" size="sm" className="mt-3" onClick={() => setDialog('actuals')}>{record.prepared === null ? 'Enter what happened' : 'Correct the figures'}</Button>}
            </>
          )}
          {!record && note && <p className="mt-2 text-sm text-ink-soft">{note}</p>}
        </div>
      </div>
      <ConfirmDialog open={dialog === 'plan'} onClose={() => setDialog(null)} title="Lock this plan?" confirmLabel={`Lock plan of ${planned}`} pending={!!pending}
        onConfirm={() => run(() => foodApi.savePlan({ foodItemId: foodItem.id, date: day, planned: Number(planned) }), { success: (r) => (r.record.warning?.level === 'HIGH' ? 'Plan saved. Check the surplus warning.' : 'Plan saved.'), onDone: reload })}>
        {foodItem.name} on {dateOnly(day)}: {planned} servings{forecast !== null && ` against a forecast of ${forecast}`}. A saved plan cannot be changed. This keeps the prevented-food count honest.
      </ConfirmDialog>
      {dialog === 'actuals' && <ActualsForm item={foodItem} record={record} day={day} onClose={() => setDialog(null)} onDone={reload} />}
    </li>
  );
}

export default function Planner() {
  useTitle('Daily planner');
  const { user } = useAuth();
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const day = pkDate(offset);
  const query = useApi(() => foodApi.forecast(day), [day], { enabled: user.verified });
  const days = Array.from({ length: 10 }, (_, i) => i - 2);

  return (
    <>
      <PageHeader title="Daily planner" description="The forecast is a weighted average of what sold on the same weekday in the last four weeks, adjusted for busy days (Father's Day, Eid, good weather...), weekends, the season and, for bakery items, the last week. Plan, cook, then record what happened."
        actions={user.verified && <Button variant="quiet" onClick={() => setAdding(true)}><Plus size={16} aria-hidden />Add menu item</Button>} />
      <VerificationNotice />
      {user.verified && (
        <>
          <div role="group" aria-label="Day" className="mb-5 flex gap-2 overflow-x-auto pb-2">
            {days.map((o) => {
              const value = pkDate(o);
              const weekday = new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
              return (
                <button key={o} type="button" aria-pressed={offset === o} onClick={() => setOffset(o)} className={cx('min-w-[5rem] shrink-0 cursor-pointer rounded-md border-2 px-3 py-2 text-center', offset === o ? 'border-green bg-green text-cream' : 'border-line bg-white hover:border-sand-deep')}>
                  <span className="block text-xs font-semibold">{o === 0 ? 'Today' : weekday}</span>
                  <span className="block font-bold">{dayShort(value)}</span>
                </button>
              );
            })}
          </div>
          {query.data?.exceptions?.length > 0 && <Notice tone="sand" className="mb-4" title="A busy day">{query.data.exceptions.map((x) => x.label).join(', ')}: the forecast expects more (or fewer) customers.</Notice>}
          <Async query={query} loadingLabel="Loading forecast">
            {(data) => (data.items.length === 0 ? (
              <EmptyState title="No menu items yet" action={<Button onClick={() => setAdding(true)}>Add your first dish</Button>}>Forecasts are made per dish.</EmptyState>
            ) : (
              <Panel pad={false}>
                <ul className="divide-y divide-line">{data.items.map((e) => <ItemRow key={`${day}-${e.foodItem.id}`} entry={e} day={day} offset={offset} reload={query.reload} />)}</ul>
              </Panel>
            ))}
          </Async>
          {adding && <NewMenuItem onClose={() => setAdding(false)} onDone={query.reload} />}
          <BusyDays onChange={query.reload} />
        </>
      )}
    </>
  );
}

/** Exception days (item 55): days with more (or fewer) customers; the forecast learns from them. */
function BusyDays({ onChange }) {
  const query = useApi(() => foodApi.exceptions({ from: pkDate(-30), to: pkDate(60) }), []);
  const [f, setF] = useState({ date: pkDate(0), kind: 'GOOD_WEATHER', label: '', upliftPercent: '' });
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const reload = async () => { await query.reload(); await onChange?.(); };
  const add = (e) => {
    e.preventDefault();
    if (f.label.trim().length < 2) return setError({ message: "Name the day, e.g. Father's Day or Sunny Sunday" });
    setError(null);
    const body = { date: f.date, kind: f.kind, label: f.label.trim(), ...(f.upliftPercent !== '' ? { upliftPercent: Number(f.upliftPercent) } : {}) };
    return run(() => foodApi.addException(body), { success: 'Day recorded. The forecast takes it into account.', onDone: async () => { setF((v) => ({ ...v, label: '', upliftPercent: '' })); await reload(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Panel className="mt-6">
      <h2 className="text-lg font-bold">Busy and quiet days</h2>
      <p className="text-ink-soft mb-3 text-sm">Record days when you had (or expect) more or fewer customers. They are left out of normal days and teach the forecast what such a day does. Special days like Father's Day and Eid are already included.</p>
      <Async query={query}>
        {(data) => (data.exceptions.length === 0 ? <p className="text-ink-soft text-sm">None in the last 30 or next 60 days.</p> : (
          <ul className="divide-y divide-line mb-4">
            {data.exceptions.map((x) => (
              <li key={`${x.date}-${x.kind}-${x.label}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><strong>{dateOnly(x.date)}</strong> · {x.label} <span className="text-ink-soft">({EXCEPTION_KIND_LABEL[x.kind]}{x.upliftPercent != null ? `, ${x.upliftPercent > 0 ? '+' : ''}${x.upliftPercent}%` : ''}{x.builtIn ? ', built in' : x.allRestaurants ? ', all restaurants' : ''})</span></span>
                {!x.builtIn && !x.allRestaurants && <Button variant="quiet" size="sm" onClick={() => run(() => foodApi.removeException(x.id), { success: 'Removed.', onDone: reload })}>Remove</Button>}
              </li>
            ))}
          </ul>
        ))}
      </Async>
      <form onSubmit={add} noValidate className="grid gap-3 sm:grid-cols-[9rem_12rem_1fr_7rem_auto] sm:items-end">
        <Field label="Date"><Input type="date" value={f.date} onChange={(e) => setF((v) => ({ ...v, date: e.target.value }))} /></Field>
        <Field label="Kind"><Select value={f.kind} onChange={(e) => setF((v) => ({ ...v, kind: e.target.value }))} options={Object.entries(EXCEPTION_KIND_LABEL)} /></Field>
        <Field label="Name"><Input value={f.label} onChange={(e) => setF((v) => ({ ...v, label: e.target.value }))} maxLength={80} placeholder="e.g. Cricket final" /></Field>
        <Field label="Change %" optional><Input type="number" min={-90} max={500} value={f.upliftPercent} onChange={(e) => setF((v) => ({ ...v, upliftPercent: e.target.value }))} placeholder="+20" /></Field>
        <Button type="submit" loading={!!pending}>Add day</Button>
      </form>
      <div className="mt-2"><FormError error={error} /></div>
    </Panel>
  );
}
