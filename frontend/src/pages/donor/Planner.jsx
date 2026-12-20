// Prevention (restaurants): forecast, plan (locks once saved), then actual figures.
import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, CalendarPlus, ChefHat, Lock, Plus, Sun, TrendingDown, TrendingUp } from 'lucide-react';
import { foodApi } from '../../api/index.js';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { actualsBody } from '../../lib/payloads.js';
import { dateOnly, dayShort, percent, pkDate } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, EmptyState, Facts, Field, FormError, Input, Modal, Notice, PageHeader, Select, Tag, cx } from '../../components/ui/index.jsx';
import { Board } from '../../components/ui/dashboard.jsx';
import { VerificationNotice, useCategories } from '../../components/domain/Common.jsx';
import { ReasonPicker, reasonBody } from '../../components/domain/Documents.jsx';
import { EXCEPTION_KIND_LABEL } from '../../lib/constants.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';

export function NewMenuItem({ onClose, onDone }) {
  const t = useT();
  const { user } = useAuth();
  const categories = useCategories(user.donorType === 'MARQUEE_CATERER' ? 'EVENT' : 'RESTAURANT');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const submit = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (name.trim().length < 2 || !categoryId) return setError({ message: t('Give the dish a name and a category') });
    return run(() => foodApi.createItem({ name: name.trim(), categoryId: Number(categoryId) }), { success: t('Menu item added.'), onDone: async (item) => { onClose(); await onDone(item); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={t('Add a menu item')}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        <Field label={t('Dish name')}><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
        <Field label={t('Category')}><Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} placeholder={t('Choose one')} options={(categories.data ?? []).map((c) => [String(c.id), c.name])} /></Field>
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>{t('Go back')}</Button><Button type="submit" loading={!!pending}>{t('Add item')}</Button></div>
      </form>
    </Modal>
  );
}

const asText = (v) => (v === null || v === undefined ? '' : String(v));

export function ActualsForm({ item, record, day, onClose, onDone }) {
  const t = useT();
  const [f, setF] = useState({ prepared: asText(record.prepared ?? (record.extraServings ? record.plannedWithExtra : null)), sold: asText(record.sold), wasted: asText(record.wasted), wasteReason: record.wasteReason ?? '', soldOut: record.soldOut, missedDemand: asText(record.missedDemand) });
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const bind = (k) => ({ value: f[k], onChange: (e) => setF((v) => ({ ...v, [k]: e.target.value })) });
  const submit = (e) => {
    e.preventDefault();
    const n = (v) => (v === '' ? null : Number(v));
    const [prepared, sold, wasted] = [n(f.prepared), n(f.sold), n(f.wasted)];
    let problem = null;
    if (prepared === null) problem = t('Enter how much was prepared');
    else if ([prepared, sold, wasted].some((v) => v !== null && (!Number.isInteger(v) || v < 0))) problem = t('Use whole numbers of servings');
    else if (sold > prepared) problem = t('Sold cannot be more than prepared');
    else if (wasted > prepared) problem = t('Wasted cannot be more than prepared');
    else if ((sold ?? 0) + (wasted ?? 0) > prepared) problem = t('Sold plus wasted cannot be more than prepared');
    else if (f.soldOut && wasted) problem = t('A sold-out item cannot also have waste');
    else if (f.soldOut && f.missedDemand !== '' && (!Number.isInteger(Number(f.missedDemand)) || Number(f.missedDemand) < 0)) problem = t('Customers turned away: a whole number');
    setError(problem && { message: problem });
    if (problem) return;
    run(() => foodApi.saveActuals(actualsBody(item.id, day, f)), { success: t('Figures saved.'), onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={t('What happened: {name}', { name: item.name })}>
      <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-3">
        <div className="sm:col-span-3"><p className="mb-2 text-ink-soft">{dateOnly(day)} · {t('you planned {n} servings', { n: record.planned })}{record.extraServings ? ` ${t('and cooked {extra} extra ({total} in all)', { extra: record.extraServings, total: record.plannedWithExtra })}` : ''}. {t('Figures lock 2 days after the day.')}</p><FormError error={error} /></div>
        <Field label={t('Prepared')}><Input type="number" min={0} inputMode="numeric" {...bind('prepared')} /></Field>
        <Field label={t('Sold')} optional><Input type="number" min={0} inputMode="numeric" {...bind('sold')} /></Field>
        <Field label={t('Wasted')} optional hint={t('Left blank: prepared minus sold.')}><Input type="number" min={0} inputMode="numeric" {...bind('wasted')} /></Field>
        <Field label={t('Why was food left over?')} optional className="sm:col-span-3"><Input {...bind('wasteReason')} maxLength={200} /></Field>
        <Checkbox className="sm:col-span-3" label={t('It sold out')} hint={t('Sold-out days are treated carefully, because demand may have been higher than sales.')} checked={f.soldOut} onChange={(e) => setF((v) => ({ ...v, soldOut: e.target.checked }))} />
        {f.soldOut && (
          <Field label={t('About how many customers did you turn away?')} optional className="sm:col-span-3" hint={t('Customers who asked after it ran out. This tells the forecast the real demand, so next time you cook enough.')}>
            <Input type="number" min={0} inputMode="numeric" {...bind('missedDemand')} className="w-40" />
          </Field>
        )}
        <div className="flex justify-end gap-2 sm:col-span-3"><Button variant="quiet" onClick={onClose}>{t('Go back')}</Button><Button type="submit" loading={!!pending}>{t('Save figures')}</Button></div>
      </form>
    </Modal>
  );
}

/** More customers than expected: record an extra batch (the plan itself stays locked). */
export function ExtraBatchForm({ item, day, onClose, onDone }) {
  const t = useT();
  const [servings, setServings] = useState('');
  const [reason, setReason] = useState({});
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const submit = (e) => {
    e.preventDefault();
    const n = Number(servings);
    if (!Number.isInteger(n) || n < 1) return setError({ message: t('Enter how many extra servings you cooked') });
    if (reason.reasonCode === 'OTHER' && !reason.note?.trim()) return setError({ message: t('Write a short note for "Other"') });
    setError(null);
    return run(() => foodApi.addExtra({ foodItemId: item.id, date: day, servings: n, ...reasonBody(reason) }), { success: t('Extra batch recorded. Your plan stays as it was.'), onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={t('Cooked more: {name}', { name: item.name })}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <p className="text-ink-soft">{t('More customers than expected? Record the extra servings and why. The forecast learns from busy days, and your saved plan does not change.')}</p>
        <FormError error={error} />
        <Field label={t('Extra servings')}><Input type="number" min={1} inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} className="w-40" /></Field>
        <ReasonPicker list="extraBatch" value={reason} onChange={setReason} label={t('Why did you cook more?')} />
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>{t('Go back')}</Button><Button type="submit" loading={!!pending}>{t('Record extra batch')}</Button></div>
      </form>
    </Modal>
  );
}

export function ItemRow({ entry, day, offset, reload, onMarkDay }) {
  const t = useT();
  const { foodItem, forecast, basedOn, note, record } = entry;
  const [planned, setPlanned] = useState('');
  const [problem, setProblem] = useState('');
  const [dialog, setDialog] = useState(null);
  const [run, pending] = useAction();
  const canPlan = offset >= 0;
  const canRecord = offset <= 0 && offset >= -2;
  const canAddExtra = offset <= 0 && offset >= -1;
  const n = Number(planned);
  const below = forecast && planned !== '' && n < forecast ? Math.round(((forecast - n) / forecast) * 100) : 0;

  const ask = (e) => {
    e.preventDefault();
    const n = Number(planned);
    if (planned === '' || !Number.isInteger(n) || n < 0) return setProblem(t('Enter a whole number of servings'));
    setProblem('');
    return setDialog('plan');
  };

  return (
    <li className="hover:bg-green-soft/25 p-4 transition-colors sm:p-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1.4fr)] md:items-start">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="icon-chip sm" data-tone={record ? 'green' : 'clay'}>{record ? <Lock size={15} strokeWidth={2} aria-hidden /> : <ChefHat size={15} strokeWidth={2} aria-hidden />}</span>
            <div className="min-w-0">
              <h3 className="text-[1.05rem] font-bold">{foodItem.name}</h3>
              <p className="text-sm text-ink-soft">{foodItem.category}</p>
            </div>
          </div>
          {entry.estimated && <Tag tone="info" icon={false} className="mt-1">{t('Estimate: new dish')}</Tag>}
          {entry.factors?.trendFactor && entry.factors.trendFactor !== 1 && (
            <p className="mt-1 flex items-center gap-1 text-sm font-semibold">{entry.factors.trendFactor > 1 ? <TrendingUp size={15} aria-hidden /> : <TrendingDown size={15} aria-hidden />}{entry.factors.trendFactor > 1 ? t('Customers increasing') : t('Customers decreasing')} ({entry.factors.trendFactor > 1 ? '+' : ''}{Math.round((entry.factors.trendFactor - 1) * 100)}%)</p>
          )}
          {basedOn.length > 0 && (
            <details className="mt-1 text-sm">
              <summary className="cursor-pointer text-green underline decoration-dotted">{t('How this forecast was made')}</summary>
              <ul className="mt-1 text-ink-soft">{basedOn.map((b) => <li key={b.date}>{dayShort(b.date)}: {t('sold {n}', { n: b.sold })}{b.soldOut ? ` (${t('sold out')})` : ''} · {b.used ? t('weight {w}', { w: b.weight }) : t('left out')}</li>)}</ul>
              {entry.factors && (
                <ul className="mt-1 text-ink-soft">
                  {entry.estimated && <li>{entry.note}</li>}
                  {entry.factors.season && <li>{entry.factors.dayType === 'WEEKEND' ? t('Weekend') : t('Weekday')}{entry.factors.weekendVsWeekday ? ` (${t('weekends sell {p}% of weekdays', { p: Math.round(entry.factors.weekendVsWeekday * 100) })})` : ''} · {t('season')}: {t(entry.factors.season.toLowerCase())}{entry.factors.seasonFactor !== 1 ? ` (x${entry.factors.seasonFactor})` : ''}</li>}
                  {entry.factors.bakeryBlend != null && <li>{t('Bakery: blended with the last 7 days ({n})', { n: entry.factors.bakeryBlend })}</li>}
                  {(entry.factors.exceptions ?? []).map((x) => <li key={x.label}>{x.label}: {x.upliftPercent > 0 ? '+' : ''}{x.upliftPercent}% ({x.source})</li>)}
                  {entry.factors.trendFactor && entry.factors.trendFactor !== 1 && <li>{t('Trend: last 2 weeks against the 2 before (x{n})', { n: entry.factors.trendFactor })}</li>}
                  {entry.factors.upliftLimited && <li>{t('Special-day increases limited to a realistic range')}</li>}
                  {entry.baseForecast != null && entry.baseForecast !== entry.walkIn && <li>{t('Normal day forecast: {n}', { n: entry.baseForecast })}</li>}
                  {entry.booked > 0 && <li>{t('Walk-in {walkIn} + booked {booked}', { walkIn: entry.walkIn, booked: entry.booked })}</li>}
                </ul>
              )}
            </details>
          )}
        </div>
        <div className="bg-green-soft/60 border-line/60 rounded-[var(--radius-lg)] border px-3.5 py-3 max-md:flex max-md:items-baseline max-md:gap-3">
          <p className="font-display text-3xl leading-none font-bold tabular-nums">{record ? record.forecastShown ?? '-' : forecast ?? '-'}</p>
          <p className="text-sm text-ink-soft md:mt-1">{record ? t('forecast shown') : t('forecast')}</p>
          {!record && entry.booked > 0 && <p className="text-sm font-semibold">{t('incl. {n} booked', { n: entry.booked })}</p>}
        </div>
        <div className="min-w-0">
          {!record && canPlan && (
            <form onSubmit={ask} noValidate className="flex flex-wrap items-end gap-2">
              <Field label={t('Your plan (servings)')} error={problem} className="w-full max-w-44"><Input type="number" min={0} inputMode="numeric" value={planned} onChange={(e) => setPlanned(e.target.value)} /></Field>
              <Button type="submit">{t('Save plan')}</Button>
            </form>
          )}
          {!record && canPlan && below >= 10 && <p className="mt-2 text-sm text-warn">{t('{p}% below the forecast: you may run out. A little below is fine; you can add an extra batch on the day.', { p: below })}</p>}
          {!record && entry.stockouts?.count >= 2 && (
            <Notice tone="sand" className="mt-2" title={t('This dish often sells out')}>{t('Sold out on {count} of the last {of} days like this one. The forecast already adds an estimate of the customers you could not serve', { count: entry.stockouts.count, of: entry.stockouts.of })}{entry.stockouts.recordedMissed ? '' : `. ${t('When you run out, enter how many customers you turned away to make it accurate')}`}.</Notice>
          )}
          {!record && entry.unusualDays?.length > 0 && (
            <Notice tone="sand" className="mt-2" title={t('Unusual day left out')}>
              {entry.unusualDays.map((u) => (
                <span key={u.date} className="block">{dateOnly(u.date)}: {t('sold {sold} instead of about {typical}.', { sold: u.sold, typical: u.typical })} <button type="button" className="link cursor-pointer" onClick={() => onMarkDay(u.date)}>{t('Say what happened')}</button></span>
              ))}
            </Notice>
          )}
          {!record && !canPlan && <p className="text-ink-soft">{t('No plan was saved for this day, so there is nothing to record.')}</p>}
          {record && (
            <>
              <p className="flex items-center gap-1.5 font-semibold"><Lock size={14} aria-hidden />{t('Planned {n} servings (locked)', { n: record.planned })}</p>
              {record.extraServings > 0 && <p className="mt-1 text-sm font-semibold">{t('+ {extra} extra cooked on the day ({total} in all)', { extra: record.extraServings, total: record.plannedWithExtra })}</p>}
              {record.warning && (
                <Notice tone={record.warning.level === 'HIGH' ? 'warn' : 'sand'} className="mt-2" title={record.warning.level === 'HIGH' ? t('High surplus warning') : t('A little above the forecast')}>{record.warning.message}</Notice>
              )}
              {record.shortageWarning && (
                <Notice tone={record.shortageWarning.level === 'HIGH' ? 'warn' : 'sand'} className="mt-2" title={record.shortageWarning.level === 'HIGH' ? t('You may run out') : t('A little below the forecast')}>{record.shortageWarning.message}</Notice>
              )}
              {record.forecastEstimated && <p className="mt-1 text-sm text-ink-soft">{t('The forecast was an estimate (new dish), so no prevention credit is counted for this day.')}</p>}
              {record.prepared !== null && (
                <Facts className="mt-3 !grid-cols-3 !gap-x-4" items={[
                  [t('Prepared'), record.prepared], [t('Sold'), record.sold], [t('Wasted'), record.wasted], [t('Waste ratio'), record.wasteRatio === null ? null : percent(record.wasteRatio, 1)],
                  [t('Prevented'), record.prevented > 0 ? <Tag tone="good">{t('{n} servings', { n: record.prevented })}</Tag> : 0], [t('Reason'), record.wasteReason],
                ]} />
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                {canAddExtra && record.prepared === null && <Button variant="quiet" size="sm" onClick={() => setDialog('extra')}><Plus size={14} aria-hidden />{t('Cooked more')}</Button>}
                {canRecord && <Button variant="quiet" size="sm" onClick={() => setDialog('actuals')}>{record.prepared === null ? t('Enter what happened') : t('Correct the figures')}</Button>}
              </div>
            </>
          )}
          {!record && note && <p className="mt-2 text-sm text-ink-soft">{note}</p>}
        </div>
      </div>
      <ConfirmDialog open={dialog === 'plan'} onClose={() => setDialog(null)} title={t('Lock this plan?')} confirmLabel={t('Lock plan of {n}', { n: planned })} pending={!!pending}
        onConfirm={() => run(() => foodApi.savePlan({ foodItemId: foodItem.id, date: day, planned: Number(planned) }), { success: (r) => (r.record.warning?.level === 'HIGH' ? t('Plan saved. Check the surplus warning.') : t('Plan saved.')), onDone: reload })}>
        {t('{name} on {date}: {n} servings', { name: foodItem.name, date: dateOnly(day), n: planned })}{forecast !== null && ` ${t('against a forecast of {n}', { n: forecast })}`}. {t('A saved plan cannot be changed. This keeps the prevented-food count honest. If more customers come, record an extra batch on the day.')}
      </ConfirmDialog>
      {dialog === 'extra' && <ExtraBatchForm item={foodItem} day={day} onClose={() => setDialog(null)} onDone={reload} />}
      {dialog === 'actuals' && <ActualsForm item={foodItem} record={record} day={day} onClose={() => setDialog(null)} onDone={reload} />}
    </li>
  );
}

export default function Planner() {
  const t = useT();
  useTitle(t('Daily planner'));
  const { user } = useAuth();
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const [markDate, setMarkDate] = useState(null);
  const day = pkDate(offset);
  const query = useApi(() => foodApi.forecast(day), [day], { enabled: user.verified });
  const days = Array.from({ length: 10 }, (_, i) => i - 2);

  return (
    <>
      <PageHeader icon={CalendarCheck} title={t('Daily planner')} description={t("The forecast is a weighted average of what sold on the same weekday in the last four weeks, adjusted for growth or decline, sold-out days, busy days (Father's Day, Eid, Ramadan, good weather...), weekends, the season, bookings and, for bakery items, the last week. Plan, cook, then record what happened.")}
        actions={user.verified && <Button variant="quiet" onClick={() => setAdding(true)}><Plus size={16} aria-hidden />{t('Add menu item')}</Button>} />
      <VerificationNotice />
      {user.verified && (
        <>
          <div role="group" aria-label={t('Day')} className="stagger mb-5 flex gap-2 overflow-x-auto px-0.5 pt-0.5 pb-2">
            {days.map((o) => {
              const value = pkDate(o);
              const weekday = new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
              return (
                <button key={o} type="button" aria-pressed={offset === o} onClick={() => setOffset(o)} className={cx('min-w-[5rem] shrink-0 cursor-pointer rounded-[var(--radius-lg)] border px-3 py-2.5 text-center transition-[background-color,border-color,box-shadow,transform] duration-200', offset === o ? 'border-green bg-green text-cream shadow-[var(--shadow-lift)]' : 'border-line bg-[var(--color-surface)] shadow-[var(--shadow-card)] hover:-translate-y-0.5 hover:border-green/40', o < 0 && offset !== o && 'opacity-80')}>
                  <span className="block text-xs font-semibold">{o === 0 ? t('Today') : t(weekday)}</span>
                  <span className="block font-bold">{dayShort(value)}</span>
                </button>
              );
            })}
          </div>
          {query.data?.exceptions?.length > 0 && <Notice tone="sand" className="mb-4" title={t('A busy day')}>{query.data.exceptions.map((x) => x.label).join(', ')}: {t('the forecast expects more (or fewer) customers.')}</Notice>}
          {query.data?.bookings?.length > 0 && <Notice tone="info" className="mb-4" title={t('Bookings this day')}>{query.data.bookings.map((b) => `${b.label} (${t('{n} guests', { n: b.guests })})`).join(', ')}: {t('included in the forecasts below.')}</Notice>}
          <Async query={query} loadingLabel={t('Loading forecast')}>
            {(data) => (data.items.length === 0 ? (
              <EmptyState icon={ChefHat} title={t('No menu items yet')} action={<Button onClick={() => setAdding(true)}>{t('Add your first dish')}</Button>}>{t('Forecasts are made per dish.')}</EmptyState>
            ) : (
              <Board title={offset === 0 ? t('Your dishes today') : t('Your dishes on {date}', { date: dateOnly(day) })} description={t('{n} dishes', { n: data.items.length })} icon={ChefHat} pad={false}>
                <ul className="divide-y divide-line">{data.items.map((e) => <ItemRow key={`${day}-${e.foodItem.id}`} entry={e} day={day} offset={offset} reload={query.reload} onMarkDay={setMarkDate} />)}</ul>
              </Board>
            ))}
          </Async>
          {adding && <NewMenuItem onClose={() => setAdding(false)} onDone={query.reload} />}
          <div className="mt-6 grid gap-5">
            <Bookings items={query.data?.items ?? []} onChange={query.reload} />
            <BusyDays onChange={query.reload} prefillDate={markDate} />
          </div>
        </>
      )}
    </>
  );
}

/** Exception days (item 55): days with more (or fewer) customers; the forecast learns from them. */
function BusyDays({ onChange, prefillDate }) {
  const t = useT();
  const query = useApi(() => foodApi.exceptions({ from: pkDate(-30), to: pkDate(60) }), []);
  const [f, setF] = useState({ date: pkDate(0), kind: 'GOOD_WEATHER', label: '', upliftPercent: '' });
  const nameField = useRef(null);
  const panel = useRef(null);
  // "Say what happened" on an unusual day: fill in its date and jump here
  useEffect(() => {
    if (!prefillDate) return;
    setF((v) => ({ ...v, date: prefillDate, kind: 'LOCAL_EVENT' }));
    panel.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setTimeout(() => nameField.current?.focus(), 300);
  }, [prefillDate]);
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const reload = async () => { await query.reload(); await onChange?.(); };
  const add = (e) => {
    e.preventDefault();
    if (f.label.trim().length < 2) return setError({ message: t("Name the day, e.g. Father's Day or Sunny Sunday") });
    setError(null);
    const body = { date: f.date, kind: f.kind, label: f.label.trim(), ...(f.upliftPercent !== '' ? { upliftPercent: Number(f.upliftPercent) } : {}) };
    return run(() => foodApi.addException(body), { success: t('Day recorded. The forecast takes it into account.'), onDone: async () => { setF((v) => ({ ...v, label: '', upliftPercent: '' })); await reload(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Board title={t('Busy and quiet days')} icon={Sun} tone="clay">
      <span ref={panel} />
      <p className="text-ink-soft mb-4 text-sm">{t("Record days when you had (or expect) more or fewer customers. They are left out of normal days and teach the forecast what such a day does. Special days like Father's Day and Eid are already included.")}</p>
      <Async query={query}>
        {(data) => (data.exceptions.length === 0 ? <p className="text-ink-soft bg-sand mb-5 rounded-[var(--radius-lg)] px-4 py-3 text-sm">{t('None in the last 30 or next 60 days.')}</p> : (
          <ul className="border-line divide-line mb-5 divide-y rounded-[var(--radius-lg)] border px-4">
            {data.exceptions.map((x) => (
              <li key={`${x.date}-${x.kind}-${x.label}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><strong>{dateOnly(x.date)}</strong> · {x.label} <span className="text-ink-soft">({t(EXCEPTION_KIND_LABEL[x.kind] ?? x.kind)}{x.upliftPercent != null ? `, ${x.upliftPercent > 0 ? '+' : ''}${x.upliftPercent}%` : ''}{x.builtIn ? `, ${t('built in')}` : x.allRestaurants ? `, ${t('all restaurants')}` : ''})</span></span>
                {!x.builtIn && !x.allRestaurants && <Button variant="quiet" size="sm" onClick={() => run(() => foodApi.removeException(x.id), { success: t('Removed.'), onDone: reload })}>{t('Remove')}</Button>}
              </li>
            ))}
          </ul>
        ))}
      </Async>
      <form onSubmit={add} noValidate className="grid gap-3 sm:grid-cols-2 sm:items-end lg:grid-cols-[9rem_12rem_minmax(0,1fr)_7rem_auto]">
        <Field label={t('Date')}><Input type="date" value={f.date} onChange={(e) => setF((v) => ({ ...v, date: e.target.value }))} /></Field>
        <Field label={t('Kind')}><Select value={f.kind} onChange={(e) => setF((v) => ({ ...v, kind: e.target.value }))} options={Object.entries(EXCEPTION_KIND_LABEL).map(([k, v]) => [k, t(v)])} /></Field>
        <Field label={t('Name')}><Input ref={nameField} value={f.label} onChange={(e) => setF((v) => ({ ...v, label: e.target.value }))} maxLength={80} placeholder={t('e.g. Cricket final')} /></Field>
        <Field label={t('Change %')} optional><Input type="number" min={-90} max={500} value={f.upliftPercent} onChange={(e) => setF((v) => ({ ...v, upliftPercent: e.target.value }))} placeholder="+20" /></Field>
        <Button type="submit" loading={!!pending}>{t('Add day')}</Button>
      </form>
      <div className="mt-2"><FormError error={error} /></div>
    </Board>
  );
}

/** Known groups (an office lunch, a family party): added on top of the walk-in forecast. */
export function Bookings({ items, onChange }) {
  const t = useT();
  const query = useApi(() => foodApi.bookings({ from: pkDate(0), to: pkDate(60) }), []);
  const empty = { date: pkDate(1), guests: '', label: '', dishes: [] };
  const [f, setF] = useState(empty);
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const reload = async () => { await query.reload(); await onChange?.(); };
  const setDish = (i, patch) => setF((v) => ({ ...v, dishes: v.dishes.map((d, j) => (j === i ? { ...d, ...patch } : d)) }));
  const add = (e) => {
    e.preventDefault();
    const guests = Number(f.guests);
    if (!Number.isInteger(guests) || guests < 1) return setError({ message: t('Enter the number of guests') });
    if (f.label.trim().length < 2) return setError({ message: t('Name the booking, e.g. Office lunch') });
    const dishes = f.dishes.filter((d) => d.foodItemId && d.servings !== '');
    if (dishes.some((d) => !Number.isInteger(Number(d.servings)) || Number(d.servings) < 1)) return setError({ message: t('Servings per dish: whole numbers from 1') });
    if (new Set(dishes.map((d) => d.foodItemId)).size !== dishes.length) return setError({ message: t('List each dish once') });
    setError(null);
    const body = { date: f.date, guests, label: f.label.trim(), ...(dishes.length ? { items: dishes.map((d) => ({ foodItemId: Number(d.foodItemId), servings: Number(d.servings) })) } : {}) };
    return run(() => foodApi.addBooking(body), { success: (r) => r.note ?? t('Booking added. The forecast for that day includes it.'), onDone: async () => { setF(empty); await reload(); }, onError: (err) => { setError(err); return true; } });
  };
  const dishName = (id) => items.find((i) => i.foodItem.id === id)?.foodItem.name ?? t('Dish #{id}', { id });
  return (
    <Board title={t('Bookings')} icon={CalendarPlus} tone="blue">
      <p className="text-ink-soft mb-4 text-sm">{t('Groups you already know about. They are added on top of the normal forecast, and later they are not mistaken for walk-in customers. Without dishes, the guests are spread over your menu by what usually sells.')}</p>
      <Async query={query}>
        {(data) => (data.bookings.length === 0 ? <p className="text-ink-soft bg-sand mb-5 rounded-[var(--radius-lg)] px-4 py-3 text-sm">{t('No bookings in the next 60 days.')}</p> : (
          <ul className="border-line divide-line mb-5 divide-y rounded-[var(--radius-lg)] border px-4">
            {data.bookings.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span><strong>{dateOnly(b.date)}</strong> · {b.label} · {t('{n} guests', { n: b.guests })}{b.items.length ? <span className="text-ink-soft"> ({b.items.map((x) => `${dishName(x.foodItemId)} ${x.servings}`).join(', ')})</span> : ''}</span>
                <Button variant="quiet" size="sm" onClick={() => run(() => foodApi.removeBooking(b.id), { success: t('Booking removed.'), onDone: reload })}>{t('Remove')}</Button>
              </li>
            ))}
          </ul>
        ))}
      </Async>
      <form onSubmit={add} noValidate className="grid gap-3">
        <div className="grid gap-3 sm:grid-cols-[9rem_7rem_minmax(0,1fr)] sm:items-end">
          <Field label={t('Date')}><Input type="date" min={pkDate(0)} max={pkDate(60)} value={f.date} onChange={(e) => setF((v) => ({ ...v, date: e.target.value }))} /></Field>
          <Field label={t('Guests')}><Input type="number" min={1} max={5000} inputMode="numeric" value={f.guests} onChange={(e) => setF((v) => ({ ...v, guests: e.target.value }))} /></Field>
          <Field label={t('Name')}><Input value={f.label} onChange={(e) => setF((v) => ({ ...v, label: e.target.value }))} maxLength={80} placeholder={t('e.g. Office lunch, family dinner')} /></Field>
        </div>
        {f.dishes.map((d, i) => (
          <div key={i} className="pop-in grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end">
            <Field label={t('Dish {n}', { n: i + 1 })}><Select value={d.foodItemId} onChange={(e) => setDish(i, { foodItemId: e.target.value })} placeholder={t('Choose a dish')} options={items.map((x) => [String(x.foodItem.id), x.foodItem.name])} /></Field>
            <Field label={t('Servings')}><Input type="number" min={1} inputMode="numeric" value={d.servings} onChange={(e) => setDish(i, { servings: e.target.value })} /></Field>
            <Button variant="quiet" size="sm" onClick={() => setF((v) => ({ ...v, dishes: v.dishes.filter((_, j) => j !== i) }))}>{t('Remove')}</Button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {items.length > 0 && f.dishes.length < items.length && <Button variant="quiet" size="sm" onClick={() => setF((v) => ({ ...v, dishes: [...v.dishes, { foodItemId: '', servings: '' }] }))}><Plus size={14} aria-hidden />{t('Add a dish (optional)')}</Button>}
          <Button type="submit" loading={!!pending} className="ml-auto">{t('Add booking')}</Button>
        </div>
      </form>
      <div className="mt-2"><FormError error={error} /></div>
    </Board>
  );
}
