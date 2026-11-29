// Restaurant analytics: GET /food/summary and /food/records.
import { useState } from 'react';
import { foodApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { dateOnly, dayShort, num, percent, pkDate } from '../../lib/format.js';
import { Async, DataTable, EmptyState, Figures, PageHeader, Section, Tabs, Tag } from '../../components/ui/index.jsx';
import ChartPanel, { SERIES } from '../../components/domain/Chart.jsx';
import { VerificationNotice } from '../../components/domain/Common.jsx';

const WEEK_SERIES = [
  { key: 'netWasted', name: 'Wasted (after donations)', color: SERIES.lost.color, dash: SERIES.lost.dash },
  { key: 'donated', name: 'Donated', color: SERIES.rescued.color },
  { key: 'prevented', name: 'Prevented', color: SERIES.prevented.color, dash: SERIES.prevented.dash },
];

export default function FoodSummary() {
  useTitle('Food summary');
  const { user } = useAuth();
  const [days, setDays] = useState(28);
  const summary = useApi(() => foodApi.summary(days), [days], { enabled: user.verified });
  const records = useApi(() => foodApi.records({ from: pkDate(-(days - 1)), to: pkDate() }), [days], { enabled: user.verified });

  return (
    <>
      <PageHeader title="Food summary" description="What you planned, cooked, sold and wasted. Donated food is taken off waste before the waste ratio is worked out." />
      <VerificationNotice />
      {user.verified && (
        <>
          <div className="mb-4"><Tabs label="Period" value={days} onChange={setDays} options={[[7, '7 days'], [28, '28 days'], [90, '90 days']]} /></div>
          <Async query={summary} loadingLabel="Adding up your records">
            {(s) => (s.totals.days === 0 ? <EmptyState title="No food records in this period">Save a plan in the daily planner, then enter what happened.</EmptyState> : (
              <>
                <Figures className="mb-5" items={[
                  { label: 'Prepared', value: num(s.totals.prepared), note: `planned ${num(s.totals.planned)}` },
                  { label: 'Sold', value: num(s.totals.sold) },
                  { label: 'Wasted', value: num(s.totals.netWasted), note: `${num(s.totals.wasted)} left over, ${num(s.totals.donated)} donated` },
                  { label: 'Waste ratio', value: percent(s.totals.wasteRatio, 1) },
                  { label: 'Prevented', value: num(s.totals.prevented), note: 'self-reported indicator' },
                ]} />
                <Section><ChartPanel title="Week by week" data={s.weekly} xKey="weekStarting" formatX={(v) => `Week of ${dayShort(v)}`} series={WEEK_SERIES} /></Section>
                <Section title="By dish" description="Most wasted first. Donations are not traced to a single dish, so these figures are before donations.">
                  <DataTable rows={s.perItem} rowKey={(r) => r.foodItem.id} columns={[
                    { header: 'Dish', cell: (r) => <span className="font-semibold">{r.foodItem.name}</span> },
                    { header: 'Planned', align: 'right', cell: (r) => num(r.planned) },
                    { header: 'Prepared', align: 'right', cell: (r) => num(r.prepared) },
                    { header: 'Sold', align: 'right', cell: (r) => num(r.sold) },
                    { header: 'Left over', align: 'right', cell: (r) => num(r.wasted) },
                    { header: 'Waste ratio', align: 'right', cell: (r) => percent(r.wasteRatio, 1) },
                    { header: 'Prevented', align: 'right', cell: (r) => num(r.prevented) },
                  ]} />
                </Section>
              </>
            ))}
          </Async>
          {records.data?.length > 0 && (
            <Section title="Daily records">
              <DataTable key={days} rows={records.data} pageSize={15} columns={[
                { header: 'Day', cell: (r) => dateOnly(r.date) },
                { header: 'Dish', cell: (r) => r.foodItem.name },
                { header: 'Planned', align: 'right', cell: (r) => r.planned },
                { header: 'Forecast', align: 'right', cell: (r) => r.forecastShown ?? '-' },
                { header: 'Prepared', align: 'right', cell: (r) => r.prepared ?? '-' },
                { header: 'Sold', align: 'right', cell: (r) => r.sold ?? '-' },
                { header: 'Wasted', align: 'right', cell: (r) => r.wasted ?? '-' },
                { header: 'Notes', cell: (r) => (<>{r.warning?.level === 'HIGH' && <Tag tone="warn">High warning</Tag>} {r.soldOut && <Tag icon={false}>Sold out</Tag>} {r.wasteReason}</>) },
              ]} />
            </Section>
          )}
        </>
      )}
    </>
  );
}
