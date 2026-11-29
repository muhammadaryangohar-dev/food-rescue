// Offer list and offer detail, used by donors, NGOs and admins.
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { allocationApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { dateTime, servings } from '../../lib/format.js';
import { Async, EmptyState, Facts, Notice, PageHeader, Panel, SearchInput, Status, Tabs } from '../../components/ui/index.jsx';
import { OFFER_GROUPS, OfferActions, OfferTable } from '../../components/domain/Offers.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import ReportButton from '../../components/domain/ReportDialog.jsx';
import { Deadline, ScoreBreakdown } from '../../components/domain/Common.jsx';

export function OfferList() {
  const { user } = useAuth();
  const ngo = user.role === 'NGO';
  useTitle(ngo ? 'Offers' : 'NGO offers');
  const query = useApi(() => allocationApi.list(), [], { poll: 30_000 });
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const tab = params.get('tab') ?? 'all';
  return (
    <>
      <PageHeader
        title={ngo ? 'Offers to your organisation' : 'NGO offers on your food'}
        description={ngo ? 'Food matched to your requests. Answer before the offer runs out.' : 'The matching engine offers your food to NGOs that asked for it. The NGO accepts or rejects; you do not need to do anything until pickup.'}
      />
      <Async query={query}>
        {(offers) => {
          const count = (k) => offers.filter((a) => OFFER_GROUPS[k].includes(a.status)).length;
          const needle = search.trim().toLowerCase();
          const rows = offers
            .filter((a) => tab === 'all' || OFFER_GROUPS[tab]?.includes(a.status))
            .filter((a) => !needle || `${a.listing.description} ${a.listing.organisation?.name} ${a.request.ngo.name}`.toLowerCase().includes(needle));
          return (
            <>
              <div className="toolbar justify-between">
                <Tabs value={tab} onChange={(v) => setParams(v === 'all' ? {} : { tab: v }, { replace: true })} options={[
                  ['all', 'All', offers.length],
                  ['waiting', ngo ? 'Needs your answer' : 'Awaiting NGO', count('waiting')],
                  ['active', 'In progress', count('active')],
                  ['delivered', 'Delivered', count('delivered')],
                  ['ended', 'Ended', count('ended')],
                ]} />
                <SearchInput value={search} onChange={setSearch} placeholder="Search food or organisation" />
              </div>
              <OfferTable key={`${tab}${needle}`} offers={rows} base={basePath(user)} show={ngo ? 'ngo' : 'donor'}
                empty={<EmptyState title="No offers here">{ngo ? 'Post a request for the food you need. The matching engine makes offers as food is listed.' : 'Offers appear when an NGO’s request matches food you listed.'}</EmptyState>} />
            </>
          );
        }}
      </Async>
    </>
  );
}

function Timeline({ id }) {
  const query = useApi(() => allocationApi.timeline(id), [id], { poll: 30_000 });
  return (
    <Panel>
      <h2 className="mb-4 text-lg font-bold">Timeline</h2>
      <Async query={query}>
        {(rows) => (
          <ol className="border-l-2 border-sand-deep">
            {rows.map((row) => (
              <li key={row.id} className="relative pb-4 pl-5 last:pb-0">
                <span className="absolute top-1.5 -left-[7px] size-3 rounded-full border-2 border-white bg-green" aria-hidden />
                <p className="font-semibold">{row.reason ?? `${row.entity} ${row.to}`}</p>
                <p className="text-sm text-ink-soft">{dateTime(row.time)} · {row.actor.name} · {row.entity.toLowerCase().replace('_', ' ')} {row.to.toLowerCase().replace('_', ' ')}</p>
              </li>
            ))}
          </ol>
        )}
      </Async>
    </Panel>
  );
}

export function OfferDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = basePath(user);
  useTitle(`Offer #${id}`);
  const query = useApi(() => allocationApi.get(id), [id], { poll: 30_000 });
  const [version, setVersion] = useState(0);
  const changed = async () => { await query.reload(); setVersion((v) => v + 1); };

  return (
    <Async query={query} loadingLabel="Loading offer">
      {(a) => (
        <>
          <PageHeader
            back={[user.role === 'ADMIN' ? '/admin/monitoring?tab=offers' : `${base}/offers`, 'All offers']}
            title={`Offer: ${servings(a.quantity)}`}
            description={a.listing.description}
            actions={<OfferActions allocation={a} role={user.role} onDone={changed} />}
          />
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <Status value={a.status} />
            {a.status === 'PROPOSED' && <span className="text-sm">Answer <Deadline at={a.responseDeadline} /></span>}
          </div>
          <Panel className="mb-5"><JourneyTrail status={a.status} task={a.task} /></Panel>
          {a.decisionReason && <Notice tone="sand" className="mb-5" title="Reason recorded">{a.decisionReason}</Notice>}
          {a.task && a.task.status !== 'CANCELLED' && (
            <Notice className="mb-5" title="A rescue task is open for this offer" action={<Link className="btn btn-primary btn-sm" to={`${base}/tasks/${a.task.id}`}>Open task and codes</Link>}>
              {a.task.collectorType === 'NGO' ? 'The NGO is collecting it.' : a.task.status === 'OPEN' ? 'Waiting for a Food Rider to claim it.' : 'A collector is on it.'}
            </Notice>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
            <div className="grid gap-5">
              <Panel>
                <h2 className="mb-4 text-lg font-bold">Food</h2>
                <Facts items={[
                  ['Category', a.listing.category?.name],
                  ['Donor', a.listing.organisation?.name],
                  ['Event', a.listing.event?.name],
                  ['NGO', `${a.request.ngo.name}, ${a.request.ngo.area}`],
                  ['Pickup area', a.listing.locationHidden ? `${a.listing.area} (address shown after acceptance)` : `${a.listing.address}, ${a.listing.area}`],
                  ['Safe until', dateTime(a.listing.safeUntil)],
                  ['Collection deadline', dateTime(a.listing.collectionDeadline)],
                  ['Pick up by', a.pickupDeadline && dateTime(a.pickupDeadline)],
                  ['NGO needs it by', dateTime(a.request.requiredBy)],
                  ['Servings lost', a.lostQuantity > 0 ? a.lostQuantity : null],
                  ['Handling notes', a.listing.handlingNotes],
                  ['Dietary information', a.listing.dietaryInfo],
                ]} />
                <p className="mt-4 flex flex-wrap gap-4 text-sm">
                  <Link className="link" to={user.role === 'NGO' ? `/ngo/food/${a.listingId}` : `${base}/listings/${a.listingId}`}>View listing</Link>
                  {user.role !== 'DONOR' && <Link className="link" to={`${base}/requests/${a.requestId}`}>View request</Link>}
                </p>
              </Panel>
              {(a.scoreBreakdown || a.explanation) && (
                <Panel>
                  <h2 className="mb-3 text-lg font-bold">Why this match</h2>
                  {a.explanation && <p className="mb-4">{a.explanation}</p>}
                  <ScoreBreakdown breakdown={a.scoreBreakdown} score={a.score} />
                </Panel>
              )}
              <div><ReportButton allocationId={a.id} /></div>
            </div>
            <Timeline key={version} id={a.id} />
          </div>
        </>
      )}
    </Async>
  );
}
