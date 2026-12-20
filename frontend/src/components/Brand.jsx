// The FoodRescue logo, redrawn as vectors from the team's logo artwork: two people
// whose arms overlap, with "Food" in a heavy weight and "Rescue" in a lighter one.
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { cx } from './ui/index.jsx';

// One figure's body. The second person is its mirror image.
const BODY =
  'M418 588V540C418 417 506 316 615 316S813 417 813 540V585Q813 600 798 600C742 598 698 566 698 515V505C694 452 660 412 613 412S532 452 529 505V515C529 566 485 598 433 600Q418 600 418 588Z';
const MIRROR = 'matrix(-1 0 0 1 1511 0)';

const COLOURS = {
  // var(): the dark figure turns light in dark mode (index.css --brand-ink)
  default: { left: 'var(--brand-ink)', right: '#df7737', overlap: 'var(--brand-overlap)' },
  light: { left: '#ffffff', right: '#ee8845', overlap: '#f6c3a0' },
};

export function Mark({ height = 30, light, className }) {
  const id = useId();
  const c = light ? COLOURS.light : COLOURS.default;
  return (
    <svg height={height} width={(height * 675) / 432} viewBox="418 168 675 432" className={className} aria-hidden focusable="false">
      <defs>
        <clipPath id={id}><path d={BODY} transform={MIRROR} /></clipPath>
      </defs>
      <circle cx="614" cy="232" r="64" style={{ fill: c.left }} />
      <circle cx="897" cy="232" r="64" style={{ fill: c.right }} />
      <path d={BODY} style={{ fill: c.left }} />
      <path d={BODY} transform={MIRROR} style={{ fill: c.right }} />
      <path d={BODY} style={{ fill: c.overlap }} clipPath={`url(#${id})`} />
    </svg>
  );
}

export function Wordmark({ light, className }) {
  return (
    <span className={cx('font-display leading-none tracking-[-0.025em]', light ? 'text-white' : 'text-[var(--brand-ink)]', className)}>
      <span className="font-extrabold">Food</span><span className="font-normal">Rescue</span>
    </span>
  );
}

/** Horizontal lock-up for bars and sidebars; `stacked` matches the original artwork. */
export default function Brand({ to = '/', light, stacked, size = 'md', markOnly }) {
  const small = size === 'sm';
  return (
    <Link to={to} className={cx('inline-flex shrink-0 items-center', stacked ? 'flex-col gap-3' : 'gap-2.5')} aria-label="FoodRescue home">
      <Mark light={light} height={stacked ? 64 : small ? 24 : 30} />
      {!markOnly && <Wordmark light={light} className={stacked ? 'text-3xl' : small ? 'text-[1.2rem]' : 'text-[1.4rem]'} />}
    </Link>
  );
}
