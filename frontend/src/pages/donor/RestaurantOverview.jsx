// The restaurant's day: how much to cook, what to hand over now, and what is still free.
import { Link } from 'react-router-dom';
import {
  CalendarCheck, ChartNoAxesColumn, ChefHat, CircleCheckBig, HandHeart, KeyRound, Lightbulb, ListChecks, Plus, ShieldCheck, Soup, Trash2, TrendingDown, TrendingUp, Truck, UsersRound,
} from 'lucide-react';
import { allocationApi, foodApi, insightApi, listingApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { num, pkDate, dateOnly } from '../../lib/format.js';
import { Async, ButtonLink, EmptyState, Figures, Notice, QuantityBar, Skeleton, Tag, Urgency, cx } from '../../components/ui/index.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';
import { VerificationNotice } from '../../components/domain/Common.jsx';
import { HeroStats } from './DonorKit.jsx';
import { PickupBoard, awaitingPickup } from './Handovers.jsx';
import { quantityParts } from './Listings.jsx';
import { WeeklyFoodChart } from './FoodSummary.jsx';

/** Trend from the forecast: the last two weeks against the two before (1 = no change). */
function Trend({ factor }) {
  const t = useT();
  if (!factor || factor === 1) return null;
  const up = factor > 1;
  const pct = Math.round((factor - 1) * 100);
  if (pct === 0) return null;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={cx('inline-flex items-center gap-1 text-[0.78rem] font-semibold', up ? 'text-green' : 'text-clay-ink')}>
      <Icon size={14} aria-hidden />{up ? t('Customers up {n}%', { n: pct }) : t('Customers down {n}%', { n: Math.abs(pct) })}
    </span>
  );
}

/** One dish of today's forecast: the number to cook and anything to watch for. */
function DishCard({ item }) {
  const t = useT();
  const { foodItem, forecast, record, booked } = item;
  const highSurplus = record?.warning?.level === 'HIGH';
  const shortage = record?.shortageWarning?.level === 'HIGH';
  return (
    <li className={cx('panel panel-link flex flex-col gap-3 p-4', (highSurplus || shortage) && 'border-clay/50')}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="icon-chip sm" data-tone={highSurplus || shortage ? 'clay' : 'green'}><ChefHat size={15} strokeWidth={2} aria-hidden /></span>
          <div className="min-w-0">
            <h3 className="truncate text-[0.98rem]" title={foodItem.name}>{foodItem.name}</h3>
            {foodItem.category && <p className="text-ink-soft truncate text-[0.78rem]">{foodItem.category}</p>}
          </div>
        </div>
        <Trend factor={item.factors?.trendFactor} />
      </div>
      <div className="bg-green-soft/60 border-line/60 flex items-end justify-between gap-3 rounded-[var(--radius-lg)] border px-3.5 py-3">
        <div>
          <p className="text-ink-soft text-[0.74rem] font-semibold">{t('Cook about')}</p>
          <p className="font-display text-[1.9rem] leading-none font-semibold tabular-nums">{forecast ?? '-'}</p>
          <p className="text-ink-soft mt-1 text-[0.74rem]">{forecast === null ? t('No forecast yet') : t('servings')}</p>
        </div>
        {record ? (
          <p className="text-right text-[0.8rem]"><span className="text-ink-soft block">{t('You planned')}</span><span className="font-display text-lg font-semibold tabular-nums">{record.planned}</span></p>
        ) : (
          <Link to="/restaurant/planner" className="text-green hover:text-green-deep text-[0.8rem] font-semibold">{t('Plan it')}</Link>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-1.5">
        {record ? <Tag tone="info" icon={CalendarCheck}>{t('Planned')}</Tag> : <Tag tone="neutral" icon={false}>{t('Not planned yet')}</Tag>}
        {highSurplus && <Tag tone="warn">{t('Surplus warning')}</Tag>}
        {shortage && <Tag tone="warn">{t('May run out')}</Tag>}
        {booked > 0 && <Tag tone="active" icon={UsersRound}>{t('{n} booked', { n: booked })}</Tag>}
        {item.estimated && <Tag tone="neutral" icon={false}>{t('Estimate (new dish)')}</Tag>}
        {item.stockouts?.count > 0 && <Tag tone="neutral" icon={false}>{t('Often sells out')}</Tag>}
      </div>
    </li>
  );
}

function ForecastSkeleton() {
  const t = useT();
  return (
    <div className="grid gap-3 p-5 sm:grid-cols-2 xl:grid-cols-3" role="status" aria-live="polite">
      <span className="sr-only">{t('Loading forecast')}…</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="panel grid gap-3 p-4" style={{ opacity: 1 - i * 0.2 }}>
          <Skeleton className="h-4 w-3/5" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-4 w-2/5" />
        </div>
      ))}
    </div>
  );
}

/** Today's forecast per dish, with one clear "cook this much" line on top. */
function CookToday() {
  const t = useT();
  const query = useApi(() => foodApi.forecast(pkDate()), []);
  const data = query.data;
  return (
    <Board title={t('Cook this much today')} description={data ? `${t(data.weekday)}, ${dateOnly(data.date)}` : t('Forecast from your same-weekday sales')}
      icon={ChefHat} action={<BoardLink to="/restaurant/planner">{t('Open daily planner')}</BoardLink>} pad={false}>
      {query.loading ? <ForecastSkeleton /> : (
        <Async query={query} loadingLabel={t('Loading forecast')}>
          {(d) => {
            if (d.items.length === 0) {
              return (
                <div className="p-5">
                  <EmptyState compact icon={ChefHat} title={t('No menu items yet')} action={<Link className="btn btn-primary btn-sm" to="/restaurant/planner">{t('Add your dishes')}</Link>}
                    tips={[t('Add the dishes you cook every day in the daily planner.'), t('Enter what you sold each evening: the forecast learns from it.'), t('After two weeks of the same weekday the forecast becomes reliable.')]}>
                    {t('Add your dishes to start forecasting.')}
                  </EmptyState>
                </div>
              );
            }
            const withForecast = d.items.filter((i) => i.forecast !== null);
            const total = withForecast.reduce((s, i) => s + i.forecast, 0);
            const unplanned = d.items.filter((i) => !i.record).length;
            const sorted = [...d.items].sort((a, b) => Number(!!a.record) - Number(!!b.record) || (b.forecast ?? 0) - (a.forecast ?? 0));
            return (
              <div className="grid gap-4 p-5">
                <Notice tone="info" title={t('Cook about {n} servings in total today', { n: num(total) })}
                  action={unplanned > 0 && <Link className="btn btn-primary btn-sm" to="/restaurant/planner">{t('Plan today')}</Link>}>
                  <span className="flex items-start gap-1.5"><Lightbulb size={15} className="mt-1 shrink-0" aria-hidden />
                    {unplanned > 0
                      ? t('{n} of {all} dishes have no plan yet. Cooking close to the forecast is what earns your Prevented servings.', { n: unplanned, all: d.items.length })
                      : t('Every dish has a plan. If more customers come, add an extra batch in the planner.')}
                  </span>
                </Notice>
                {d.exceptions?.length > 0 && <Notice tone="sand" title={t('A busy day')}>{t('{days}: the forecast expects more (or fewer) customers.', { days: d.exceptions.map((x) => x.label).join(', ') })}</Notice>}
                {d.bookings?.length > 0 && (
                  <Notice tone="sand" title={t('Bookings today')}>
                    {d.bookings.map((b) => t('{label} ({n} guests)', { label: b.label, n: b.guests })).join(', ')}. {t('They are already in the numbers below.')}
                  </Notice>
                )}
                <ul className="stagger grid auto-rows-fr gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {sorted.slice(0, 9).map((i) => <DishCard key={i.foodItem.id} item={i} />)}
                </ul>
                {sorted.length > 9 && <p className="text-ink-soft text-sm">{t('{n} more dishes in the daily planner.', { n: sorted.length - 9 })}</p>}
              </div>
            );
          }}
        </Async>
      )}
    </Board>
  );
}

/** Four weeks of waste, donations and prevented food. */
function WeeklyBoard() {
  const t = useT();
  const query = useApi(() => foodApi.summary(28), []);
  return (
    <Async query={query} loadingLabel={t('Adding up your records')}>
      {(s) => (s.totals.days === 0 ? null : (
        <div>
          <WeeklyFoodChart weekly={s.weekly} title={t('Waste, donations and prevented food: last 4 weeks')} />
          <p className="mt-2 px-1 text-right text-[0.83rem]"><BoardLink to="/restaurant/food-summary">{t('See the full food summary')}</BoardLink></p>
        </div>
      ))}
    </Async>
  );
}

export default function RestaurantOverview() {
  useTitle('Overview');
  const t = useT();
  const { user } = useAuth();
  const tasks = useApi(() => taskApi.mine(), [], { poll: 30_000 });
  const listings = useApi(() => listingApi.list({ status: 'OPEN' }), [], { poll: 45_000 });
  const offers = useApi(() => allocationApi.list({ status: 'PROPOSED' }), [], { poll: 45_000 });
  const impact = useApi(() => insightApi.impact({ scope: 'mine', days: 30 }), []);
  const readyCount = tasks.data ? awaitingPickup(tasks.data).length : '-';

  return (
    <>
      <Welcome hello={`${t(greeting())}, ${user.name.split(' ')[0]}`} title={t('Today in your kitchen')} description={t('Cook what the forecast says, hand over what is accepted, and list what is left.')}
        actions={user.verified && (
          <>
            <ButtonLink to="/restaurant/planner" variant="quiet"><CalendarCheck size={17} aria-hidden />{t('Plan today')}</ButtonLink>
            <ButtonLink to="/restaurant/listings/new" variant="accent"><Plus size={17} aria-hidden />{t('List surplus food')}</ButtonLink>
          </>
        )}>
        <HeroStats items={[
          { label: t('Open listings'), value: listings.data ? listings.data.length : '-', icon: Soup },
          { label: t('Offers waiting'), value: offers.data ? offers.data.length : '-', icon: ListChecks },
          { label: t('Ready to hand over'), value: readyCount, icon: KeyRound },
          impact.data && { label: t('Rescued, 30 days'), value: num(impact.data.totals.rescued), icon: HandHeart },
        ]} />
      </Welcome>
      <VerificationNotice />

      {impact.loading ? <Skeleton className="mb-6 h-[6.5rem] w-full !rounded-[var(--radius-lg)]" /> : impact.data && (
        <Figures className="mb-6" items={[
          { label: t('Rescued, 30 days'), value: num(impact.data.totals.rescued), note: t('servings delivered and verified'), icon: CircleCheckBig, chip: 'green' },
          { label: t('Prevented, 30 days'), value: num(impact.data.totals.prevented), note: t('servings not over-cooked'), icon: ShieldCheck, chip: 'blue' },
          { label: t('Deliveries, 30 days'), value: num(impact.data.totals.deliveries ?? 0), note: t('verified handovers to NGOs'), icon: Truck, chip: 'violet' },
          { label: t('Lost, 30 days'), value: num(impact.data.totals.lost), note: t('expired or lost on the way'), icon: Trash2, chip: impact.data.totals.lost > 0 ? 'red' : 'clay', tone: impact.data.totals.lost > 0 ? 'warn' : undefined },
        ]} />
      )}

      <Columns aside={(
        <>
          <Shortcuts title={t('Quick actions')} items={[
            { to: '/restaurant/planner', icon: CalendarCheck, label: t('Plan today'), hint: t('Forecast, plan and actual figures') },
            user.verified && { to: '/restaurant/listings/new', icon: Plus, label: t('List surplus food'), hint: t('NGOs are matched within minutes') },
            { to: '/restaurant/handovers', icon: KeyRound, label: t('Handovers'), hint: t('Enter the rider\'s pickup code') },
            { to: '/restaurant/food-summary', icon: ChartNoAxesColumn, label: t('Food summary'), hint: t('Waste and sales by dish') },
          ]} />
          <Board title={t('Ready to hand over')} icon={KeyRound} tone="clay" pad={false} action={<BoardLink to="/restaurant/handovers">{t('All handovers')}</BoardLink>}>
            <Async query={tasks}>
              {(all) => {
                const waiting = awaitingPickup(all);
                return waiting.length ? <PickupBoard tasks={waiting.slice(0, 4)} base="/restaurant" /> : <BoardEmpty icon={KeyRound} title={t('Nothing waiting for pickup')}>{t('Accepted food shows up here. The rider shows you a code when they arrive.')}</BoardEmpty>;
              }}
            </Async>
          </Board>
        </>
      )}>
        {user.verified && <CookToday />}
        {user.verified && <WeeklyBoard />}
        <Board title={t('Open surplus')} description={t('Food still waiting for an NGO')} icon={Soup} tone="clay" pad={false} action={<BoardLink to="/restaurant/listings">{t('All listings')}</BoardLink>}>
          <Async query={listings}>
            {(open) => (open.length === 0 ? (
              <BoardEmpty icon={Soup} title={t('No open listings')}>{t('Cooked too much? List it while it is fresh: matching offers it to a nearby NGO.')}</BoardEmpty>
            ) : (
              <ul className="divide-line stagger divide-y">
                {open.slice(0, 5).map((l) => (
                  <li key={l.id} className="hover:bg-green-soft/40 px-4 py-3.5 transition-colors sm:px-5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <Link className="link" to={`/restaurant/listings/${l.id}`}>{l.description}</Link>
                      <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} />
                    </div>
                    <QuantityBar label={l.description} total={l.quantities.confirmed} parts={quantityParts(l.quantities)} />
                  </li>
                ))}
              </ul>
            ))}
          </Async>
        </Board>
      </Columns>
    </>
  );
}
