// Small layout pieces shared by the NGO screens (and the shared pages NGOs use), so
// headings, filter bars, form sections and banner figures line up the same way everywhere.
// They only arrange content; no data loading happens here.
import { CountUp, cx } from '../../components/ui/index.jsx';

/** A heading with an icon badge, for a section whose body is its own card (e.g. a table). */
export function SectionTitle({ icon: Icon, tone = 'green', title, description, actions, className, children }) {
  return (
    <section className={cx('mb-6', className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          {Icon && <span className="icon-chip sm" data-tone={tone}><Icon size={16} strokeWidth={2} aria-hidden /></span>}
          <div className="min-w-0">
            <h2 className="text-[1.1rem] font-bold">{title}</h2>
            {description && <p className="text-ink-soft mt-0.5 max-w-[70ch] text-[0.85rem]">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Search and filters in one white card. */
export function FilterBar({ children, className }) {
  return (
    <div className={cx('panel fade-in mb-5 px-3 py-3 sm:px-4', className)}>
      <div className="toolbar !mb-0">{children}</div>
    </div>
  );
}

/** A titled group of form fields; fields sit in two columns on wide screens. */
export function FormSection({ icon: Icon, tone = 'green', title, description, children, className }) {
  return (
    <fieldset className={cx('border-line min-w-0 border-t pt-5 first:border-t-0 first:pt-0', className)}>
      <legend className="sr-only">{title}</legend>
      <div className="mb-4 flex items-center gap-3" aria-hidden>
        {Icon && <span className="icon-chip sm" data-tone={tone}><Icon size={16} strokeWidth={2} /></span>}
        <div className="min-w-0">
          <p className="font-display text-[0.98rem] font-semibold">{title}</p>
          {description && <p className="text-ink-soft text-[0.82rem]">{description}</p>}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

/** Two to four key numbers inside the green welcome banner (white text). */
export function HeroStats({ items }) {
  const shown = items.filter(Boolean);
  return (
    <dl className="stagger grid grid-cols-2 gap-2.5 sm:gap-3 md:grid-cols-4">
      {shown.map(({ label, value, icon: Icon }) => (
        <div key={label} className="min-w-0 rounded-2xl border border-white/15 bg-white/10 px-3.5 py-3 backdrop-blur-sm">
          <dt className="flex items-center gap-1.5 text-[0.76rem] font-semibold text-white/75">
            {Icon && <Icon size={14} aria-hidden />}<span className="truncate">{label}</span>
          </dt>
          <dd className="font-display mt-1 truncate text-[1.45rem] leading-tight font-bold text-white tabular-nums"><CountUp value={value} /></dd>
        </div>
      ))}
    </dl>
  );
}
