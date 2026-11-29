// Leaflet is loaded only on pages that show a map.
import { Suspense, lazy } from 'react';
import { Loading } from '../ui/index.jsx';

const MapView = lazy(() => import('./MapView.jsx'));

export default function LeafletMap(props) {
  return (
    <Suspense fallback={<Loading label="Loading map" />}>
      <MapView {...props} />
    </Suspense>
  );
}
