// Public, no-login NGO directory (GET /api/ngos). Shows only what each NGO chose to publish.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { HandHeart, LocateFixed, Mail, MapPin, Navigation, Phone, Search } from 'lucide-react';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { publicApi } from '../../api/index.js';
import { NGO_TYPE_LABEL } from '../../lib/constants.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { AreaInput, useAreas } from '../../components/domain/LocationFields.jsx';
import { Async, Button, EmptyState, Field, Notice, Pagination, SearchInput, Select, Tag, usePages } from '../../components/ui/index.jsx';

function Results({ data }) {
  const t = useT();
  const { slice, ...paging } = usePages(data.ngos, 10);
  if (data.count === 0) {
    return (
      <EmptyState title={t('No NGOs match')} icon={Search} tips={[t('Try another area or a different type'), t('Clear the name search')]}>
        {t('Nothing matches these filters yet.')}
      </EmptyState>
    );
  }
  const where = data.yourLocation?.area ? t('nearest to {area} first', { area: data.yourLocation.area }) : data.yourLocation ? t('nearest first') : '';
  return (
    <>
      <p className="text-ink-soft mb-4 inline-flex items-center gap-2 text-sm font-semibold" role="status">
        <span className="live-dot" aria-hidden />
        <span><span className="text-ink">{data.count === 1 ? t('1 NGO') : t('{n} NGOs', { n: data.count })}</span>{where && ` · ${where}`}</span>
      </p>
      {/* key: the list re-animates when the page changes */}
      <ul key={paging.page} className="stagger grid gap-4 md:grid-cols-2">
        {slice.map((n) => (
          <li key={n.id} className="panel panel-link flex min-w-0 flex-col p-5 sm:p-6">
            <div className="flex items-start gap-4">
              <span className="initial size-12 text-lg" aria-hidden>{(n.name ?? '?').trim().charAt(0).toUpperCase()}</span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg leading-snug font-bold break-words sm:text-xl">{n.name}</h2>
                <p className="text-ink-soft mt-1 flex flex-wrap items-center gap-x-1.5 text-sm">
                  <MapPin size={14} className="shrink-0" aria-hidden />{t(NGO_TYPE_LABEL[n.ngoType] ?? 'NGO')} · {n.area}
                </p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {n.distanceKm !== null && <Tag tone="info" icon={Navigation}>{t('about {km} km away', { km: n.distanceKm })}</Tag>}
              {n.servesYourArea !== null && <Tag tone={n.servesYourArea ? 'good' : 'neutral'}>{n.servesYourArea ? t('Usually serves your area') : t('Outside its usual area')}</Tag>}
            </div>
            {n.description && <p className="text-ink-soft mt-3 max-w-[62ch] text-[0.95rem]">{n.description}</p>}
            {(n.contactPhone || n.contactEmail) && (
              <div className="border-line mt-auto flex flex-wrap items-center gap-x-4 gap-y-2 border-t pt-4 [&:not(:first-child)]:mt-5">
                {n.contactPhone && <a className="btn btn-primary btn-sm" href={`tel:${n.contactPhone.replace(/\s/g, '')}`}><Phone size={15} aria-hidden />{n.contactPhone}</a>}
                {n.contactEmail && <a className="link inline-flex min-w-0 items-center gap-2 text-sm break-all" href={`mailto:${n.contactEmail}`}><Mail size={15} className="shrink-0" aria-hidden />{n.contactEmail}</a>}
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-4"><Pagination {...paging} onChange={paging.setPage} /></div>
    </>
  );
}

export default function NgoDirectory() {
  const t = useT();
  useTitle(t('Find an NGO'));
  const [params, setParams] = useSearchParams();
  const area = params.get('area') ?? '';
  const ngoType = params.get('type') ?? '';
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [point, setPoint] = useState(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState('');
  const areas = useAreas();

  useEffect(() => {
    const timer = setTimeout(() => setQ(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const query = useApi(
    () => publicApi.ngos({ q, ngoType, ...(point ?? { area }) }),
    [q, ngoType, area, point?.lat, point?.lng],
  );

  const update = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const locate = () => {
    setLocationError('');
    if (!navigator.geolocation) return setLocationError(t('Your browser cannot share a location. Choose your area instead.'));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setPoint({ lat: p.coords.latitude.toFixed(5), lng: p.coords.longitude.toFixed(5) }); update('area', ''); setLocating(false); },
      () => { setLocationError(t('We could not get your location. Choose your area instead.')); setLocating(false); },
      { timeout: 10_000 },
    );
  };

  return (
    <>
      <section className="relative isolate overflow-hidden">
        <svg className="fill-green-soft absolute inset-0 -z-10 size-full" viewBox="0 0 1821 500" preserveAspectRatio="none" aria-hidden>
          <path d="M1821 0C1650 140 1480 170 1300 220C1120 280 1060 420 930 500H1821Z" />
        </svg>
        <span className="glow glow-green -top-32 -left-24 size-[28rem]" aria-hidden />
        <span className="glow glow-clay top-10 right-[6%] size-[22rem]" aria-hidden />
        <span className="dot-grid" aria-hidden />
        <div className="page-enter mx-auto grid max-w-[72rem] items-center gap-8 px-4 pt-12 pb-10 sm:px-8 sm:pt-16 lg:grid-cols-[1fr_auto]">
          <div className="min-w-0">
            <p className="eyebrow"><MapPin size={16} aria-hidden />{t('Public directory')}</p>
            <h1 className="mt-5 text-[clamp(2.2rem,5vw,3.6rem)] leading-[1.06] font-extrabold !tracking-[-0.035em]">{t('Find an NGO near you')}</h1>
            <p className="text-ink-soft mt-4 max-w-[64ch] text-lg">{t(query.data?.note ?? 'FoodRescue only collects surplus food from licensed restaurants, marquees and caterers. If you have food to give from home, you can contact one of these NGOs directly.')}</p>
            <Notice tone="sand" className="mt-5 max-w-[64ch]">{t(query.data?.disclaimer ?? 'FoodRescue does not handle or verify these donations.')}</Notice>
          </div>
          {/* a quiet picture: a home, a heart and a pin, linked by a dashed path */}
          <div className="relative hidden size-52 lg:block">
            <span className="bg-green-soft absolute inset-0 rounded-[2.5rem] rotate-6" aria-hidden />
            <span className="panel absolute inset-3 grid place-items-center rounded-[2.2rem]" aria-hidden>
              <span className="icon-chip !size-20 !rounded-3xl" data-tone="green"><HandHeart size={38} /></span>
            </span>
            {/* A real link (testing issue 2): it jumps to the list of NGOs and their phone numbers */}
            <a href="#ngo-list" className="float-card absolute -right-6 -bottom-4 cursor-pointer !py-2 !pr-3 !pl-2 hover:ring-2 hover:ring-[var(--color-green)]" aria-label={t('Call directly: see the NGOs and their phone numbers')}>
              <span className="icon-chip sm" data-tone="clay" aria-hidden><Phone size={15} /></span><span className="text-sm font-semibold">{t('Call directly')}</span>
            </a>
          </div>
        </div>
      </section>

      <div id="ngo-list" className="mx-auto max-w-[72rem] scroll-mt-20 px-4 pb-16 sm:px-8">
        <div className="panel panel-pad mt-2 mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
          <Field label={t('Your area')}><AreaInput areas={areas} value={area} onChange={(v) => { setPoint(null); update('area', v); }} /></Field>
          <Field label={t('Type of NGO')}><Select value={ngoType} onChange={(e) => update('type', e.target.value)} placeholder={t('All types')} options={Object.entries(NGO_TYPE_LABEL).map(([v, l]) => [v, t(l)])} /></Field>
          <div><p className="mb-1.5 text-sm font-semibold">{t('Name')}</p><div className="flex"><SearchInput value={search} onChange={setSearch} placeholder={t('Search by name')} label={t('Search NGOs by name')} /></div></div>
          {point
            ? <Button variant="quiet" onClick={() => setPoint(null)}>{t('Stop using my location')}</Button>
            : <Button variant="quiet" onClick={locate} loading={locating}><LocateFixed size={16} aria-hidden />{t('Use my location')}</Button>}
        </div>
        {locationError && <Notice tone="warn" className="mb-4" role="alert">{locationError}</Notice>}

        <Async query={query} loadingLabel={t('Loading the directory')}>{(data) => <Results data={data} />}</Async>
      </div>
    </>
  );
}
