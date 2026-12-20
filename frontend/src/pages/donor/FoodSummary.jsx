// Restaurant analytics: GET /food/summary and /food/records.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChartNoAxesColumn, ChefHat, HandHeart, Percent, ShieldCheck, Trash2 } from 'lucide-react';
import { foodApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { dateOnly, dayShort, num, percent, pkDate } from '../../lib/format.js';
import { Async, DataTable, EmptyState, Figures, PageHeader, Tabs, Tag } from '../../components/ui/index.jsx';
import ChartPanel, { SERIES } from '../../components/domain/Chart.jsx';
import { VerificationNotice } from '../../components/domain/Common.jsx';
import { SectionTitle } from './DonorKit.jsx';

/** The three weekly lines a restaurant cares about: waste left after donations, donated, prevented. */
export const weekSeries = (t) => [
  { key: 'netWasted', name: t('Wasted (after donations)'), color: SERIES.lost.color, dash: SERIES.lost.dash },
  { key: 'donated', name: t('Donated'), color: SERIES.rescued.color },
  { key: 'prevented', name: t('Prevented'), color: SERIES.prevented.color, dash: SERIES.prevented.dash },
];

/** Week-by-week chart of the food summary's weekly rows. */
export function WeeklyFoodChart({ weekly, title }) {
  const t = useT();
  return <ChartPanel title={title ?? t('Week by week')} unit={t('servings')} data={weekly} xKey="weekStarting" formatX={(v) => t('Week of {day}', { day: dayShort(v) })} series={weekSeries(t)} />;
}

export default function FoodSummary() {
  useTitle('Food summary');
  const t = useT();
  const { user } = useAuth();
  const [days, setDays] = useState(28);
  const summary = useApi(() => foodApi.summary(days), [days], { enabled: user.verified });
  const records = useApi(() => foodApi.records({ from: pkDate(-(days - 1)), to: pkDate() }), [days], { enabled: user.verified });

  return (
    <>
      <PageHeader icon={ChartNoAxesColumn} title={t('Food summary')} description={t('What you planned, cooked, sold and wasted. Donated food is taken off waste before the waste ratio is worked out.')} />
      <VerificationNotice />
      {user.verified && (
        <>
          <div className="toolbar">
            <Tabs label={t('Period')} value={days} onChange={setDays} options={[[7, t('7 days')], [28, t('28 days')], [90, t('90 days')]]} />
            <p className="toolbar-end text-ink-soft text-[0.83rem]">{t('Last {n} days, Pakistan time', { n: days })}</p>
          </div>
          <Async query={summary} loadingLabel={t('Adding up your records')}>
            {(s) => (s.totals.days === 0 ? (
              <EmptyState icon={ChartNoAxesColumn} title={t('No food records in this period')} action={<Link className="btn btn-primary" to="/restaurant/planner">{t('Open daily planner')}</Link>}
                tips={[t('Save a plan for each dish in the daily planner before you cook.'), t('At the end of the day, enter what you prepared, sold and had left.'), t('After two weeks of records the forecast and these figures become reliable.')]}>
                {t('Save a plan in the daily planner, then enter what happened.')}
              </EmptyState>
            ) : (
              <>
                <Figures className="mb-6" items={[
                  { label: t('Prepared'), value: num(s.totals.prepared), note: t('planned {n}', { n: num(s.totals.planned) }), icon: ChefHat, chip: 'green' },
                  { label: t('Sold'), value: num(s.totals.sold), note: t('servings sold'), icon: HandHeart, chip: 'blue' },
                  { label: t('Wasted'), value: num(s.totals.netWasted), note: t('{left} left over, {donated} donated', { left: num(s.totals.wasted), donated: num(s.totals.donated) }), icon: Trash2, chip: s.totals.netWasted > 0 ? 'red' : 'clay', tone: s.totals.netWasted > 0 ? 'warn' : undefined },
                  { label: t('Waste ratio'), value: percent(s.totals.wasteRatio, 1), note: t('after donations'), icon: Percent, chip: 'clay' },
                  { label: t('Prevented'), value: num(s.totals.prevented), note: t('self-reported indicator'), icon: ShieldCheck, chip: 'violet' },
                ]} />
                <section className="mb-6"><WeeklyFoodChart weekly={s.weekly} /></section>
                <section className="mb-6">
                  <SectionTitle icon={ChefHat} title={t('By dish')} description={t('Most wasted first. Donations are not traced to a single dish, so these figures are before donations.')} />
                  <DataTable rows={s.perItem} rowKey={(r) => r.foodItem.id} columns={[
                    { header: t('Dish'), cell: (r) => <span className="font-semibold">{r.foodItem.name}</span> },
                    { header: t('Planned'), align: 'right', cell: (r) => num(r.planned) },
                    { header: t('Prepared'), align: 'right', cell: (r) => num(r.prepared) },
                    { header: t('Sold'), align: 'right', cell: (r) => num(r.sold) },
                    { header: t('Left over'), align: 'right', cell: (r) => num(r.wasted) },
                    { header: t('Waste ratio'), align: 'right', cell: (r) => <WasteRatio ratio={r.wasteRatio} /> },
                    { header: t('Prevented'), align: 'right', cell: (r) => num(r.prevented) },
                  ]} />
                </section>
              </>
            ))}
          </Async>
          {records.data?.length > 0 && (
            <section className="fade-in mb-6">
              <SectionTitle icon={CalendarDays} tone="blue" title={t('Daily records')} description={t('Every dish, day by day')} />
              <DataTable key={days} rows={records.data} pageSize={15} columns={[
                { header: t('Day'), cell: (r) => dateOnly(r.date) },
                { header: t('Dish'), cell: (r) => r.foodItem.name },
                { header: t('Planned'), align: 'right', cell: (r) => r.planned },
                { header: t('Forecast'), align: 'right', cell: (r) => r.forecastShown ?? '-' },
                { header: t('Prepared'), align: 'right', cell: (r) => r.prepared ?? '-' },
                { header: t('Sold'), align: 'right', cell: (r) => r.sold ?? '-' },
                { header: t('Wasted'), align: 'right', cell: (r) => r.wasted ?? '-' },
                { header: t('Notes'), cell: (r) => (<span className="flex flex-wrap items-center gap-1.5">{r.warning?.level === 'HIGH' && <Tag tone="warn">{t('High warning')}</Tag>}{r.soldOut && <Tag icon={false}>{t('Sold out')}</Tag>}{r.wasteReason}</span>) },
              ]} />
            </section>
          )}
        </>
      )}
    </>
  );
}

/** A waste ratio with a colour cue above 10 % (the text still carries the number). */
function WasteRatio({ ratio }) {
  if (ratio === null || ratio === undefined) return '-';
  return <span className={ratio > 0.1 ? 'text-clay-ink font-semibold' : undefined}>{percent(ratio, 1)}</span>;
}
