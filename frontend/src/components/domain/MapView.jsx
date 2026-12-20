import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ISLAMABAD_CENTRE } from '../../lib/constants.js';
import { useT } from '../../context/PreferencesContext.jsx';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// One colour per kind of place, used by the pins and the legend
export const PIN_KINDS = {
  pickup: { colour: '#1f8a4c', legend: 'Pickup (restaurant or marquee)' },
  drop: { colour: '#e07b1a', legend: 'Drop-off (NGO)' },
  rider: { colour: '#2563eb', legend: 'Food Rider (live)' },
};
const kindOf = (p) => PIN_KINDS[p.kind] ?? PIN_KINDS.pickup;

/**
 * OpenStreetMap map.
 * markers: [{ lat, lng, label, mark, kind: 'pickup' | 'drop' | 'rider', approximate }]
 * Approximate markers (hidden addresses) are drawn as a ~700 m circle, never a pin.
 * paths: [{ line: [[lat, lng], ...], colour, dashed }] road lines; when given they replace
 * the dashed straight line between stops.
 */
export default function MapView({ markers = [], paths = null, onPick, route = false, height = 340, label = 'Map' }) {
  const t = useT();
  const host = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [tilesFailed, setTilesFailed] = useState(false);
  const [big, setBig] = useState(false);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const m = L.map(host.current, { center: ISLAMABAD_CENTRE, zoom: 11, scrollWheelZoom: true, zoomSnap: 0.5 });
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    tiles.on('tileerror', () => setTilesFailed(true));
    tiles.on('tileload', () => setTilesFailed(false));
    L.control.scale({ imperial: false }).addTo(m);
    m.on('click', (e) => pickRef.current?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(host.current);
    return () => {
      resize.disconnect();
      m.remove();
      map.current = null;
    };
  }, []);

  const key = JSON.stringify([markers, paths]);
  // Refit only when the stops change, not every time the rider dot moves (keeps the user's zoom)
  const fitKey = JSON.stringify(markers.filter((p) => p.kind !== 'rider'));
  const lastFit = useRef(null);
  const fit = (points) => {
    if (!map.current) return;
    if (points.length === 1) map.current.setView(points[0], 15);
    else if (points.length > 1) map.current.fitBounds(points, { padding: [50, 50], maxZoom: 16 });
  };
  const points = useRef([]);

  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    const at = [];
    for (const p of markers) {
      if (p.lat === null || p.lat === undefined || p.lng === null || p.lng === undefined) continue;
      const where = [p.lat, p.lng];
      at.push(where);
      const { colour } = kindOf(p);
      let item;
      if (p.approximate) item = L.circle(where, { radius: 700, color: colour, weight: 2, fillOpacity: 0.15 });
      else if (p.kind === 'rider') {
        item = L.marker(where, {
          icon: L.divIcon({ className: '', html: `<div class="map-rider"><span>${escapeHtml(p.mark ?? 'R')}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
          title: p.label, alt: p.label, zIndexOffset: 1000,
        });
      } else {
        item = L.marker(where, {
          icon: L.divIcon({ className: '', html: `<div class="map-pin" style="background:${colour}"><span>${escapeHtml(p.mark ?? '')}</span></div>`, iconSize: [32, 32], iconAnchor: [16, 36] }),
          title: p.label, alt: p.label,
        });
      }
      if (p.label) item.bindPopup(escapeHtml(p.label) + (p.approximate ? '<br><em>Approximate area only</em>' : ''));
      item.addTo(group);
    }
    const roads = (paths ?? []).filter((p) => p?.line?.length > 1);
    if (roads.length) {
      // Road lines under the pins: a white casing makes them readable on any street colour
      for (const p of roads) {
        L.polyline(p.line, { color: '#ffffff', weight: 8, opacity: 0.9 }).addTo(group);
        L.polyline(p.line, { color: p.colour ?? '#2563eb', weight: 5, opacity: 0.9, dashArray: p.dashed ? '2 9' : null, lineCap: 'round' }).addTo(group);
        for (const pt of p.line) at.push(pt);
      }
    } else {
      // The line joins the stops in order (pickup, then drop-off), not the rider
      const stops = markers.filter((p) => p.kind !== 'rider' && p.lat != null && p.lng != null).map((p) => [p.lat, p.lng]);
      if (route && stops.length > 1) L.polyline(stops, { color: '#1f2320', weight: 3, dashArray: '6 8', opacity: 0.65 }).addTo(group);
    }
    points.current = at;
    setShown(at.length);
    const fitWith = `${fitKey}|${roads.length > 0}`;
    if (lastFit.current !== fitWith) {
      lastFit.current = fitWith;
      fit(at);
    }
  }, [key, route]);

  // Refit after enlarging or shrinking, once the new size is applied
  useEffect(() => {
    const id = setTimeout(() => { map.current?.invalidateSize(); fit(points.current); }, 60);
    return () => clearTimeout(id);
  }, [big]);

  const kinds = Object.keys(PIN_KINDS).filter((k) => markers.some((p) => (p.kind ?? 'pickup') === k && p.lat != null));
  return (
    <div>
      <div ref={host} style={{ height: big ? 'min(78vh, 760px)' : height }} className="w-full overflow-hidden rounded-md border border-line transition-[height]" role="application" aria-label={label} />
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[0.82rem] text-ink-soft">
        {kinds.length > 1 && kinds.map((k) => (
          <span key={k} className="inline-flex items-center gap-1.5"><span className="inline-block size-3 rounded-full" style={{ background: PIN_KINDS[k].colour }} aria-hidden />{t(PIN_KINDS[k].legend)}</span>
        ))}
        <span className="ml-auto flex gap-3">
          {shown > 1 && <button type="button" className="link cursor-pointer" onClick={() => fit(points.current)}>{t('Show all')}</button>}
          <button type="button" className="link cursor-pointer" onClick={() => setBig((v) => !v)}>{big ? t('Smaller map') : t('Enlarge map')}</button>
        </span>
      </div>
      {tilesFailed && <p className="mt-1.5 text-sm text-warn" role="status">{t('Map images could not load.')} {onPick ? t('Choose an area from the list instead.') : t('The addresses and areas are listed on this page.')}</p>}
      {route && !(paths ?? []).some((p) => p?.line?.length > 1) && markers.filter((p) => p.kind !== 'rider').length > 1 && <p className="mt-1 text-[0.8rem] text-ink-soft">The dashed line shows the order of stops, not the road. Scroll to zoom; click a pin for details.</p>}
    </div>
  );
}
