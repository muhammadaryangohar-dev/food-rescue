// The dashboard layout kit. Every signed-in page is built from these, so headings,
// spacing and lists line up the same way for every role. Design v2 (2026-12-20): white
// cards on a tinted page, icon badges, a gradient welcome banner and tile shortcuts.
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { cx } from './index.jsx';

/** A titled card. Pass pad={false} when the body is a list of rows. icon: a lucide icon. */
export function Board({ title, description, action, pad = true, className, children, icon: Icon, tone = 'green' }) {
  return (
    <section className={cx('panel flex flex-col overflow-hidden', className)}>
      <header className="border-line flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b px-5 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && <span className="icon-chip sm" data-tone={tone}><Icon size={16} strokeWidth={2} aria-hidden /></span>}
          <div className="min-w-0">
            <h2 className="text-[1rem]">{title}</h2>
            {description && <p className="text-ink-soft mt-0.5 text-[0.82rem]">{description}</p>}
          </div>
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </header>
      <div className={cx('min-w-0 flex-1', pad && 'p-5')}>{children}</div>
    </section>
  );
}

export const BoardLink = ({ to, children }) => (
  <Link to={to} className="text-green hover:text-green-deep inline-flex items-center gap-1 text-[0.83rem] font-semibold">{children}<ArrowUpRight size={14} aria-hidden /></Link>
);

/** A quiet "nothing here" line for inside a board. */
export function BoardEmpty({ icon: Icon, title, children }) {
  return (
    <div className="flex flex-col items-center px-6 py-9 text-center">
      {Icon && <Icon size={20} strokeWidth={1.6} className="text-green mb-2.5" aria-hidden />}
      <p className="text-[0.93rem] font-semibold">{title}</p>
      {children && <p className="text-ink-soft mt-1 max-w-[42ch] text-[0.85rem]">{children}</p>}
    </div>
  );
}

/** A one-line "nothing here" row for inside a board: no tall empty box. */
export function QuietRow({ icon: Icon, title, children, action }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      {Icon && <span className="icon-chip" data-tone="green" aria-hidden><Icon size={18} /></span>}
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-semibold">{title}</p>
        {children && <p className="text-ink-soft text-[0.85rem]">{children}</p>}
      </div>
      {action}
    </div>
  );
}

const hourInPakistan = () => (new Date().getUTCHours() + 5) % 24;
export function greeting() {
  const h = hourInPakistan();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/**
 * The heading of each role's home page: a deep-green banner with slowly drifting light.
 * children (optional) sit under the text, e.g. a few key numbers.
 */
export function Welcome({ hello, title, description, actions, children }) {
  return (
    <header className="hero-banner page-enter mb-6 px-5 py-6 sm:px-7 sm:py-7">
      <span className="hero-dots" aria-hidden />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-5">
        <div className="min-w-0">
          {hello && <p className="mb-2 inline-flex items-center gap-2 rounded-full bg-white/12 px-3 py-1 text-[0.8rem] font-semibold text-white/90">{hello}</p>}
          <h1 className="text-[1.7rem] text-white sm:text-[2.1rem]">{title}</h1>
          {description && <p className="mt-2 max-w-[62ch] text-[0.95rem] text-white/80">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {children && <div className="mt-6">{children}</div>}
    </header>
  );
}

const TONES = ['green', 'clay', 'blue', 'violet'];

/** Links to nearby tasks, as tiles with icon badges. items: { to, icon, label, hint, tone } */
export function Shortcuts({ items, title = 'Quick actions' }) {
  return (
    <section>
      <h2 className="text-ink-soft mb-2.5 px-1 text-[0.8rem] font-semibold tracking-wide uppercase">{title}</h2>
      <ul className="stagger grid gap-2.5">
        {items.filter(Boolean).map(({ to, icon: Icon, label, hint, tone }, i) => (
          <li key={label}>
            <Link to={to} className="tile group">
              <span className="icon-chip sm" data-tone={tone ?? TONES[i % TONES.length]}><Icon size={16} strokeWidth={2} aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9rem] font-semibold">{label}</span>
                {hint && <span className="text-ink-soft block truncate text-[0.79rem]">{hint}</span>}
              </span>
              <ChevronRight size={16} className="tile-arrow text-ink-soft shrink-0" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Main column plus a narrower side column, stacking when there is not enough room. */
export function Columns({ children, aside, className }) {
  return (
    <div className={cx('@container', className)}>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 gap-5">{children}</div>
        <div className="grid min-w-0 gap-5">{aside}</div>
      </div>
    </div>
  );
}

export function Avatar({ name = '', size = 'md', square }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
  return (
    <span aria-hidden className={cx('avatar bg-green-soft text-green-deep font-display grid shrink-0 place-items-center font-bold', square ? 'rounded-md' : 'rounded-full', size === 'lg' ? 'size-12 text-base' : size === 'sm' ? 'size-8 text-xs' : 'size-10 text-sm')}>
      {initials}
    </span>
  );
}

/** One line of figures inside a card. items: [label, value] */
export function MiniStats({ items, className }) {
  return (
    <dl className={cx('border-line grid grid-cols-2 gap-y-3 border-y py-3 sm:grid-cols-4', className)}>
      {items.map(([label, value]) => (
        <div key={label} className="pr-3">
          <dt className="text-ink-soft text-[0.76rem] font-medium">{label}</dt>
          <dd className="font-display mt-0.5 font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
