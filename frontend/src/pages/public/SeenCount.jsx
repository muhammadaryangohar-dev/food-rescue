// A number that counts up the first time it scrolls into view (CountUp alone starts on
// mount, so numbers further down the page would finish before anyone sees them).
// Without IntersectionObserver (old browsers, tests) it counts at once.
import { useEffect, useRef, useState } from 'react';
import { CountUp } from '../../components/ui/index.jsx';

export default function SeenCount({ value, duration = 1200 }) {
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setSeen(true);
      return undefined;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setSeen(true);
        io.disconnect();
      }
    }, { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  // Before it is seen, a plain 0 keeps the width steady; non-numbers show as they are
  const numeric = typeof value === 'number' || /^[\d,.]+$/.test(String(value ?? ''));
  return <span ref={ref}>{seen || !numeric ? <CountUp value={value} duration={duration} /> : 0}</span>;
}
