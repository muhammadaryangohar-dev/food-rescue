// Shared interface building blocks. Every dashboard uses these, so spacing, states
// and controls behave the same for every role.
import { Children, cloneElement, forwardRef, isValidElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft, Ban, CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, CircleDashed, CircleDot,
  Clock3, Eye, EyeOff, Info, LoaderCircle, Search, TriangleAlert, Truck, X,
} from 'lucide-react';
import { STATUS } from '../../lib/constants.js';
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
  const id = useId();
  const child = Children.only(children);
  const describedBy = cx(hint && `${id}-hint`, error && `${id}-error`) || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
        {optional && <span className="ml-1.5 font-normal text-ink-soft">optional</span>}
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
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? 'text' : 'password'} className="pr-12" />
      <button type="button" onClick={() => setShown((s) => !s)} className="absolute inset-y-0 right-0 grid w-12 cursor-pointer place-items-center text-ink-soft hover:text-ink" aria-label={shown ? 'Hide password' : 'Show password'} aria-pressed={shown}>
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
  const [text, tone] = STATUS[value] ?? [value, 'neutral'];
  return <Tag tone={tone}>{label ?? text}</Tag>;
}

export function Urgency({ hoursLeft, nearExpiry }) {
  if (hoursLeft === undefined || hoursLeft === null) return null;
  if (nearExpiry) return <Tag tone="bad" icon={TriangleAlert}>Urgent: {hoursLeftText(hoursLeft)}</Tag>;
  return <Tag tone={hoursLeft <= 0 ? 'neutral' : 'info'} icon={Clock3}>{hoursLeftText(hoursLeft)}</Tag>;
}

// ---------------------------------------------------------------- layout pieces

export function PageHeader({ title, description, actions, back }) {
  return (
    <header className="mb-6">
      {back && (
        <Link to={back[0]} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> {back[1]}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="text-[1.55rem] sm:text-[1.8rem]">{title}</h1>
          {description && <p className="mt-1.5 max-w-[68ch] text-ink-soft">{description}</p>}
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
export function Figures({ items, className }) {
  const shown = items.filter(Boolean);
  return (
    <dl className={cx('panel figures grid grid-cols-2 gap-px overflow-hidden !bg-line md:flex', className)}>
      {shown.map((item, i) => {
        const Icon = item.icon;
        return (
          <div key={item.label} className={cx('min-w-0 bg-white px-5 py-4.5 md:flex-1', i === 0 && shown.length % 2 === 1 && 'max-md:col-span-2')}>
            <dt className="text-ink-soft flex items-center gap-2 text-[0.8rem] font-medium">
              {Icon && <Icon size={15} strokeWidth={1.8} className="text-green shrink-0" aria-hidden />}
              {item.label}
            </dt>
            <dd className={cx('font-display mt-2.5 text-[1.85rem] leading-none font-semibold tracking-[-0.025em] tabular-nums', item.tone === 'bad' && 'text-danger', item.tone === 'warn' && 'text-clay-ink')}>{item.value}</dd>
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

export function Loading({ label = 'Loading', className }) {
  return (
    <div className={cx('flex items-center justify-center gap-3 py-14 text-ink-soft', className)} role="status">
      <LoaderCircle size={22} className="spin" aria-hidden />
      <span>{label}…</span>
    </div>
  );
}

export function EmptyState({ title, children, action, icon: Icon = CircleDashed, compact }) {
  return (
    <div className={cx('flex flex-col items-center rounded-lg border border-dashed border-sand-deep px-6 text-center', compact ? 'py-7' : 'py-12')}>
      <Icon size={compact ? 22 : 28} className="mb-3 text-clay-ink" aria-hidden />
      <p className="font-display text-lg font-bold">{title}</p>
      {children && <p className="mt-1 max-w-[52ch] text-sm text-ink-soft">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-lg border border-[#e6bdb8] bg-danger-soft px-6 py-9 text-center">
      <CircleAlert size={26} className="mb-2 text-danger" aria-hidden />
      <p className="max-w-[60ch] font-semibold text-danger">{error?.message ?? 'Something went wrong'}</p>
      {onRetry && <Button variant="quiet" size="sm" className="mt-4" onClick={onRetry}>Try again</Button>}
    </div>
  );
}

/** Renders the right state for a useApi() result. children(data) draws the content. */
export function Async({ query, children, loadingLabel }) {
  if (query.loading) return <Loading label={loadingLabel} />;
  if (query.error && query.data === undefined) return <ErrorState error={query.error} onRetry={query.reload} />;
  if (query.data === undefined) return null;
  return (
    <>
      {query.error && <Notice tone="warn" className="mb-4" title="Could not refresh. Showing the last data received.">{query.error.message}</Notice>}
      {children(query.data)}
    </>
  );
}

// ---------------------------------------------------------------- table

export function Pagination({ page, pages, onChange, total }) {
  if (pages <= 1) return null;
  return (
    <nav className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm" aria-label="Pages">
      <span className="text-ink-soft tabular-nums">{total} results · page {page} of {pages}</span>
      <div className="flex gap-2">
        <Button variant="quiet" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={16} aria-hidden />Previous</Button>
        <Button variant="quiet" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Next<ChevronRight size={16} aria-hidden /></Button>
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
export function DataTable({ columns, rows, empty, rowKey = (r) => r.id, pageSize = 12, caption }) {
  const { slice, ...paging } = usePages(rows, pageSize);
  if (rows.length === 0) return empty ?? <EmptyState title="Nothing here yet" />;
  return (
    <div className="panel overflow-hidden">
      <div className="overflow-x-auto">
        <table className="data stack">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead><tr>{columns.map((c) => <th key={c.header} scope="col" className={cx(c.align === 'right' && 'text-right')}>{c.header || <span className="sr-only">Actions</span>}</th>)}</tr></thead>
          <tbody>
            {slice.map((row) => (
              <tr key={rowKey(row)}>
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
          <button type="button" onClick={onClose} className="-mt-1 -mr-1 grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-ink-soft hover:bg-sand" aria-label="Close dialog">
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
          <Field label={reason.label} optional={!reason.required} error={touched && invalid ? `Write at least ${min} characters` : null} className="mb-4">
            <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={reason.maxLength ?? 300} />
          </Field>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>Go back</Button>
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
