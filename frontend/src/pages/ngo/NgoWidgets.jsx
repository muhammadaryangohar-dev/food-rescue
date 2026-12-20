// Small pieces of the NGO dashboard: live arrival time, request progress, rider pay summary.
import { Navigation, Wallet } from 'lucide-react';
import { riderApi, taskApi } from '../../api/index.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { num } from '../../lib/format.js';
import { Skeleton, Tag, cx } from '../../components/ui/index.jsx';
import { Avatar, Board, BoardEmpty, BoardLink } from '../../components/ui/dashboard.jsx';

/** How often a live arrival time is asked again, and for how many deliveries at most per screen. */
export const ETA_POLL_MS = 20_000;
export const MAX_LIVE_ETAS = 3;

/** A delivery a rider is driving right now (only those have a live position to measure from). */
export const hasLiveRider = (task) => task.collectorType === 'VOLUNTEER' && ['CLAIMED', 'PICKED_UP'].includes(task.status);

/**
 * "Arriving in about 12 min": GET /tasks/:id/route every 20 seconds. The route gives the rider's
 * road time to the next stop; before pickup, the restaurant-to-NGO leg is added on top.
 */
export function LiveEta({ taskId }) {
  const t = useT();
  const query = useApi(() => taskApi.route(taskId), [taskId], { poll: ETA_POLL_MS });
  if (query.loading) return <Skeleton className="h-6 w-44 !rounded-full" />;
  const route = query.data;
  if (!route?.available) return null;
  const leg = route.approach;
  if (!leg) return <Tag tone="neutral" icon={Navigation}>{t('Live location not shared right now')}</Tag>;
  const toUs = leg.to === 'DROPOFF';
  const minutes = toUs ? leg.minutes : (leg.minutes ?? 0) + (route.stops?.minutes ?? 0);
  return (
    <span className="fade-in inline-flex items-center gap-1.5" aria-live="polite">
      <span className="relative flex size-2.5" aria-hidden>
        <span className="bg-green absolute inline-flex size-full animate-ping rounded-full opacity-50" />
        <span className="bg-green relative inline-flex size-2.5 rounded-full" />
      </span>
      <Tag tone={toUs ? 'active' : 'info'} icon={false}>
        {toUs
          ? t('Arriving in about {n} min · {km} km away', { n: minutes, km: leg.km })
          : t('Collecting the food · with you in about {n} min', { n: minutes })}
      </Tag>
    </span>
  );
}

/** A thin bar for "how much of this request is delivered or on its way". */
export function MiniProgress({ request }) {
  const t = useT();
  const q = request.quantities;
  const total = request.requestedQuantity || 1;
  const delivered = Math.min(100, (q.delivered / total) * 100);
  const coming = Math.min(100 - delivered, (q.inProgress / total) * 100);
  return (
    <div className="min-w-28">
      <div className="bg-sand flex h-1.5 overflow-hidden rounded-full" role="img" aria-label={t('{d} delivered and {c} coming of {n}', { d: q.delivered, c: q.inProgress, n: request.requestedQuantity })}>
        <span className="bg-green steps-bar" style={{ width: `${delivered}%` }} />
        <span className="bg-clay steps-bar" style={{ width: `${coming}%` }} />
      </div>
      <p className="text-ink-soft mt-1 text-[0.75rem] tabular-nums">{t('{p}% found', { p: Math.round(delivered + coming) })}</p>
    </div>
  );
}

/** What the NGO still owes its Food Riders, by rider (GET /riders/organisation/payouts?paid=false). */
export function RiderPayBoard({ query }) {
  const t = useT();
  return (
    <Board title={t('Rider pay')} description={t('Rides delivered but not paid yet')} icon={Wallet} tone="clay" pad={false} action={<BoardLink to="/ngo/payouts">{t('Pay riders')}</BoardLink>}>
      {query.loading ? (
        <div className="grid gap-2 p-5" role="status"><span className="sr-only">{t('Loading rides')}…</span><Skeleton className="h-8 w-1/2" /><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-4/5" /></div>
      ) : query.error && !query.data ? (
        <BoardEmpty icon={Wallet} title={t('Rider pay could not be loaded')}>{query.error.message}</BoardEmpty>
      ) : query.data && (() => {
        const { unpaidRs, rides } = query.data;
        if (!rides.length) return <BoardEmpty icon={Wallet} title={t('All riders are paid')}>{t('Each completed ride appears here with its fare, worked out from the distance.')}</BoardEmpty>;
        const byRider = new Map();
        for (const r of rides) {
          const key = r.rider?.name ?? '-';
          const row = byRider.get(key) ?? { name: key, rs: 0, rides: 0 };
          row.rs += r.fareRs;
          row.rides += 1;
          byRider.set(key, row);
        }
        const top = [...byRider.values()].sort((a, b) => b.rs - a.rs);
        return (
          <div className="fade-in">
            <div className="px-5 pt-4 pb-3">
              <p className="font-display text-[1.7rem] leading-none font-semibold tabular-nums">Rs {num(unpaidRs)}</p>
              <p className="text-ink-soft mt-1 text-[0.8rem]">{t('for {n} ride(s) by {r} rider(s)', { n: rides.length, r: byRider.size })}</p>
            </div>
            <ul className="divide-line border-line divide-y border-t">
              {top.slice(0, 3).map((r) => (
                <li key={r.name} className="flex items-center justify-between gap-3 px-5 py-2.5 text-[0.88rem]">
                  <span className="flex min-w-0 items-center gap-2.5"><Avatar name={r.name} size="sm" /><span className="truncate font-semibold">{r.name}</span></span>
                  <span className="text-ink-soft shrink-0 tabular-nums">{t('{n} ride(s)', { n: r.rides })} · <span className="text-ink font-semibold">Rs {num(r.rs)}</span></span>
                </li>
              ))}
            </ul>
            {top.length > 3 && <p className="text-ink-soft border-line border-t px-5 py-2 text-[0.8rem]">{t('and {n} more', { n: top.length - 3 })}</p>}
          </div>
        );
      })()}
    </Board>
  );
}

/** Loads the unpaid rides once (no polling: pay changes only when the NGO marks rides paid). */
export const useUnpaidRides = () => useApi(() => riderApi.payouts(false), []);

/** Rank badge for the donors list: the first three get the orange accent. */
export function RankBadge({ rank }) {
  return (
    <span className={cx('font-display grid size-8 shrink-0 place-items-center rounded-full text-[0.85rem] font-semibold', rank <= 3 ? 'bg-clay-soft text-clay-ink' : 'bg-sand text-ink-soft')} aria-hidden>{rank}</span>
  );
}
