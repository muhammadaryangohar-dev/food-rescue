import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ISLAMABAD_CENTRE } from '../../lib/constants.js';

const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/**
 * OpenStreetMap map.
 * markers: [{ lat, lng, label, mark, kind: 'pickup' | 'drop', approximate }]
 * Approximate markers (hidden addresses) are drawn as a ~700 m circle, never a pin.
 */
export default function MapView({ markers = [], onPick, route = false, height = 280, label = 'Map' }) {
  const host = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    const m = L.map(host.current, { center: ISLAMABAD_CENTRE, zoom: 11, scrollWheelZoom: false });
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    tiles.on('tileerror', () => setTilesFailed(true));
    tiles.on('tileload', () => setTilesFailed(false));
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

  const key = JSON.stringify(markers);
  useEffect(() => {
    const group = layer.current;
    if (!group) return;
    group.clearLayers();
    const points = [];
    for (const p of markers) {
      if (p.lat === null || p.lat === undefined || p.lng === null || p.lng === undefined) continue;
      const at = [p.lat, p.lng];
      points.push(at);
      const colour = p.kind === 'drop' ? '#9c4812' : '#2f5c45';
      const item = p.approximate
        ? L.circle(at, { radius: 700, color: colour, weight: 2, fillOpacity: 0.15 })
        : L.marker(at, {
            icon: L.divIcon({ className: '', html: `<div class="map-pin ${p.kind === 'drop' ? 'drop' : ''}"><span>${escapeHtml(p.mark ?? '')}</span></div>`, iconSize: [30, 30], iconAnchor: [15, 34] }),
            title: p.label,
            alt: p.label,
          });
      if (p.label) item.bindPopup(escapeHtml(p.label) + (p.approximate ? '<br><em>Approximate area only</em>' : ''));
      item.addTo(group);
    }
    if (route && points.length > 1) L.polyline(points, { color: '#1f2320', weight: 2.5, dashArray: '5 7', opacity: 0.7 }).addTo(group);
    if (points.length === 1) map.current.setView(points[0], 14);
    else if (points.length > 1) map.current.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
  }, [key, route]);

  return (
    <div>
      <div ref={host} style={{ height }} className="w-full overflow-hidden rounded-md border border-line" role="application" aria-label={label} />
      {tilesFailed && <p className="mt-1.5 text-sm text-warn" role="status">Map images could not load. {onPick ? 'Choose an area from the list instead.' : 'The addresses and areas are listed on this page.'}</p>}
      {route && markers.length > 1 && <p className="mt-1.5 text-[0.8rem] text-ink-soft">The dashed line shows the order of stops. It is not a road route.</p>}
    </div>
  );
}
