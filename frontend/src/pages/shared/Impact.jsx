// Impact (GET /api/impact/summary) and, for NGOs and admins, fairness (GET /api/fairness).
import { useState } from 'react';
import { Award, CircleCheckBig, Gauge, HandHeart, Info, Layers, Percent, Scale, ShieldCheck, Trash2, Trophy, UsersRound } from 'lucide-react';
import { insightApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { NGO_TYPE_LABEL, ORG_TYPE_LABEL } from '../../lib/constants.js';
import { dayShort, num, percent } from '../../lib/format.js';
import { Async, Button, DataTable, EmptyState, Figures, PageHeader, Status, Tabs, Tag } from '../../components/ui/index.jsx';
import { Board } from '../../components/ui/dashboard.jsx';
import ChartPanel, { SERIES } from '../../components/domain/Chart.jsx';
import { RankBadge } from '../ngo/NgoWidgets.jsx';
import { SectionTitle } from '../ngo/NgoKit.jsx';

/** The donors who gave the most, as a ranked list with a bar for each (so generous kitchens are seen). */
function TopDonors({ rows }) {
  const t = useT();
  const most = Math.max(1, ...rows.map((r) => r.servings));
  return (
    <Board title={t('Top donors')} description={t('The kitchens that gave the most food in this period')} icon={Trophy} tone="clay" pad={false}>
      <ol className="divide-line stagger divide-y">
        {rows.map((r, i) => (
          <li key={r.donor} className="flex items-center gap-3 px-5 py-2">
            <RankBadge rank={i + 1} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <span className="truncate font-semibold" title={r.donor}>{r.donor}</span>
                <span className="font-display shrink-0 font-semibold tabular-nums">{num(r.servings)}</span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="bg-sand h-1.5 flex-1 overflow-hidden rounded-full"><span className="bg-green steps-bar block h-full rounded-full" style={{ width: `${(r.servings / most) * 100}%` }} /></span>
                <span className="text-ink-soft shrink-0 text-[0.75rem]">{t(ORG_TYPE_LABEL[r.type] ?? r.type)}</span>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </Board>
  );
}

/** Where the rescued food went, by type of NGO, with a bar for each. */
function WhereItWent({ rows }) {
  const t = useT();
  const most = Math.max(1, ...rows.map((r) => r.servings));
  const total = rows.reduce((n, r) => n + r.servings, 0);
  return (
    <Board title={t('Where it went')} description={t('{n} servings rescued, by type of NGO', { n: num(total) })} icon={Layers} tone="blue">
      <ul className="stagger space-y-5">
        {rows.map((r) => (
          <li key={r.ngoType}>
            <div className="flex items-baseline justify-between gap-3 text-[0.9rem]">
              <span className="font-semibold">{t(NGO_TYPE_LABEL[r.ngoType] ?? r.ngoType)}</span>
              <span className="font-display font-semibold tabular-nums">{num(r.servings)} <span className="text-ink-soft font-sans text-[0.75rem] font-normal">{Math.round((r.servings / total) * 100)}%</span></span>
            </div>
            <span className="bg-sand mt-1.5 block h-1.5 overflow-hidden rounded-full"><span className="bg-green steps-bar block h-full rounded-full" style={{ width: `${(r.servings / most) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
    </Board>
  );
}

export function ImpactReport({ scope, days, interval, showPrevented, ngoMine }) {
  const t = useT();
  const query = useApi(() => insightApi.impact({ scope, days, interval }), [scope, days, interval]);
  return (
    <Async query={query} loadingLabel={t('Working out impact')}>
      {(data) => {
        const x = data.totals;
        const nothing = !x.rescued && !x.lost && !x.listed && !x.prevented;
        return (
          <>
            <Figures className="mb-5" items={[
              { label: ngoMine ? t('Received') : t('Rescued'), value: num(x.rescued), note: t('servings · {n} verified deliveries', { n: num(x.deliveries) }), icon: CircleCheckBig, chip: 'green' },
              showPrevented && { label: t('Prevented'), value: num(x.prevented), note: t('servings not over-cooked (self-reported)'), icon: ShieldCheck, chip: 'blue' },
              { label: t('Lost'), value: num(x.lost), note: t('{a} expired · {b} on the way', { a: num(x.lostBreakdown.expiredUnclaimed), b: num(x.lostBreakdown.lostInTransit) }), icon: Trash2, chip: x.lost > 0 ? 'clay' : 'violet', tone: x.lost > 0 ? 'warn' : undefined },
              !ngoMine && { label: t('Rescue rate'), value: percent(x.rescueRate), note: t('of {n} servings listed', { n: num(x.listed) }), icon: Gauge, chip: 'violet' },
              showPrevented && { label: t('Waste ratio'), value: percent(x.wasteRatio, 1), note: t('of prepared restaurant food'), icon: Percent, chip: 'clay' },
            ]} />
            {nothing ? (
              <EmptyState icon={HandHeart} title={t('No activity in this period yet')}
                tips={[t('Try a longer period, such as 90 days.'), ngoMine ? t('Post a request so matching can find food for you.') : t('List surplus food and accept handovers: delivered servings count here.')]} />
            ) : (
              <ChartPanel title={interval === 'week' ? t('Week by week') : t('Day by day')} unit={t('servings')} data={data.trend} xKey="period" formatX={dayShort}
                series={[{ ...SERIES.rescued, name: t(SERIES.rescued.name) }, ...(showPrevented ? [{ ...SERIES.prevented, name: t(SERIES.prevented.name) }] : []), { ...SERIES.lost, name: t(SERIES.lost.name) }]} />
            )}
            <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
              {data.topDonors.length > 0 && scope === 'all' && <TopDonors rows={data.topDonors} />}
              <div className="grid gap-5">
                {data.byNgoType.length > 0 && !ngoMine && <WhereItWent rows={data.byNgoType} />}
                {(data.notes.length > 0 || x.shortfallAtPickup > 0) && (
                  <Board title={t('Good to know')} icon={Info} tone="blue">
                    <ul className="text-ink-soft space-y-2 text-[0.86rem] leading-relaxed">
                      {x.shortfallAtPickup > 0 && <li>{t('Shortfall at pickup (donor handed over less than offered): {n} servings. It is not counted as lost.', { n: num(x.shortfallAtPickup) })}</li>}
                      {data.notes.filter((n) => !n.startsWith('Shortfall at pickup')).map((n) => <li key={n}>{n}</li>)}
                    </ul>
                  </Board>
                )}
              </div>
            </div>
          </>
        );
      }}
    </Async>
  );
}

export function FairnessView({ ownNgoId }) {
  const t = useT();
  const [days, setDays] = useState(7);
  const [all, setAll] = useState(false);
  const query = useApi(() => insightApi.fairness(days), [days]);
  return (
    <SectionTitle icon={Scale} tone="violet" title={t('Fairness between NGOs')} description={t('How food has been shared between verified NGOs. Least served first.')} actions={<Tabs label={t('Fairness window')} value={days} onChange={setDays} options={[[7, t('7 days')], [30, t('30 days')], [90, t('90 days')]]} />}>
      <Async query={query} loadingLabel={t('Loading')}>
        {(data) => (
          <>
            <Figures className="mb-4" items={[
              { label: t('NGOs served'), value: t('{a} of {b}', { a: data.summary.ngosServed, b: data.summary.ngos }), icon: UsersRound, chip: 'blue' },
              { label: t('Servings received'), value: num(data.summary.totalReceived), icon: HandHeart, chip: 'green' },
              { label: t('Gini coefficient'), value: data.summary.gini, note: t('0 is perfectly even, 1 is all to one'), icon: Gauge, chip: 'violet' },
              { label: t('Most received'), value: num(data.summary.mostReceived), icon: Award, chip: 'clay' },
            ]} />
            <p className="text-ink-soft mb-4 max-w-[80ch] text-sm">{data.explanation}</p>
            {data.ngos.length === 0 ? <EmptyState title={t('No verified NGOs yet')} compact /> : (
              <><DataTable rows={all ? data.ngos : data.ngos.slice(0, 10)} rowKey={(r) => r.ngoId} caption={t('Fairness ledger')} columns={[
                { header: t('NGO'), cell: (r) => (<><span className="font-semibold">{r.name}</span>{r.ngoId === ownNgoId && <Tag tone="active" icon={false} className="ml-2">{t('You')}</Tag>}<p className="text-sm text-ink-soft">{r.area}</p></>) },
                { header: t('Received'), align: 'right', cell: (r) => num(r.received) },
                { header: t('Share'), align: 'right', cell: (r) => `${r.sharePercent}%` },
                { header: t('Per person'), align: 'right', cell: (r) => r.servingsPerPerson ?? '-' },
                { header: t('On the way'), align: 'right', cell: (r) => num(r.onTheWay) },
                { header: t('Fairness points'), align: 'right', cell: (r) => `${r.fairnessPoints} / ${data.summary.fairnessWeight}` },
                { header: t('Reliability'), cell: (r) => (r.reliability ? <Status value={r.reliability.level} /> : '-') },
              ]} />
              {data.ngos.length > 10 && <p className="mt-3 text-center"><Button variant="quiet" size="sm" onClick={() => setAll((v) => !v)}>{all ? t('Show fewer') : t('Show all {n} NGOs', { n: data.ngos.length })}</Button></p>}</>
            )}
            <Board className="mt-5" title={t('By type of NGO')} icon={Layers} tone="blue">
              <dl className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {data.byType.map((x) => <div key={x.ngoType} className="bg-sand min-w-0 rounded-xl px-3.5 py-3"><dt className="text-ink-soft truncate text-[0.8rem] font-semibold">{t(NGO_TYPE_LABEL[x.ngoType] ?? x.ngoType)} ({x.ngos})</dt><dd className="font-display mt-1 text-xl font-bold tabular-nums">{num(x.received)}</dd></div>)}
              </dl>
            </Board>
          </>
        )}
      </Async>
    </SectionTitle>
  );
}

export default function Impact() {
  useTitle('Impact');
  const t = useT();
  const { user } = useAuth();
  const admin = user.role === 'ADMIN';
  const [scope, setScope] = useState(admin ? 'all' : 'mine');
  const [days, setDays] = useState(30);
  const [interval, setIntervalValue] = useState('day');
  const marquee = user.donorType === 'MARQUEE_CATERER';
  const mine = scope === 'mine';
  const description =
    marquee ? t('Your event leftovers that reached NGOs. Marquees cook what each customer books per head, so there is no "prevented" figure for them.')
    : user.role === 'NGO' ? t('Food your organisation has received, and how the platform is doing.')
    : admin ? t('What the whole platform prevented, rescued and lost.')
    : t('What you prevented, what was rescued and what was lost.');

  return (
    <>
      <PageHeader icon={HandHeart} title={admin || user.role === 'NGO' ? t('Impact and fairness') : t('Impact')} description={description}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {!admin && <Tabs label={t('Whose impact')} value={scope} onChange={setScope} options={[['mine', t('Ours')], ['all', t('Whole platform')]]} />}
            <Tabs label={t('Period')} value={days} onChange={setDays} options={[[7, t('7 days')], [30, t('30 days')], [90, t('90 days')]]} />
            <Tabs label={t('Grouping')} value={interval} onChange={setIntervalValue} options={[['day', t('Daily')], ['week', t('Weekly')]]} />
          </div>
        )} />
      <div className="mb-6">
        <ImpactReport scope={scope} days={days} interval={interval} showPrevented={!mine || user.donorType === 'RESTAURANT'} ngoMine={mine && user.role === 'NGO'} />
      </div>
      {(admin || user.role === 'NGO') && <FairnessView ownNgoId={user.organisationId} />}
    </>
  );
}
