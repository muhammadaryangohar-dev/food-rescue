// Pickup and delivery codes. The donor sees the pickup code, the NGO sees the
// delivery code, and the collector types in what they are told face to face.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Lock } from 'lucide-react';
import { taskApi } from '../../api/index.js';
import { useAction } from '../../context/ToastContext.jsx';
import { Button, Field, Input, Notice, cx } from '../ui/index.jsx';

// Both codes look alike; the label and a small dot say which is which
const CODE_DOT = { pickup: 'bg-clay', delivery: 'bg-green' };

export function CodeTicket({ code, kind, hint, compact }) {
  return (
    <div className={cx('code-surface rounded-lg border', compact ? 'px-4 py-3' : 'px-5 py-4')}>
      <p className="text-ink-soft flex items-center gap-2 text-[0.82rem] font-semibold">
        <span className={cx('size-1.5 rounded-full', CODE_DOT[kind])} aria-hidden />
        <KeyRound size={14} aria-hidden /> {kind === 'pickup' ? 'Pickup code' : 'Delivery code'}
      </p>
      <p className={cx('text-ink font-mono font-semibold tracking-[0.24em]', compact ? 'mt-0.5 text-2xl' : 'mt-1 text-[2.1rem]')} aria-label={code.split('').join(' ')}>{code}</p>
      {hint && <p className="text-ink-soft mt-1 text-[0.83rem]">{hint}</p>}
    </div>
  );
}

/**
 * One batch of food in a list: how much, who, status chips and, when this user may
 * see it, the code. Adapts to the width of whatever holds it.
 */
export function HandoverRow({ quantity, title, subtitle, meta, code, kind, to, linkLabel, trail, children }) {
  return (
    <li className="@container">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
        <p className="w-12 shrink-0 self-start pt-0.5 text-center">
          <span className="font-display block text-[1.45rem] leading-none font-semibold tabular-nums">{quantity}</span>
          <span className="text-ink-soft text-[0.68rem]">servings</span>
        </p>
        <div className="min-w-0 flex-1 basis-40">
          <h3 className="line-clamp-2 text-[0.93rem] leading-snug break-words" title={title}>{title}</h3>
          <p className="line-clamp-2 text-[0.87rem]" title={subtitle}>{subtitle}</p>
          {meta && <p className="text-ink-soft text-[0.79rem]">{meta}</p>}
          {trail && <div className="mt-2">{trail}</div>}
          <div className="mt-2 flex flex-wrap items-center gap-1.5">{children}</div>
        </div>
        <div className="flex w-full flex-wrap items-center justify-between gap-3 @xl:w-auto @xl:flex-col @xl:items-end @xl:justify-center @xl:gap-2">
          {code && (
            <div className="code-surface rounded-md border px-3.5 py-1.5">
              <p className="text-ink-soft flex items-center gap-1.5 text-[0.68rem] font-medium"><span className={cx('size-1.5 rounded-full', CODE_DOT[kind])} aria-hidden />{kind === 'pickup' ? 'Pickup code' : 'Delivery code'}</p>
              <p className="font-mono text-[1.05rem] font-semibold tracking-[0.18em]" aria-label={code.split('').join(' ')}>{code}</p>
            </div>
          )}
          <Link className="text-green hover:text-green-deep text-[0.83rem] font-semibold whitespace-nowrap hover:underline" to={to}>{linkLabel}</Link>
        </div>
      </div>
    </li>
  );
}

/**
 * type: 'pickup' | 'deliver'. `max` is the most servings that can be recorded.
 * Wrong codes show the tries left; the fifth wrong one locks the task (423).
 */
export function CodeEntry({ taskId, type, max, onDone, giver }) {
  const [code, setCode] = useState('');
  const [quantity, setQuantity] = useState(String(max));
  const [problem, setProblem] = useState(null);
  const [run, pending] = useAction();
  const pickup = type === 'pickup';

  const submit = (e) => {
    e.preventDefault();
    const q = Number(quantity);
    if (!/^\d{6}$/.test(code)) return setProblem({ field: 'code', message: 'The code has 6 digits' });
    if (!Number.isInteger(q) || q < 1 || q > max) return setProblem({ field: 'quantity', message: `Enter a whole number from 1 to ${max}` });
    setProblem(null);
    return run(() => (pickup ? taskApi.pickup : taskApi.deliver)(taskId, code, q), {
      success: (r) => (r.alreadyRecorded ? 'This handover was already recorded.' : pickup ? `Pickup confirmed: ${q} servings.` : `Delivery confirmed: ${q} servings. Thank you.`),
      onDone: async () => { setCode(''); await onDone?.(); },
      onError: async (err) => {
        if (err.code === 'WRONG_CODE') {
          setProblem({ field: 'code', message: err.message });
          setCode('');
          return true;
        }
        if (err.status === 423 || err.status === 410) await onDone?.(); // task is now locked or expired
        return false;
      },
    });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      <Field label={pickup ? 'Pickup code' : 'Delivery code'} hint={`Ask ${giver} for the 6-digit code.`} error={problem?.field === 'code' ? problem.message : null}>
        <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="!h-14 text-center font-mono !text-2xl tracking-[0.35em]" />
      </Field>
      <Field
        label={pickup ? 'Servings picked up' : 'Servings delivered'}
        hint={pickup ? 'If there is less food than offered, enter what you actually collected.' : 'Enter what arrived. Any shortfall is recorded as lost on the way.'}
        error={problem?.field === 'quantity' ? problem.message : null}
      >
        <Input type="number" inputMode="numeric" min={1} max={max} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" loading={!!pending}>{pickup ? 'Confirm pickup' : 'Confirm delivery'}</Button>
    </form>
  );
}

export function LockedNotice({ admin }) {
  return (
    <Notice tone="bad" title="This task is locked">
      <span className="inline-flex items-start gap-1.5"><Lock size={14} className="mt-1" aria-hidden />Too many wrong codes were entered. {admin ? 'Unlock it once you have confirmed what happened.' : 'An administrator must unlock it before the handover can continue.'}</span>
    </Notice>
  );
}
