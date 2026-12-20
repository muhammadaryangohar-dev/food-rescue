// Small layout pieces shared by the restaurant and marquee portals, so their pages line up
// the same way: key numbers inside the welcome banner, icon headings above lists and tables,
// and one footer bar for long forms.
import { CountUp, cx } from '../../components/ui/index.jsx';

/**
 * Key numbers for inside <Welcome>: translucent tiles on the green banner.
 * items: { label, value, icon, note }; falsy items are skipped.
 */
export function HeroStats({ items }) {
  const shown = items.filter(Boolean);
  return (
    <dl className={cx('stagger grid grid-cols-2 gap-2.5 sm:gap-3', shown.length >= 4 ? 'lg:grid-cols-4' : shown.length === 3 && 'sm:grid-cols-3')}>
      {shown.map(({ label, value, icon: Icon, note }) => (
        <div key={label} className="min-w-0 rounded-[var(--radius-lg)] border border-white/15 bg-white/10 px-4 py-3 backdrop-blur-sm transition-colors hover:bg-white/15">
          <dt className="flex items-center gap-2 text-[0.78rem] font-semibold text-white/75">
            {Icon && <Icon size={15} strokeWidth={2} className="shrink-0 text-white/85" aria-hidden />}
            <span className="truncate">{label}</span>
          </dt>
          <dd className="font-display mt-1.5 text-[1.6rem] leading-none font-bold tracking-[-0.02em] text-white tabular-nums"><CountUp value={value} /></dd>
          {note && <dd className="mt-1 truncate text-[0.75rem] text-white/70">{note}</dd>}
        </div>
      ))}
    </dl>
  );
}

/** A heading with an icon badge, for a list, a grid of cards or a table that has its own card. */
export function SectionTitle({ icon: Icon, tone = 'green', title, description, action, id, className }) {
  return (
    <div className={cx('mb-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2', className)}>
      <div className="flex min-w-0 items-center gap-3">
        {Icon && <span className="icon-chip sm" data-tone={tone}><Icon size={16} strokeWidth={2} aria-hidden /></span>}
        <div className="min-w-0">
          <h2 id={id} className="text-[1.05rem]">{title}</h2>
          {description && <p className="text-ink-soft mt-0.5 text-[0.84rem]">{description}</p>}
        </div>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2">{action}</div>}
    </div>
  );
}

/** The last card of a long form: an optional note or checkbox on the left, the buttons on the right. */
export function FormFooter({ children, actions }) {
  return (
    <div className="panel flex flex-wrap items-center justify-between gap-x-5 gap-y-4 px-5 py-4">
      <div className="min-w-0 flex-1 basis-64">{children}</div>
      <div className="flex flex-wrap gap-2">{actions}</div>
    </div>
  );
}
