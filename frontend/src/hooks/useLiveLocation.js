// The rider's phone sends its position while on duty (browser geolocation). Every 15 s,
// so the restaurant and the NGO see the rider moving on the task map.
import { useEffect, useRef } from 'react';
import { riderApi } from '../api/index.js';

export const LIVE_LOCATION_EVERY_MS = 15_000;

export function useLiveLocation(onDuty) {
  const last = useRef(0);
  useEffect(() => {
    if (!onDuty || !('geolocation' in navigator)) return undefined;
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() - last.current < LIVE_LOCATION_EVERY_MS) return;
        last.current = Date.now();
        riderApi.setLocation(pos.coords.latitude, pos.coords.longitude).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 10_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [onDuty]);
}
