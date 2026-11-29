// The dashboard layout kit. Every signed-in page is built from these, so headings,
// spacing and lists line up the same way for every role. The look is deliberately
// restrained: white, hairline borders, one green accent used sparingly.
import { Link } from 'react-router-dom';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { cx } from './index.jsx';

/** A titled card. Pass pad={false} when the body is a list of rows. */
export function Board({ title, description, action, pad = true, className, children }) {
  return (
    <section className={cx('panel flex flex-col overflow-hidden', className)}>
      <header className="border-line flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b px-5 py-3.5">
        <div className="min-w-0">
          <h2 className="text-[0.95rem]">{title}</h2>
          {description && <p className="text-ink-soft mt-0.5 text-[0.82rem]">{description}</p>}
        </div>
        {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
      </header>
      <div className={cx('min-w-0', pad && 'p-5')}>{children}</div>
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

const hourInPakistan = () => (new Date().getUTCHours() + 5) % 24;
export function greeting() {
  const h = hourInPakistan();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

/** The heading of each role's home page. */
export function Welcome({ hello, title, description, actions }) {
  return (
    <header className="mb-7 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-2">
      <div className="min-w-0">
        {hello && <p className="text-green mb-1.5 text-[0.85rem] font-semibold">{hello}</p>}
        <h1 className="text-[1.65rem] sm:text-[1.9rem]">{title}</h1>
        {description && <p className="text-ink-soft mt-1.5 max-w-[62ch] text-[0.95rem]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

/** Links to nearby tasks. items: { to, icon, label, hint } */
export function Shortcuts({ items, title = 'Quick actions' }) {
  return (
    <Board title={title} pad={false}>
      <ul className="p-1.5">
        {items.filter(Boolean).map(({ to, icon: Icon, label, hint }) => (
          <li key={label}>
            <Link to={to} className="group hover:bg-sand flex items-center gap-3 rounded-md px-3.5 py-2.5">
              <Icon size={17} strokeWidth={1.7} className="text-green shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-[0.9rem] font-semibold">{label}</span>
                {hint && <span className="text-ink-soft block text-[0.79rem]">{hint}</span>}
              </span>
              <ChevronRight size={15} className="text-ink-soft opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </Board>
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
