// The restaurant's day: what to hand over now, what to cook, and what is still free.
import { Link } from 'react-router-dom';
import { ChartNoAxesColumn, CircleCheckBig, KeyRound, ListChecks, Plus, ShieldCheck, Soup, Trash2, TrendingDown, UtensilsCrossed, Bike } from 'lucide-react';
import { allocationApi, foodApi, insightApi, listingApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { num, pkDate, dateOnly } from '../../lib/format.js';
import { Async, ButtonLink, Figures, QuantityBar, Tag, Urgency } from '../../components/ui/index.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';
import { VerificationNotice } from '../../components/domain/Common.jsx';
import { PickupBoard, awaitingPickup } from './Handovers.jsx';
import { quantityParts } from './Listings.jsx';

function KitchenToday() {
  const query = useApi(() => foodApi.forecast(pkDate()), []);
  return (
    <Board title="Cooking today" description={query.data ? `${query.data.weekday}, ${dateOnly(query.data.date)}` : 'Forecast from your same-weekday sales'} icon={UtensilsCrossed} pad={false}>
      <Async query={query} loadingLabel="Loading forecast">
        {(data) => (data.items.length === 0 ? (
          <BoardEmpty title="No menu items yet">Add your dishes to start forecasting.</BoardEmpty>
        ) : (
          <ul className="divide-line divide-y">
            {data.items.map((i) => (
              <li key={i.foodItem.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <span className="min-w-0">
                  <span className="block truncate text-[0.95rem] font-bold">{i.foodItem.name}</span>
                  <span className="text-ink-soft text-[0.82rem]">{i.record ? `Planned ${i.record.planned}` : 'No plan yet'}</span>
                  {i.record?.warning?.level === 'HIGH' && <Tag tone="warn" className="ml-2">Surplus warning</Tag>}
                </span>
                <span className="bg-sand min-w-14 rounded-xl px-2.5 py-1.5 text-center"><span className="font-display block text-lg leading-none font-extrabold">{i.forecast ?? '-'}</span><span className="text-ink-soft text-[0.66rem] font-semibold">forecast</span></span>
              </li>
            ))}
          </ul>
        ))}
      </Async>
      <div className="border-line border-t p-3"><Link to="/restaurant/planner" className="btn btn-quiet btn-sm w-full"><TrendingDown size={16} aria-hidden />Open daily planner</Link></div>
    </Board>
  );
}

export default function RestaurantOverview() {
  useTitle('Overview');
  const { user } = useAuth();
  const tasks = useApi(() => taskApi.mine(), [], { poll: 30_000 });
  const listings = useApi(() => listingApi.list({ status: 'OPEN' }), [], { poll: 45_000 });
  const offers = useApi(() => allocationApi.list({ status: 'PROPOSED' }), [], { poll: 45_000 });
  const impact = useApi(() => insightApi.impact({ scope: 'mine', days: 30 }), []);

  return (
    <>
      <Welcome hello={`${greeting()}, ${user.name.split(' ')[0]}`} title="Today in your kitchen" description="Hand over what is accepted, plan what to cook, and list what is left."
        actions={user.verified && <ButtonLink to="/restaurant/listings/new" variant="accent"><Plus size={17} aria-hidden />List surplus food</ButtonLink>} />
      <VerificationNotice />

      {impact.data && (
        <Figures className="mb-5" items={[
          { label: 'Rescued, 30 days', value: num(impact.data.totals.rescued), note: 'servings delivered and verified', icon: CircleCheckBig },
          { label: 'Prevented, 30 days', value: num(impact.data.totals.prevented), note: 'servings not over-cooked', icon: ShieldCheck },
          { label: 'Lost, 30 days', value: num(impact.data.totals.lost), note: 'expired or lost on the way', icon: Trash2 },
          { label: 'Offers waiting', value: offers.data ? offers.data.length : '-', note: 'with NGOs now', icon: ListChecks },
        ]} />
      )}

      <Columns aside={(
        <>
          {user.verified && <KitchenToday />}
          <Shortcuts items={[
            { to: '/restaurant/handovers', icon: KeyRound, label: 'Pickup codes', hint: 'Show a code at handover' },
            { to: '/restaurant/food-summary', icon: ChartNoAxesColumn, label: 'Food summary', hint: 'Waste and sales by dish' },
            { to: '/restaurant/riders', icon: Bike, label: 'Food Riders', hint: 'Applications and your team' },
          ]} />
        </>
      )}>
        <Board title="Ready to hand over" icon={KeyRound} pad={false} action={<BoardLink to="/restaurant/handovers">All pickup codes</BoardLink>}>
          <Async query={tasks}>
            {(all) => {
              const waiting = awaitingPickup(all);
              return waiting.length ? <PickupBoard tasks={waiting.slice(0, 4)} base="/restaurant" /> : <BoardEmpty icon={KeyRound} title="Nothing waiting for pickup">Accepted food shows up here with its pickup code.</BoardEmpty>;
            }}
          </Async>
        </Board>
        <Board title="Open surplus" icon={Soup} pad={false} action={<BoardLink to="/restaurant/listings">All listings</BoardLink>}>
          <Async query={listings}>
            {(open) => (open.length === 0 ? <BoardEmpty icon={Soup} title="No open listings">Listed food appears here until it is all handled or expires.</BoardEmpty> : (
              <ul className="divide-line divide-y">
                {open.slice(0, 5).map((l) => (
                  <li key={l.id} className="px-4 py-3.5 sm:px-5">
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
