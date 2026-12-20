// Rider earnings: what each completed ride paid, what the NGOs still owe, and the fare
// table. The NGO pays the rider per completed delivery, by road distance; FoodRescue only
// records what is owed and when the NGO marks it paid (backend/src/lib/fares.js).
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bike, Building2, ChevronRight, CircleCheck, Clock3, Route as RouteIcon, Sparkles, Trophy, Wallet } from 'lucide-react';
import { riderApi } from '../../api/index.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { date, dayShort, num } from '../../lib/format.js';
import { Async, CountUp, EmptyState, Figures, Pagination, Tabs, Tag, usePages, cx } from '../../components/ui/index.jsx';
import { Avatar, Board } from '../../components/ui/dashboard.jsx';
import ChartPanel, { SERIES } from '../../components/domain/Chart.jsx';
import { BadgeShelf, Title } from './RiderPages.jsx';

const WEEKS = 8;
const DAY = 86_400_000;

/** Monday 00:00 (local time) of the week that holds `d`. */
function weekStart(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}

/** Rupees per week for the last WEEKS weeks, empty weeks included so the line is honest. */
function weeklyRows(rides) {
  const first = weekStart(Date.now() - (WEEKS - 1) * 7 * DAY);
  const rows = Array.from({ length: WEEKS }, (_, i) => ({ week: new Date(first.getTime() + i * 7 * DAY).toISOString(), rs: 0, rides: 0 }));
  for (const r of rides) {
    const i = Math.floor((weekStart(r.deliveredAt).getTime() - first.getTime()) / (7 * DAY));
    if (i >= 0 && i < WEEKS) { rows[i].rs += r.fareRs ?? 0; rows[i].rides += 1; }
  }
  return rows;
}

/** What each NGO has paid and still owes. */
function byNgo(rides) {
  const map = new Map();
  for (const r of rides) {
    const row = map.get(r.ngo) ?? { ngo: r.ngo, paid: 0, owed: 0, rides: 0 };
    row[r.paid ? 'paid' : 'owed'] += r.fareRs ?? 0;
    row.rides += 1;
    map.set(r.ngo, row);
  }
  return [...map.values()].sort((a, b) => b.owed - a.owed || b.paid - a.paid);
}

/** The rewarding part: the total in big numbers on the green banner, and how much is paid. */
function Hero({ data, record }) {
  const t = useT();
  const paid = data.totalRs - data.unpaidRs;
  const pct = data.totalRs ? Math.round((paid / data.totalRs) * 100) : 0;
  return (
    <section className="hero-banner page-enter px-6 py-7 sm:px-8 sm:py-8">
      <span className="hero-dots" aria-hidden />
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-[0.8rem] font-semibold text-white/90"><Sparkles size={15} aria-hidden />{t('Well done')}</p>
          <p className="mt-4 text-sm text-white/75">{t('You have earned')}</p>
          <p className="font-display mt-1 text-[2.6rem] leading-none font-bold tracking-[-0.03em] text-white tabular-nums sm:text-[3.3rem]">Rs <CountUp value={data.totalRs} /></p>
          {record && record.servingsDelivered > 0 && (
            <p className="mt-3 max-w-[48ch] text-white/85">{t('and carried {n} servings of good food to people who needed it.', { n: num(record.servingsDelivered) })}</p>
          )}
        </div>
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-white/12 text-white ring-1 ring-white/20 max-sm:hidden sm:size-16" aria-hidden><Trophy size={28} strokeWidth={1.8} /></span>
      </div>
      <div className="mt-6 rounded-lg bg-white/10 p-4 ring-1 ring-white/15">
        <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <span className="text-white"><span className="font-bold tabular-nums">Rs {num(paid)}</span> <span className="text-white/75">{t('paid')}</span></span>
          <span className="text-white"><span className="text-clay font-bold tabular-nums">Rs {num(data.unpaidRs)}</span> <span className="text-white/75">{t('still to be paid')}</span></span>
        </div>
        <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-white/15" role="img" aria-label={t('{pct}% of your earnings are paid', { pct })}>
          <div className="steps-bar to-clay h-full rounded-full bg-gradient-to-r from-white/90" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </section>
  );
}

function OwedByNgo({ rides }) {
  const t = useT();
  const rows = byNgo(rides);
  return (
    <Board title={t('By NGO')} description={t('Each NGO pays you for the rides it received.')} icon={Building2} tone="blue" pad={false} className="h-full">
      <ul className="divide-line stagger divide-y">
        {rows.map((r) => (
          <li key={r.ngo} className="flex items-center gap-3 px-5 py-3.5">
            <Avatar name={r.ngo} size="sm" square />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{r.ngo}</p>
              <p className="text-ink-soft text-sm">{t('{n} rides · Rs {paid} paid', { n: r.rides, paid: num(r.paid) })}</p>
            </div>
            {r.owed > 0 ? <Tag tone="active" icon={Clock3} className="shrink-0">{t('Owes Rs {rs}', { rs: num(r.owed) })}</Tag> : <Tag tone="good" className="shrink-0">{t('All paid')}</Tag>}
          </li>
        ))}
      </ul>
    </Board>
  );
}

function Rides({ rides }) {
  const t = useT();
  const [show, setShow] = useState('all');
  const shown = useMemo(() => rides.filter((r) => show === 'all' || (show === 'owed' ? !r.paid : r.paid)), [rides, show]);
  const paging = usePages(shown, 8);
  return (
    <section aria-labelledby="rides">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="rides" className="flex items-center gap-2.5 text-[1.15rem]"><span className="icon-chip sm" data-tone="green"><Bike size={16} strokeWidth={2} aria-hidden /></span>{t('Your rides')}</h2>
        <Tabs label={t('Show')} value={show} onChange={(v) => { setShow(v); paging.setPage(1); }} options={[
          ['all', t('All'), rides.length], ['owed', t('To be paid'), rides.filter((r) => !r.paid).length], ['paid', t('Paid'), rides.filter((r) => r.paid).length],
        ]} />
      </div>
      {shown.length === 0 ? <EmptyState compact icon={CircleCheck} title={show === 'owed' ? t('Nothing waiting to be paid') : t('No paid rides yet')} /> : (
        <>
          <ul key={`${show}-${paging.page}`} className="stagger grid gap-3 xl:grid-cols-2">
            {paging.slice.map((r) => (
              <li key={r.taskId} className="min-w-0">
                <Link to={`/rider/tasks/${r.taskId}`} className="panel flex h-full items-center gap-3 p-4">
                  <span className="icon-chip" data-tone={r.paid ? 'green' : 'clay'}>{r.paid ? <CircleCheck size={19} strokeWidth={2} aria-hidden /> : <Bike size={19} strokeWidth={2} aria-hidden />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{r.from} → {r.ngo}</span>
                    <span className="text-ink-soft block text-sm">
                      {date(r.deliveredAt)}{r.distanceKm != null && ` · ${num(r.distanceKm)} km`} · {t('{n} servings', { n: num(r.servings) })}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={cx('font-display block text-lg leading-tight font-bold tabular-nums', r.paid ? 'text-green' : 'text-clay-ink')}>Rs {num(r.fareRs)}</span>
                    {r.paid ? <Tag tone="good" className="mt-1">{t('Paid')}</Tag> : <Tag tone="active" icon={Clock3} className="mt-1">{t('To be paid')}</Tag>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          {paging.pages > 1 && <div className="panel mt-3 overflow-hidden"><Pagination {...paging} onChange={paging.setPage} /></div>}
        </>
      )}
    </section>
  );
}

function FareTable({ rows }) {
  const t = useT();
  return (
    <Board title={t('How pay is worked out')} description={t('Your NGO pays you for every completed delivery, by road distance. No delivery, no pay.')} icon={RouteIcon} className="h-full">
      <ul className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {rows.map((x) => (
          <li key={x.fromKm} className="border-line bg-sand rounded-lg border p-3 text-center transition-transform duration-200 hover:-translate-y-0.5">
            <p className="text-ink-soft text-[0.8rem] font-semibold">{x.toKm ? t('{from} to {to} km', { from: x.fromKm, to: x.toKm }) : t('Over {from} km', { from: x.fromKm })}</p>
            <p className="font-display text-green mt-1 text-xl font-bold tabular-nums">Rs {num(x.rs)}</p>
            {x.perExtraKm && <p className="text-ink-soft text-xs">{t('+ Rs {rs} for each extra km', { rs: x.perExtraKm })}</p>}
          </li>
        ))}
      </ul>
    </Board>
  );
}

export default function Earnings() {
  const t = useT();
  useTitle(t('Earnings'));
  const query = useApi(() => riderApi.earnings(), []);
  const record = useApi(() => riderApi.myRecord(), []);
  const totalKm = (rides) => Math.round(rides.reduce((s, r) => s + (r.distanceKm ?? 0), 0) * 10) / 10;
  const formatWeek = (v) => t('Week of {date}', { date: dayShort(v) });

  return (
    <>
      <Title icon={Wallet} description={t('Every ride you complete is paid by the NGO that received the food.')}>{t('Earnings')}</Title>
      <Async query={query} loadingLabel={t('Loading your earnings')}>
        {(data) => (data.rides.length === 0 ? (
          <div className="stagger grid gap-4">
            <EmptyState icon={Wallet} title={t('Your first ride is waiting')}
              tips={[
                t('Claim a task, collect the food and deliver it to the NGO.'),
                t('When the NGO confirms the delivery, the fare is added here.'),
                t('The NGO pays you and marks the ride as paid.'),
              ]}
              action={<Link to="/rider/available" className="btn btn-primary btn-lg">{t('Find tasks')}</Link>} />
            <FareTable rows={data.fareTable} />
          </div>
        ) : (
          <div className="grid gap-5">
            <Hero data={data} record={record.data} />
            <Figures items={[
              { label: t('Rides'), value: num(data.rides.length), icon: Bike },
              { label: t('Kilometres'), value: num(totalKm(data.rides)), icon: RouteIcon },
              { label: t('Paid (Rs)'), value: num(data.totalRs - data.unpaidRs), icon: CircleCheck },
              { label: t('To be paid (Rs)'), value: num(data.unpaidRs), icon: Clock3, tone: data.unpaidRs > 0 ? 'warn' : undefined },
            ]} />
            <div className="grid items-stretch gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
              <div className="min-w-0">
                <ChartPanel title={t('Earnings per week')} unit={t('rupees')} data={weeklyRows(data.rides)} xKey="week" formatX={formatWeek}
                  series={[{ ...SERIES.rescued, key: 'rs', name: t('Rupees earned') }]} />
              </div>
              <OwedByNgo rides={data.rides} />
            </div>
            <Rides rides={data.rides} />
            <div className="grid items-stretch gap-5 lg:grid-cols-2">
              {record.data && (
                <Board title={t('Your highlights')} icon={Sparkles} tone="clay" className="h-full"
                  description={record.data.onTimeRate === null
                    ? t('{n} deliveries so far. Keep going!', { n: num(record.data.deliveries) })
                    : t('{n} deliveries, {pct}% on time. Keep going!', { n: num(record.data.deliveries), pct: record.data.onTimeRate })}>
                  <BadgeShelf badges={record.data.badges} />
                  <Link to="/rider/record" className="link mt-4 inline-flex min-h-12 items-center gap-1 text-sm">{t('My record')}<ChevronRight size={15} aria-hidden /></Link>
                </Board>
              )}
              <FareTable rows={data.fareTable} />
            </div>
          </div>
        ))}
      </Async>
    </>
  );
}
