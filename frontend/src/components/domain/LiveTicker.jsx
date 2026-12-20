// A slowly scrolling strip of the latest delivered rescues ("40 servings · Blue Area → F-8 ·
// 5 min ago"), so every portal and the home page feel alive. It pauses on hover and stands
// still when the device asks for less motion. Names appear only for listed partners and
// directory NGOs (the server decides); otherwise only the area is shown.
import { HeartHandshake, Soup } from 'lucide-react';
import { publicApi } from '../../api/index.js';
import { useApi } from '../../hooks/useApi.js';
import { relative } from '../../lib/format.js';
import { cx } from '../ui/index.jsx';

const REFRESH_MS = 60_000;
// Only recent rescues: an item from weeks ago would make the site look inactive
const RECENT_MS = 7 * 86_400_000;

function Item({ a, copy }) {
  const from = a.from ?? (a.fromType === 'MARQUEE_CATERER' ? `A marquee in ${a.fromArea}` : `A restaurant in ${a.fromArea}`);
  const to = a.to ?? `an NGO in ${a.toArea}`;
  return (
    <li aria-hidden={copy || undefined} className="flex shrink-0 items-center gap-2.5 rounded-full border border-line bg-[var(--color-surface)] py-1.5 pr-4 pl-1.5 text-[0.84rem] whitespace-nowrap shadow-[var(--shadow-card)]">
      <span className="icon-chip sm !size-7" data-tone="green"><Soup size={14} aria-hidden /></span>
      <span><strong className="font-semibold">{a.servings} servings</strong>{a.food ? ` of ${a.food.toLowerCase()}` : ''}</span>
      <span className="text-ink-soft">{from} <span aria-hidden>→</span> {to}</span>
      <span className="text-ink-soft">· {relative(a.at)}</span>
    </li>
  );
}

export default function LiveTicker({ className, title = 'Recent rescues', limit = 15 }) {
  const query = useApi(() => publicApi.activity(limit), [limit], { poll: REFRESH_MS });
  const rows = (query.data ?? []).filter((a) => Date.now() - new Date(a.at).getTime() <= RECENT_MS);
  if (!rows.length) return null;
  // Two copies side by side make an endless loop (the track moves by half its width).
  // About 3.5 s per rescue: readable, but no longer a crawl (testing issue 1, 21 Dec 2026)
  const seconds = Math.max(30, rows.length * 6);
  return (
    <section className={cx('fade-in flex items-center gap-3', className)} aria-label={title}>
      <p className="text-ink-soft flex shrink-0 items-center gap-2 text-[0.8rem] font-semibold">
        <span className="live-dot" aria-hidden />
        <HeartHandshake size={16} className="text-green max-sm:hidden" aria-hidden />
        <span className="max-sm:sr-only">{title}</span>
      </p>
      <div className="ticker min-w-0 flex-1" tabIndex={0}>
        <ul className="ticker-track" style={{ '--ticker-time': `${seconds}s` }}>
          {rows.map((a, i) => <Item key={`a${i}`} a={a} />)}
          {rows.map((a, i) => <Item key={`b${i}`} a={a} copy />)}
        </ul>
      </div>
    </section>
  );
}
