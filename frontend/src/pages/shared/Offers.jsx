// Offer list and offer detail, used by donors, NGOs and admins.
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { History, ListChecks, Route, Soup, Sparkles } from 'lucide-react';
import { allocationApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { dateTime, servings } from '../../lib/format.js';
import { Async, EmptyState, Facts, Notice, PageHeader, SearchInput, Status, Tabs } from '../../components/ui/index.jsx';
import { Board } from '../../components/ui/dashboard.jsx';
import { FilterBar } from '../ngo/NgoKit.jsx';
import { OFFER_GROUPS, OfferActions, OfferTable } from '../../components/domain/Offers.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import ReportButton from '../../components/domain/ReportDialog.jsx';
import { Deadline, ScoreBreakdown } from '../../components/domain/Common.jsx';

export function OfferList() {
  const t = useT();
  const { user } = useAuth();
  const ngo = user.role === 'NGO';
  useTitle(ngo ? t('Offers') : t('NGO offers'));
  const query = useApi(() => allocationApi.list(), [], { poll: 30_000 });
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const tab = params.get('tab') ?? 'all';
  return (
    <>
      <PageHeader
        icon={ListChecks}
        title={ngo ? t('Offers to your organisation') : t('NGO offers on your food')}
        description={ngo ? t('Food matched to your requests. Answer before the offer runs out.') : t('The matching engine offers your food to NGOs that asked for it. The NGO accepts or rejects; you do not need to do anything until pickup.')}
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
              <FilterBar className="[&_.toolbar]:justify-between">
                <Tabs value={tab} onChange={(v) => setParams(v === 'all' ? {} : { tab: v }, { replace: true })} options={[
                  ['all', t('All'), offers.length],
                  ['waiting', ngo ? t('Needs your answer') : t('Awaiting NGO'), count('waiting')],
                  ['active', t('In progress'), count('active')],
                  ['delivered', t('Delivered'), count('delivered')],
                  ['ended', t('Ended'), count('ended')],
                ]} />
                <SearchInput value={search} onChange={setSearch} placeholder={t('Search food or organisation')} />
              </FilterBar>
              <OfferTable key={`${tab}${needle}`} offers={rows} base={basePath(user)} show={ngo ? 'ngo' : 'donor'}
                empty={<EmptyState icon={ListChecks} title={t('No offers here')} tips={ngo ? [t('Offers come only for open requests: check Our requests'), t('Food must be close enough and safe until your Needed by time'), t('Matching runs whenever food or a request is added')] : [t('An offer appears when an NGO request matches food you listed'), t('Food listed with a later Safe until time is matched more easily')]}>{ngo ? t('Post a request for the food you need. The matching engine makes offers as food is listed.') : t('Offers appear when an NGO’s request matches food you listed.')}</EmptyState>} />
            </>
          );
        }}
      </Async>
    </>
  );
}

function Timeline({ id }) {
  const t = useT();
  const query = useApi(() => allocationApi.timeline(id), [id], { poll: 30_000 });
  return (
    <Board title={t('Timeline')} icon={History} tone="violet">
      <Async query={query}>
        {(rows) => (
          <ol className="border-l-2 border-sand-deep">
            {rows.map((row) => (
              <li key={row.id} className="relative pb-4 pl-5 last:pb-0">
                <span className="bg-green absolute top-1.5 -left-[7px] size-3 rounded-full border-2 border-[var(--color-surface)]" aria-hidden />
                <p className="font-semibold">{row.reason ?? `${row.entity} ${row.to}`}</p>
                <p className="text-sm text-ink-soft">{dateTime(row.time)} · {row.actor.name} · {row.entity.toLowerCase().replace('_', ' ')} {row.to.toLowerCase().replace('_', ' ')}</p>
              </li>
            ))}
          </ol>
        )}
      </Async>
    </Board>
  );
}

export function OfferDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const base = basePath(user);
  const t = useT();
  useTitle(t('Offer #{id}', { id }));
  const query = useApi(() => allocationApi.get(id), [id], { poll: 30_000 });
  const [version, setVersion] = useState(0);
  const changed = async () => { await query.reload(); setVersion((v) => v + 1); };

  return (
    <Async query={query} loadingLabel={t('Loading offer')}>
      {(a) => (
        <>
          <PageHeader
            icon={ListChecks}
            back={[user.role === 'ADMIN' ? '/admin/monitoring?tab=offers' : `${base}/offers`, t('All offers')]}
            title={t('Offer: {servings}', { servings: servings(a.quantity), n: a.quantity })}
            description={a.listing.description}
            actions={<OfferActions allocation={a} role={user.role} onDone={changed} />}
          />
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <Status value={a.status} />
            {a.status === 'PROPOSED' && <span className="text-sm">{t('Answer')} <Deadline at={a.responseDeadline} /></span>}
          </div>
          <Board className="mb-5" title={t('Journey')} icon={Route} tone="blue"><JourneyTrail status={a.status} task={a.task} /></Board>
          {a.decisionReason && <Notice tone="sand" className="mb-5" title={t('Reason recorded')}>{a.decisionReason}</Notice>}
          {a.task && a.task.status !== 'CANCELLED' && (
            <Notice className="mb-5" title={t('A rescue task is open for this offer')} action={<Link className="btn btn-primary btn-sm" to={`${base}/tasks/${a.task.id}`}>{t('Open task and codes')}</Link>}>
              {a.task.collectorType === 'NGO' ? t('The NGO is collecting it.') : a.task.status === 'OPEN' ? t('Waiting for a Food Rider to claim it.') : t('A collector is on it.')}
            </Notice>
          )}
          <div className="grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
            <div className="grid gap-5">
              <Board title={t('Food')} icon={Soup}>
                <Facts items={[
                  [t('Category'), a.listing.category?.name],
                  [t('Donor'), a.listing.organisation?.name],
                  [t('Event'), a.listing.event?.name],
                  [t('NGO'), `${a.request.ngo.name}, ${a.request.ngo.area}`],
                  [t('Pickup area'), a.listing.locationHidden ? `${a.listing.area} ${t('(address shown after acceptance)')}` : `${a.listing.address}, ${a.listing.area}`],
                  [t('Safe until'), dateTime(a.listing.safeUntil)],
                  [t('Collection deadline'), dateTime(a.listing.collectionDeadline)],
                  [t('Pick up by'), a.pickupDeadline && dateTime(a.pickupDeadline)],
                  [t('NGO needs it by'), dateTime(a.request.requiredBy)],
                  [t('Servings lost'), a.lostQuantity > 0 ? a.lostQuantity : null],
                  [t('Handling notes'), a.listing.handlingNotes],
                  [t('Dietary information'), a.listing.dietaryInfo],
                ]} />
                <p className="mt-4 flex flex-wrap gap-4 text-sm">
                  <Link className="link" to={user.role === 'NGO' ? `/ngo/food/${a.listingId}` : `${base}/listings/${a.listingId}`}>{t('View listing')}</Link>
                  {user.role !== 'DONOR' && <Link className="link" to={`${base}/requests/${a.requestId}`}>{t('View request')}</Link>}
                </p>
              </Board>
              {(a.scoreBreakdown || a.explanation) && (
                <Board title={t('Why this match')} icon={Sparkles} tone="clay">
                  {a.explanation && <p className="mb-4">{a.explanation}</p>}
                  <ScoreBreakdown breakdown={a.scoreBreakdown} score={a.score} />
                </Board>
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
