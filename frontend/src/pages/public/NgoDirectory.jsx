// Public, no-login NGO directory (GET /api/ngos). Shows only what each NGO chose to publish.
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { LocateFixed, Mail, Phone, Search } from 'lucide-react';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { publicApi } from '../../api/index.js';
import { NGO_TYPE_LABEL } from '../../lib/constants.js';
import { plural } from '../../lib/format.js';
import { AreaInput, useAreas } from '../../components/domain/LocationFields.jsx';
import { Async, Button, EmptyState, Field, Notice, Pagination, SearchInput, Select, Tag, usePages } from '../../components/ui/index.jsx';

function Results({ data }) {
  const { slice, ...paging } = usePages(data.ngos, 10);
  if (data.count === 0) return <EmptyState title="No NGOs match" icon={Search}>Try another area, a different type, or clear the name search.</EmptyState>;
  return (
    <>
      <p className="mb-3 font-semibold" role="status">{plural(data.count, 'NGO')}{data.yourLocation?.area ? ` · nearest to ${data.yourLocation.area} first` : data.yourLocation ? ' · nearest first' : ''}</p>
      <div className="overflow-hidden rounded-lg border border-line bg-white">
        <ul className="divide-y divide-line">
          {slice.map((n) => (
            <li key={n.id} className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:p-6">
              <div className="min-w-0">
                <h2 className="text-xl font-bold">{n.name}</h2>
                <p className="mt-1 text-sm text-ink-soft">{NGO_TYPE_LABEL[n.ngoType] ?? 'NGO'} · {n.area}{n.distanceKm !== null && ` · about ${n.distanceKm} km away`}</p>
                {n.servesYourArea !== null && <Tag tone={n.servesYourArea ? 'good' : 'neutral'} className="mt-2">{n.servesYourArea ? 'Usually serves your area' : 'Outside its usual area'}</Tag>}
                {n.description && <p className="mt-2 max-w-[62ch]">{n.description}</p>}
              </div>
              <div className="flex flex-col items-start gap-2 sm:items-end sm:justify-center">
                {n.contactPhone && <a className="btn btn-primary" href={`tel:${n.contactPhone.replace(/\s/g, '')}`}><Phone size={16} aria-hidden />{n.contactPhone}</a>}
                {n.contactEmail && <a className="link inline-flex items-center gap-2 break-all" href={`mailto:${n.contactEmail}`}><Mail size={15} aria-hidden />{n.contactEmail}</a>}
              </div>
            </li>
          ))}
        </ul>
        <Pagination {...paging} onChange={paging.setPage} />
      </div>
    </>
  );
}

export default function NgoDirectory() {
  useTitle('Find an NGO');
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
    if (!navigator.geolocation) return setLocationError('Your browser cannot share a location. Choose your area instead.');
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (p) => { setPoint({ lat: p.coords.latitude.toFixed(5), lng: p.coords.longitude.toFixed(5) }); update('area', ''); setLocating(false); },
      () => { setLocationError('We could not get your location. Choose your area instead.'); setLocating(false); },
      { timeout: 10_000 },
    );
  };

  return (
    <div className="mx-auto max-w-[68rem] px-4 py-10 sm:px-8 sm:py-14">
      <h1 className="text-[clamp(2.2rem,5vw,3.6rem)] font-extrabold">Find an NGO near you</h1>
      <p className="mt-3 max-w-[64ch] text-lg">{query.data?.note ?? 'FoodRescue only collects surplus food from licensed restaurants, marquees and caterers. If you have food to give from home, you can contact one of these NGOs directly.'}</p>
      <Notice tone="sand" className="mt-4">{query.data?.disclaimer ?? 'FoodRescue does not handle or verify these donations.'}</Notice>

      <div className="my-7 grid gap-4 rounded-lg bg-sand p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
        <Field label="Your area"><AreaInput areas={areas} value={area} onChange={(v) => { setPoint(null); update('area', v); }} /></Field>
        <Field label="Type of NGO"><Select value={ngoType} onChange={(e) => update('type', e.target.value)} placeholder="All types" options={Object.entries(NGO_TYPE_LABEL)} /></Field>
        <div><p className="mb-1.5 text-sm font-semibold">Name</p><div className="flex"><SearchInput value={search} onChange={setSearch} placeholder="Search by name" label="Search NGOs by name" /></div></div>
        {point
          ? <Button variant="quiet" onClick={() => setPoint(null)}>Stop using my location</Button>
          : <Button variant="quiet" onClick={locate} loading={locating}><LocateFixed size={16} aria-hidden />Use my location</Button>}
      </div>
      {locationError && <Notice tone="warn" className="mb-4" role="alert">{locationError}</Notice>}

      <Async query={query} loadingLabel="Loading the directory">{(data) => <Results data={data} />}</Async>
    </div>
  );
}
