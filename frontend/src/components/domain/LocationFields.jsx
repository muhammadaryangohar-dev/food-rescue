// Address + area, with an optional map point. The area list is the manual fallback:
// if only an area is sent, the server fills in that area's centre.
import { useState } from 'react';
import { MapPin } from 'lucide-react';
import { useApi } from '../../hooks/useApi.js';
import { publicApi } from '../../api/index.js';
import { Button, Field, Input, Select } from '../ui/index.jsx';
import LeafletMap from './Map.jsx';

export function useAreas() {
  return useApi(() => publicApi.areas(), []);
}

export function AreaInput({ areas, value, onChange, ...props }) {
  // A plain list while the API answers; free text if it cannot be loaded.
  if (!areas.data) return <Input {...props} value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="e.g. F-8" />;
  const known = areas.data.some((a) => a.name === value);
  return (
    <Select {...props} value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="Choose an area">
      {value && !known && <option value={value}>{value}</option>}
      {areas.data.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
    </Select>
  );
}

export default function LocationFields({ values, set, errors = {}, prefix = '', addressLabel = 'Street address' }) {
  const areas = useAreas();
  const [showMap, setShowMap] = useState(false);
  const hasPoint = values.latitude != null && values.longitude != null;
  const centre = areas.data?.find((a) => a.name === values.area);
  const marker = hasPoint
    ? [{ lat: values.latitude, lng: values.longitude, label: 'Chosen point', mark: '', kind: 'pickup' }]
    : centre
      ? [{ lat: centre.latitude, lng: centre.longitude, label: `${centre.name} (area centre)`, approximate: true }]
      : [];

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={addressLabel} error={errors[`${prefix}address`]} className="sm:col-span-2">
        <Input value={values.address ?? ''} onChange={(e) => set({ address: e.target.value })} autoComplete="street-address" maxLength={300} />
      </Field>
      <Field label="Area" error={errors[`${prefix}area`]}>
        <AreaInput areas={areas} value={values.area} onChange={(area) => set({ area, latitude: null, longitude: null })} />
      </Field>
      <div className="flex flex-col justify-end gap-1">
        <Button variant="quiet" onClick={() => setShowMap((s) => !s)} aria-expanded={showMap}>
          <MapPin size={17} aria-hidden /> {showMap ? 'Hide map' : hasPoint ? 'Change map point' : 'Set exact point on map'}
        </Button>
      </div>
      {showMap && (
        <div className="sm:col-span-2">
          <p className="mb-2 text-sm text-ink-soft">Click the map to mark the exact spot. Without a point, the centre of your area is used.</p>
          <LeafletMap markers={marker} onPick={(latitude, longitude) => set({ latitude, longitude })} height={320} label="Choose a location" />
          {hasPoint && (
            <p className="mt-2 text-sm">
              Point: {values.latitude.toFixed(4)}, {values.longitude.toFixed(4)}{' '}
              <button type="button" className="link ml-2 cursor-pointer" onClick={() => set({ latitude: null, longitude: null })}>Use area centre instead</button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
