// Impact (GET /api/impact/summary) and, for NGOs and admins, fairness (GET /api/fairness).
import { useState } from 'react';
import { insightApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { NGO_TYPE_LABEL, ORG_TYPE_LABEL } from '../../lib/constants.js';
import { dayShort, num, percent } from '../../lib/format.js';
import { Async, DataTable, EmptyState, Figures, PageHeader, Panel, Section, Status, Tabs } from '../../components/ui/index.jsx';
import ChartPanel, { SERIES } from '../../components/domain/Chart.jsx';

export function ImpactReport({ scope, days, interval, showPrevented, ngoMine }) {
  const query = useApi(() => insightApi.impact({ scope, days, interval }), [scope, days, interval]);
  return (
    <Async query={query} loadingLabel="Working out impact">
      {(data) => {
        const t = data.totals;
        return (
          <>
            <Figures className="mb-5" items={[
              { label: 'Rescued', value: num(t.rescued), note: `servings · ${num(t.deliveries)} verified deliveries` },
              showPrevented && { label: 'Prevented', value: num(t.prevented), note: 'servings not over-cooked (self-reported)' },
              { label: 'Lost', value: num(t.lost), note: `${num(t.lostBreakdown.expiredUnclaimed)} expired · ${num(t.lostBreakdown.lostInTransit)} on the way` },
              !ngoMine && { label: 'Rescue rate', value: percent(t.rescueRate), note: `of ${num(t.listed)} servings listed` },
              showPrevented && { label: 'Waste ratio', value: percent(t.wasteRatio, 1), note: 'of prepared restaurant food' },
            ]} />
            <ChartPanel title={interval === 'week' ? 'Week by week' : 'Day by day'} data={data.trend} xKey="period" formatX={dayShort} series={[SERIES.rescued, ...(showPrevented ? [SERIES.prevented] : []), SERIES.lost]} />
            {t.shortfallAtPickup > 0 && <p className="mt-3 text-sm text-ink-soft">Shortfall at pickup (donor handed over less than offered): {num(t.shortfallAtPickup)} servings. It is not counted as lost.</p>}
            <div className="mt-6 grid items-start gap-5 lg:grid-cols-2">
              {data.topDonors.length > 0 && scope === 'all' && (
                <Section title="Top donors" className="!mb-0">
                  <DataTable rows={data.topDonors} rowKey={(r) => r.donor} columns={[
                    { header: 'Donor', cell: (r) => r.donor }, { header: 'Type', cell: (r) => ORG_TYPE_LABEL[r.type] }, { header: 'Servings', align: 'right', cell: (r) => num(r.servings) },
                  ]} />
                </Section>
              )}
              {data.byNgoType.length > 0 && !ngoMine && (
                <Section title="Where it went" className="!mb-0">
                  <DataTable rows={data.byNgoType} rowKey={(r) => r.ngoType} columns={[
                    { header: 'NGO type', cell: (r) => NGO_TYPE_LABEL[r.ngoType] ?? r.ngoType }, { header: 'Servings rescued', align: 'right', cell: (r) => num(r.servings) },
                  ]} />
                </Section>
              )}
            </div>
            <ul className="mt-5 list-disc space-y-1 pl-5 text-sm text-ink-soft">{data.notes.map((n) => <li key={n}>{n}</li>)}</ul>
          </>
        );
      }}
    </Async>
  );
}

export function FairnessView({ ownNgoId }) {
  const [days, setDays] = useState(7);
  const query = useApi(() => insightApi.fairness(days), [days]);
  return (
    <Section title="Fairness between NGOs" description="How food has been shared between verified NGOs. Least served first." actions={<Tabs label="Fairness window" value={days} onChange={setDays} options={[[7, '7 days'], [30, '30 days'], [90, '90 days']]} />}>
      <Async query={query}>
        {(data) => (
          <>
            <Figures className="mb-4" items={[
              { label: 'NGOs served', value: `${data.summary.ngosServed} of ${data.summary.ngos}` },
              { label: 'Servings received', value: num(data.summary.totalReceived) },
              { label: 'Gini coefficient', value: data.summary.gini, note: '0 is perfectly even, 1 is all to one' },
              { label: 'Most received', value: num(data.summary.mostReceived) },
            ]} />
            <p className="mb-3 text-sm text-ink-soft">{data.explanation}</p>
            {data.ngos.length === 0 ? <EmptyState title="No verified NGOs yet" compact /> : (
              <DataTable rows={data.ngos} rowKey={(r) => r.ngoId} caption="Fairness ledger" columns={[
                { header: 'NGO', cell: (r) => (<><span className="font-semibold">{r.name}</span>{r.ngoId === ownNgoId && <span className="ml-2 rounded-sm bg-clay-soft px-1.5 text-xs font-bold text-clay-ink">You</span>}<p className="text-sm text-ink-soft">{r.area}</p></>) },
                { header: 'Received', align: 'right', cell: (r) => num(r.received) },
                { header: 'Share', align: 'right', cell: (r) => `${r.sharePercent}%` },
                { header: 'Per person', align: 'right', cell: (r) => r.servingsPerPerson ?? '-' },
                { header: 'On the way', align: 'right', cell: (r) => num(r.onTheWay) },
                { header: 'Fairness points', align: 'right', cell: (r) => `${r.fairnessPoints} / ${data.summary.fairnessWeight}` },
                { header: 'Reliability', cell: (r) => (r.reliability ? <Status value={r.reliability.level} /> : '-') },
              ]} />
            )}
            <Panel className="mt-4">
              <h3 className="mb-2 font-bold">By type of NGO</h3>
              <dl className="grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
                {data.byType.map((t) => <div key={t.ngoType}><dt className="text-sm text-ink-soft">{NGO_TYPE_LABEL[t.ngoType] ?? t.ngoType} ({t.ngos})</dt><dd className="font-display text-xl font-bold">{num(t.received)}</dd></div>)}
              </dl>
            </Panel>
          </>
        )}
      </Async>
    </Section>
  );
}

export default function Impact() {
  useTitle('Impact');
  const { user } = useAuth();
  const admin = user.role === 'ADMIN';
  const [scope, setScope] = useState(admin ? 'all' : 'mine');
  const [days, setDays] = useState(30);
  const [interval, setIntervalValue] = useState('day');
  const marquee = user.donorType === 'MARQUEE_CATERER';
  const mine = scope === 'mine';
  const description =
    marquee ? 'Your event leftovers that reached NGOs. Marquees cook what each customer books per head, so there is no "prevented" figure for them.'
    : user.role === 'NGO' ? 'Food your organisation has received, and how the platform is doing.'
    : admin ? 'What the whole platform prevented, rescued and lost.'
    : 'What you prevented, what was rescued and what was lost.';

  return (
    <>
      <PageHeader title={admin || user.role === 'NGO' ? 'Impact and fairness' : 'Impact'} description={description} />
      <div className="toolbar">
        {!admin && <Tabs label="Whose impact" value={scope} onChange={setScope} options={[['mine', 'Ours'], ['all', 'Whole platform']]} />}
        <Tabs label="Period" value={days} onChange={setDays} options={[[7, '7 days'], [30, '30 days'], [90, '90 days']]} />
        <Tabs label="Grouping" value={interval} onChange={setIntervalValue} options={[['day', 'Daily'], ['week', 'Weekly']]} />
      </div>
      <div className="mb-10">
        <ImpactReport scope={scope} days={days} interval={interval} showPrevented={!mine || user.donorType === 'RESTAURANT'} ngoMine={mine && user.role === 'NGO'} />
      </div>
      {(admin || user.role === 'NGO') && <FairnessView ownNgoId={user.organisationId} />}
    </>
  );
}
