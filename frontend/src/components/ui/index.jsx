// Shared interface building blocks. Every dashboard uses these, so spacing, states
// and controls behave the same for every role.
import { Children, cloneElement, forwardRef, isValidElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, Ban, Check, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, CircleDashed, CircleDot,
  Clock3, Eye, EyeOff, Info, LoaderCircle, Search, TriangleAlert, Truck, X,
} from 'lucide-react';
import { STATUS } from '../../lib/constants.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { hoursLeftText } from '../../lib/format.js';

export const cx = (...parts) => parts.filter(Boolean).join(' ');

// ---------------------------------------------------------------- buttons

export function Button({ variant = 'primary', size, loading, disabled, className, children, type = 'button', ...props }) {
  return (
    <button type={type} className={cx('btn', `btn-${variant}`, size && `btn-${size}`, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <LoaderCircle size={16} className="spin" aria-hidden />}
      {children}
    </button>
  );
}

export function ButtonLink({ variant = 'primary', size, className, ...props }) {
  return <Link className={cx('btn', `btn-${variant}`, size && `btn-${size}`, className)} {...props} />;
}

// ---------------------------------------------------------------- forms

/** Label + control + hint + error, wired together for screen readers. */
export function Field({ label, hint, error, optional, className, children }) {
  const t = useT();
  const id = useId();
  const child = Children.only(children);
  const describedBy = cx(hint && `${id}-hint`, error && `${id}-error`) || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
        {optional && <span className="ml-1.5 font-normal text-ink-soft">{t('optional')}</span>}
      </label>
      {isValidElement(child) && cloneElement(child, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })}
      {hint && <p id={`${id}-hint`} className="mt-1.5 text-[0.83rem] text-ink-soft">{hint}</p>}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1.5 text-[0.83rem] font-medium text-danger">
          <CircleAlert size={14} className="mt-0.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cx('input', className)} {...props} />;
});

export function Textarea({ className, ...props }) {
  return <textarea className={cx('input', className)} {...props} />;
}

export function Select({ className, options, placeholder, children, ...props }) {
  return (
    <select className={cx('input', className)} {...props}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options?.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      {children}
    </select>
  );
}

export function PasswordInput(props) {
  const t = useT();
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} className="pr-12" />
      <button type="button" onClick={() => setShown((s) => !s)} className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center text-ink-soft hover:text-ink" aria-label={shown ? t('Hide password') : t('Show password')} aria-pressed={shown}>
        {shown ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
      </button>
    </div>
  );
}

export function Checkbox({ label, hint, error, className, ...props }) {
  return (
    <div className={className}>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" className="mt-1 size-[1.15rem] shrink-0 cursor-pointer" aria-invalid={error ? true : undefined} {...props} />
        <span className="text-[0.93rem]">
          {label}
          {hint && <span className="mt-0.5 block text-[0.83rem] text-ink-soft">{hint}</span>}
        </span>
      </label>
      {error && <p className="mt-1 ml-8 text-[0.83rem] font-medium text-danger">{error}</p>}
    </div>
  );
}

export function FormError({ error }) {
  if (!error) return null;
  const extra = Array.isArray(error.details) && error.details.length > 1 ? error.details : null;
  return (
    <Notice tone="bad" title={error.message ?? String(error)} role="alert">
      {extra && <ul className="mt-1 list-disc pl-5">{extra.map((d, i) => <li key={i}>{d.field ? `${d.field.split('.').pop()}: ` : ''}{d.message}</li>)}</ul>}
    </Notice>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search', label = 'Search' }) {
  return (
    <div className="relative w-full min-w-0 sm:w-auto sm:max-w-xs sm:flex-1">
      <Search size={17} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" aria-hidden />
      <input type="search" className="input !pl-10" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={label} />
    </div>
  );
}

/** Filter tabs. options: [value, label, count?] */
export function Tabs({ value, onChange, options, label = 'Filter' }) {
  return (
    <div role="group" aria-label={label} className="segmented inline-flex max-w-full gap-0.5 overflow-x-auto">
      {options.map(([v, text, count]) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className="flex shrink-0 cursor-pointer items-center gap-2 rounded-sm px-3.5 py-1.5 text-[0.85rem] font-semibold whitespace-nowrap"
        >
          {text}
          {count !== undefined && count !== null && <span className="text-xs tabular-nums opacity-70">{count}</span>}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- status

const TONE = {
  neutral: ['bg-sand text-ink-soft', CircleDashed],
  info: ['bg-green-soft text-green-deep', CircleDot],
  active: ['bg-clay-soft text-clay-ink', Truck],
  good: ['bg-green text-cream', CheckCircle2],
  warn: ['bg-warn-soft text-warn', Clock3],
  bad: ['bg-danger-soft text-danger', Ban],
};

export function Tag({ tone = 'neutral', icon, children, className }) {
  const [classes, DefaultIcon] = TONE[tone];
  const Icon = icon === false ? null : icon ?? DefaultIcon;
  return (
    <span data-tone={tone} className={cx('tag inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[0.78rem] font-semibold', classes, className)}>
      {Icon && <Icon size={13} aria-hidden />}
      {children}
    </span>
  );
}

export function Status({ value, label }) {
  const t = useT();
  const [text, tone] = STATUS[value] ?? [value, 'neutral'];
  return <Tag tone={tone}>{t(label ?? text)}</Tag>;
}

export function Urgency({ hoursLeft, nearExpiry }) {
  const t = useT();
  if (hoursLeft === undefined || hoursLeft === null) return null;
  if (nearExpiry) return <Tag tone="bad" icon={TriangleAlert}>{t('Urgent')}: {hoursLeftText(hoursLeft)}</Tag>;
  return <Tag tone={hoursLeft <= 0 ? 'neutral' : 'info'} icon={Clock3}>{hoursLeftText(hoursLeft)}</Tag>;
}

// ---------------------------------------------------------------- layout pieces

export function PageHeader({ title, description, actions, back, icon: Icon }) {
  return (
    <header className="mb-6">
      {back && (
        <Link to={back[0]} className="text-ink-soft hover:text-ink mb-4 inline-flex items-center gap-1.5 rounded-full border border-line bg-[var(--color-surface)] px-3 py-1 text-sm font-semibold transition-colors hover:border-sand-deep">
          <ArrowLeft size={15} aria-hidden /> {back[1]}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-start gap-3.5">
          {Icon && <span className="icon-chip mt-1" data-tone="green"><Icon size={19} strokeWidth={2} aria-hidden /></span>}
          <div className="min-w-0">
            <h1 className="text-[1.6rem] font-bold sm:text-[1.9rem]">{title}</h1>
            {description && <p className="mt-1.5 max-w-[68ch] text-ink-soft">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </header>
  );
}

export function Section({ title, description, actions, children, className }) {
  return (
    <section className={cx('mb-8', className)}>
      {(title || actions) && (
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            {title && <h2 className="text-[1.25rem] font-bold">{title}</h2>}
            {description && <p className="mt-0.5 max-w-[70ch] text-sm text-ink-soft">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Panel({ className, children, pad = true, ...props }) {
  return <div className={cx('panel', pad && 'panel-pad', className)} {...props}>{children}</div>;
}

/**
 * One calm strip of figures divided by hairlines. The only colour is the small icon.
 * items: { label, value, note, tone, icon }
 */
/** A number that counts up once when it first appears (text values are shown as they are). */
export function CountUp({ value, duration = 700 }) {
  const target = typeof value === 'number' ? value : Number(String(value ?? '').replace(/,/g, ''));
  const numeric = value !== null && value !== undefined && value !== '' && Number.isFinite(target) && /^[\d,.]+$/.test(String(value));
  const [shown, setShown] = useState(numeric ? 0 : target);
  // A refresh animates from the number already on screen, not from 0 again
  const last = useRef(0);
  useEffect(() => {
    if (!numeric) return undefined;
    const from = last.current;
    last.current = target;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || from === target) { setShown(target); return undefined; }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const p = Math.min(1, (now - start) / duration);
      setShown(from + (target - from) * (1 - (1 - p) ** 3));
      if (p < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, numeric, duration]);
  if (!numeric) return value;
  const decimals = (String(value).split('.')[1] ?? '').length;
  return Number(shown.toFixed(decimals)).toLocaleString('en-PK', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

const CHIP_TONES = ['green', 'clay', 'blue', 'violet'];

/**
 * Key numbers as stat cards: an icon badge, the number (counts up) and a short note.
 * items: { label, value, note, tone: 'bad' | 'warn', icon, chip: 'green' | 'clay' | 'blue' | 'violet' | 'red' }
 */
export function Figures({ items, className }) {
  const shown = items.filter(Boolean);
  return (
    <dl className={cx('stagger grid grid-cols-2 gap-3 sm:gap-4', shown.length >= 4 ? 'lg:grid-cols-4' : shown.length === 3 ? 'lg:grid-cols-3' : '', shown.length === 5 && 'xl:grid-cols-5', className)}>
      {shown.map((item, i) => {
        const Icon = item.icon;
        const chip = item.chip ?? (item.tone === 'bad' ? 'red' : item.tone === 'warn' ? 'clay' : CHIP_TONES[i % CHIP_TONES.length]);
        return (
          <div key={item.label} className={cx('panel panel-link stat-card min-w-0 p-4 sm:p-5', i === 0 && shown.length % 2 === 1 && 'max-sm:col-span-2')}>
            <dt className="flex items-center justify-between gap-2">
              <span className="text-ink-soft text-[0.8rem] font-semibold">{item.label}</span>
              {Icon && <span className="icon-chip sm" data-tone={chip}><Icon size={16} strokeWidth={2} aria-hidden /></span>}
            </dt>
            <dd className={cx('font-display mt-3 text-[1.9rem] leading-none font-bold tracking-[-0.03em] tabular-nums', item.tone === 'bad' && 'text-danger', item.tone === 'warn' && 'text-clay-ink')}><CountUp value={item.value} /></dd>
            {item.note && <dd className="text-ink-soft mt-2 text-[0.78rem]">{item.note}</dd>}
          </div>
        );
      })}
    </dl>
  );
}

/** Label / value pairs. items: [label, value]; empty values are skipped. */
export function Facts({ items, columns = 2, className }) {
  return (
    <dl className={cx('grid gap-x-8 gap-y-4', columns === 2 && 'sm:grid-cols-2', columns === 3 && 'sm:grid-cols-2 lg:grid-cols-3', className)}>
      {items.filter((i) => i && i[1] !== null && i[1] !== undefined && i[1] !== '').map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="text-[0.8rem] font-semibold text-ink-soft">{label}</dt>
          <dd className="mt-0.5 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Notice({ tone = 'info', title, children, action, className, role }) {
  const styles = {
    info: ['bg-green-soft text-green-deep', Info],
    warn: ['bg-warn-soft text-warn', TriangleAlert],
    bad: ['bg-danger-soft text-danger', CircleAlert],
    good: ['bg-green text-cream', CheckCircle2],
    sand: ['bg-sand text-ink', Info],
  };
  const [classes, Icon] = styles[tone];
  return (
    <div role={role} className={cx('flex flex-wrap items-start gap-3 rounded-md px-4 py-3 text-[0.93rem]', classes, className)}>
      <Icon size={19} className="mt-0.5 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div>{children}</div>}
      </div>
      {action}
    </div>
  );
}

// ---------------------------------------------------------------- loading, empty, error

/** A grey placeholder bar while content loads. */
export function Skeleton({ className, style }) {
  return <span aria-hidden className={cx('skeleton block', className)} style={style} />;
}

/** Loading: placeholder lines shaped like the content that is coming (spinner for small spots). */
export function Loading({ label = 'Loading', className, lines = 3, spinner }) {
  const t = useT();
  label = t(label);
  if (spinner) {
    return (
      <div className={cx('flex items-center justify-center gap-3 py-14 text-ink-soft', className)} role="status">
        <LoaderCircle size={22} className="spin" aria-hidden />
        <span>{label}…</span>
      </div>
    );
  }
  return (
    <div className={cx('grid gap-3 py-4', className)} role="status" aria-live="polite">
      <span className="sr-only">{label}…</span>
      <Skeleton className="h-6 w-2/5" />
      {Array.from({ length: lines }, (_, i) => <Skeleton key={i} className="h-16 w-full" style={{ opacity: 1 - i * 0.2 }} />)}
    </div>
  );
}

/**
 * Nothing to show, and what to do about it. tips: short reasons/next steps shown as a list,
 * e.g. ["You see tasks of NGOs that approved you", "Apply to more NGOs on My NGOs"].
 */
export function EmptyState({ title, children, action, icon: Icon = CircleDashed, compact, tips }) {
  return (
    <div className={cx('fade-in flex flex-col items-center rounded-lg border border-dashed border-sand-deep px-6 text-center', compact ? 'py-7' : 'py-12')}>
      <span className={cx('bg-clay-soft text-clay-ink mb-3 grid place-items-center rounded-full', compact ? 'size-11' : 'size-14')}><Icon size={compact ? 20 : 26} aria-hidden /></span>
      <p className="font-display text-lg font-bold">{title}</p>
      {children && <p className="mt-1 max-w-[52ch] text-sm text-ink-soft">{children}</p>}
      {tips?.length > 0 && (
        <ul className="mt-3 grid max-w-[52ch] gap-1.5 text-left text-sm">
          {tips.map((tip) => <li key={typeof tip === 'string' ? tip : tip.key} className="flex gap-2"><CheckCircle2 size={15} className="text-green mt-0.5 shrink-0" aria-hidden /><span>{tip}</span></li>)}
        </ul>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/**
 * A step-by-step progress bar. steps: [{ label, state: 'done' | 'current' | 'next' | 'ended' }].
 * The filled line grows with a transition as the task moves on.
 */
export function ProgressSteps({ steps, label = 'Progress', className }) {
  const done = steps.filter((s) => s.state === 'done').length;
  const current = steps.findIndex((s) => s.state === 'current');
  const reachedIndex = current >= 0 ? current : Math.max(0, done - 1);
  const pct = steps.length > 1 ? (reachedIndex / (steps.length - 1)) * 100 : 100;
  const ended = steps.some((s) => s.state === 'ended');
  return (
    <div className={cx('relative', className)} aria-label={label}>
      <div className="bg-line absolute top-[15px] right-[calc(100%/var(--n)/2)] left-[calc(100%/var(--n)/2)] h-[3px] rounded-full" style={{ '--n': steps.length }} aria-hidden>
        <div className={cx('steps-bar h-full rounded-full', ended ? 'bg-danger' : 'bg-green')} style={{ width: `${pct}%` }} />
      </div>
      <ol className="relative grid" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <li key={s.label} className="flex flex-col items-center gap-1.5 text-center" aria-current={s.state === 'current' ? 'step' : undefined}>
            <span className={cx('grid size-8 place-items-center rounded-full border-2 text-[0.8rem] font-bold transition-colors duration-300',
              s.state === 'done' && 'bg-green border-green text-white',
              s.state === 'current' && 'border-green bg-[var(--color-surface)] text-green ring-4 ring-green-soft',
              s.state === 'next' && 'border-sand-deep bg-[var(--color-surface)] text-ink-soft',
              s.state === 'ended' && 'bg-danger border-danger text-white')}>
              {s.state === 'done' ? <Check size={15} aria-hidden /> : s.state === 'ended' ? <X size={15} aria-hidden /> : i + 1}
            </span>
            <span className={cx('text-[0.75rem] leading-tight sm:text-[0.8rem]', s.state === 'current' ? 'font-semibold text-ink' : 'text-ink-soft')}>{s.label}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  const t = useT();
  return (
    <div role="alert" className="flex flex-col items-center rounded-lg border border-[#e6bdb8] bg-danger-soft px-6 py-9 text-center">
      <CircleAlert size={26} className="mb-2 text-danger" aria-hidden />
      <p className="max-w-[60ch] font-semibold text-danger">{error?.message ?? t('Something went wrong')}</p>
      {onRetry && <Button variant="quiet" size="sm" className="mt-4" onClick={onRetry}>{t('Try again')}</Button>}
    </div>
  );
}

function RefreshNote() {
  const t = useT();
  return t('Could not refresh. Showing the last data received.');
}

/** Renders the right state for a useApi() result. children(data) draws the content. */
export function Async({ query, children, loadingLabel }) {
  if (query.loading) return <Loading label={loadingLabel} />;
  if (query.error && query.data === undefined) return <ErrorState error={query.error} onRetry={query.reload} />;
  if (query.data === undefined) return null;
  return (
    <div className="fade-in">
      {query.error && <Notice tone="warn" className="mb-4" title={<RefreshNote />}>{query.error.message}</Notice>}
      {children(query.data)}
    </div>
  );
}

// ---------------------------------------------------------------- table

export function Pagination({ page, pages, onChange, total }) {
  const t = useT();
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm" aria-label={t('Pages')}>
      <span className="text-ink-soft tabular-nums">{t('{total} results · page {page} of {pages}', { total, page, pages })}</span>
      <div className="flex gap-2">
        <Button variant="quiet" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} aria-hidden />{t('Previous')}</Button>
        <Button variant="quiet" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>{t('Next')}<ChevronRight size={16} aria-hidden /></Button>
      </div>
    </nav>
  );
}

/** Client-side pagination: the API returns whole lists (up to 200 rows). */
export function usePages(rows, size = 12) {
  const [page, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const safe = Math.min(page, pages);
  const slice = useMemo(() => rows.slice((safe - 1) * size, safe * size), [rows, safe, size]);
  return { slice, page: safe, pages, setPage, total: rows.length };
}

/** columns: [{ header, cell(row), className, align }] */
export function DataTable({ columns, rows, empty, rowKey = (r) => r.id, pageSize = 12, caption, onRowClick, rowLabel }) {
  const t = useT();
  const { slice, ...paging } = usePages(rows, pageSize);
  if (rows.length === 0) return empty ?? <EmptyState title="Nothing here yet" />;
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="data stack">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead><tr>{columns.map((c) => <th key={c.header} scope="col" className={cx(c.align === 'right' && 'text-right')}>{c.header || <span className="sr-only">{t('Actions')}</span>}</th>)}</tr></thead>
          <tbody>
            {slice.map((row) => (
              <tr key={rowKey(row)} className={cx(onRowClick && 'row-click')}
                {...(onRowClick ? {
                  tabIndex: 0,
                  'aria-label': rowLabel?.(row),
                  onClick: (e) => { if (!e.target.closest('button, a, input, select, label, textarea')) onRowClick(row); },
                  onKeyDown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onRowClick(row); } },
                } : {})}>
                {columns.map((c) => <td key={c.header} data-label={c.header} className={cx(c.className, c.align === 'right' && 'md:text-right')}><div>{c.cell(row)}</div></td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pagination {...paging} onChange={paging.setPage} />
    </div>
  );
}

// ---------------------------------------------------------------- dialogs

/** Native <dialog>: focus is trapped and Escape closes it. */
export function Modal({ open, onClose, title, children, wide }) {
  const t = useT();
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (open && el && !el.open) el.showModal();
  }, [open]);
  if (!open) return null;
  return (
    <dialog ref={ref} className={cx('modal', wide && 'wide')} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }} onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="p-5 sm:p-6">
        <div className="mb-4 flex items-start justify-between gap-4">
          <h2 id={titleId} className="text-xl font-bold">{title}</h2>
          <button type="button" onClick={onClose} className="-mt-1 -mr-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-ink-soft hover:bg-sand" aria-label={t('Close dialog')}>
            <X size={18} aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/**
 * Confirmation, optionally with a reason. reason: { label, required, minLength }
 * onConfirm(reason) should resolve to true to close the dialog.
 */
export function ConfirmDialog({ open, onClose, title, children, confirmLabel, danger, reason, onConfirm, pending }) {
  const t = useT();
  const [text, setText] = useState('');
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (open) { setText(''); setTouched(false); }
  }, [open]);
  const min = reason?.required ? reason.minLength ?? 3 : 0;
  const invalid = reason && text.trim().length < min;
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (invalid) { setTouched(true); return; }
          if (await onConfirm(text.trim())) onClose();
        }}
        noValidate
      >
        {children && <div className="mb-4 text-ink-soft">{children}</div>}
        {reason && (
          <Field label={reason.label} optional={!reason.required} error={touched && invalid ? t('Write at least {n} characters', { n: min }) : null} className="mb-4">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={reason.maxLength ?? 300} />
          </Field>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>{t('Go back')}</Button>
          <Button type="submit" variant={danger ? 'danger' : 'primary'} loading={pending}>{confirmLabel}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** A horizontal meter, used for how much of a quantity is spoken for. parts: { value, className, label } */
export function QuantityBar({ total, parts, label }) {
  const used = parts.filter((p) => p.value > 0);
  return (
    <div>
      <div className="flex h-1.5 gap-0.5 overflow-hidden rounded-full bg-sand" role="img" aria-label={`${label}: ${used.map((p) => `${p.value} ${p.label}`).join(', ') || 'nothing yet'} of ${total}`}>
        {used.map((p) => <span key={p.label} className={p.className} style={{ width: `${Math.min(100, (p.value / (total || 1)) * 100)}%` }} />)}
      </div>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[0.8rem] text-ink-soft">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className={cx('size-2.5 rounded-[3px]', p.className)} aria-hidden />
            <span className="tabular-nums">{p.value}</span> {p.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
