import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Loads data and keeps it fresh. `loading` is true only until the first answer for
 * the current `deps`; later refreshes keep the old data on screen.
 */
export function useApi(loader, deps = [], { poll = 0, enabled = true } = {}) {
  const [state, setState] = useState({ data: undefined, error: null, loading: enabled });
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const generation = useRef(0);

  const run = useCallback(async () => {
    const mine = ++generation.current;
    try {
      const data = await loaderRef.current();
      if (mine === generation.current) setState({ data, error: null, loading: false });
    } catch (error) {
      if (mine === generation.current) setState((s) => ({ data: s.data, error, loading: false }));
    }
  }, []);

  useEffect(() => {
    if (!enabled) {
      setState({ data: undefined, error: null, loading: false });
      return undefined;
    }
    setState({ data: undefined, error: null, loading: true });
    run();
    return () => {
      generation.current += 1; // ignore answers that arrive after a change
    };
  }, [...deps, enabled, run]);

  useEffect(() => {
    if (!poll || !enabled) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) run();
    }, poll);
    return () => clearInterval(timer);
  }, [poll, enabled, run]);

  return { ...state, reload: run };
}

/** Re-renders every `ms` so countdowns stay honest. */
export function useNow(ms = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

export function useTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · FoodRescue` : 'FoodRescue';
  }, [title]);
}
