// Pickup and delivery codes (2026-12-13 rules). Codes are made when the collector presses
// "I have arrived": at the restaurant the COLLECTOR sees the pickup code and shows it to the
// restaurant, which enters it; at the NGO the NGO sees the delivery code and reads it to the
// collector, who enters it. Both sides then confirm how many servings changed hands.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Lock, MapPinned } from 'lucide-react';
import { taskApi } from '../../api/index.js';
import { useAction } from '../../context/ToastContext.jsx';
import { Button, Field, Input, Notice, cx } from '../ui/index.jsx';
import { ReasonPicker, reasonBody } from './Documents.jsx';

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
 * action: 'pickup' | 'deliver' (with the 6-digit code) or 'pickupCount' | 'deliveryCount'
 * (the other side's own count, no code). `max` is the most servings that can be recorded,
 * `expected` what should change hands: entering less asks for a reason (change list items
 * 58-60). Wrong codes show the tries left; the fifth wrong one locks the task (423).
 */
export function CodeEntry({ taskId, type, action = type, max, expected = max, onDone, giver, quantityLabel, quantityHint, submitLabel }) {
  const [code, setCode] = useState('');
  const [quantity, setQuantity] = useState(String(expected));
  const [reason, setReason] = useState({});
  const [problem, setProblem] = useState(null);
  const [run, pending] = useAction();
  const withCode = action === 'pickup' || action === 'deliver';
  const pickupSide = action === 'pickup' || action === 'pickupCount';
  const q = Number(quantity);
  const short = Number.isInteger(q) && q < expected;

  const submit = (e) => {
    e.preventDefault();
    if (withCode && !/^\d{6}$/.test(code)) return setProblem({ field: 'code', message: 'The code has 6 digits' });
    if (!Number.isInteger(q) || q < 0 || q > max) return setProblem({ field: 'quantity', message: `Enter a whole number from 0 to ${max}` });
    if (short && !reason.reasonCode) return setProblem({ field: 'reason', message: 'Choose a reason' });
    if (short && reason.reasonCode === 'OTHER' && !(reason.note ?? '').trim()) return setProblem({ field: 'reason', message: 'Write a short note' });
    setProblem(null);
    const extra = short ? reasonBody(reason) : {};
    const call = {
      pickup: () => taskApi.pickup(taskId, code, q, extra),
      deliver: () => taskApi.deliver(taskId, code, q, extra),
      pickupCount: () => taskApi.pickupCount(taskId, q, extra),
      deliveryCount: () => taskApi.deliveryCount(taskId, q, extra),
    }[action];
    return run(call, {
      success: (r) => (r.alreadyRecorded ? 'This was already recorded.' : withCode ? (pickupSide ? `Pickup confirmed: ${q} servings.` : `Delivery confirmed: ${q} servings. Thank you.`) : `Your count is saved: ${q} servings.`),
      onDone: async () => { setCode(''); await onDone?.(); },
      onError: async (err) => {
        if (err.code === 'WRONG_CODE') {
          setProblem({ field: 'code', message: err.message });
          setCode('');
          return true;
        }
        if (err.details?.code === 'REASON_REQUIRED') {
          setProblem({ field: 'reason', message: err.message });
          return true;
        }
        if (err.status === 423 || err.status === 410) await onDone?.(); // task is now locked, or the code ran out
        return false;
      },
    });
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4">
      {withCode && (
        <Field label={pickupSide ? 'Pickup code' : 'Delivery code'} hint={giver ? `Ask ${giver} for the 6-digit code.` : undefined} error={problem?.field === 'code' ? problem.message : null}>
          <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="!h-14 text-center font-mono !text-2xl tracking-[0.35em]" />
        </Field>
      )}
      <Field
        label={quantityLabel ?? (pickupSide ? 'Servings picked up' : 'Servings delivered')}
        hint={quantityHint ?? (pickupSide ? 'If there is less food than offered, enter what actually changed hands.' : 'Enter what arrived. Any shortfall is recorded and reported.')}
        error={problem?.field === 'quantity' ? problem.message : null}
      >
        <Input type="number" inputMode="numeric" min={0} max={max} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </Field>
      {short && (
        <div className="bg-sand rounded-lg p-4">
          <p className="mb-3 text-sm font-semibold">That is less than the {expected} servings expected. Say why.</p>
          <ReasonPicker list="handoverShortfall" value={reason} onChange={setReason} label="Reason" />
          {problem?.field === 'reason' && <p className="text-danger mt-2 text-sm" role="alert">{problem.message}</p>}
        </div>
      )}
      <Button type="submit" size="lg" loading={!!pending}>{submitLabel ?? (withCode ? (pickupSide ? 'Confirm pickup' : 'Confirm delivery') : 'Save my count')}</Button>
    </form>
  );
}

/** "I have arrived": makes a fresh code at that stop (pickup code for the collector, delivery code for the NGO). */
export function ArrivedButton({ taskId, stop, onDone, again }) {
  const [run, pending] = useAction();
  const where = stop === 'PICKUP' ? 'the restaurant' : 'the NGO';
  return (
    <Button size={again ? 'sm' : 'lg'} variant={again ? 'quiet' : 'primary'} className={again ? '' : 'w-full'} loading={!!pending}
      onClick={() => run(() => taskApi.arrived(taskId, stop), {
        success: stop === 'PICKUP' ? 'Your pickup code is ready. Show it to the restaurant.' : 'The NGO now has the delivery code. Ask them to read it to you.',
        onDone,
      })}
    >
      <MapPinned size={again ? 14 : 18} aria-hidden />{again ? 'Get a new code' : `I have arrived at ${where}`}
    </Button>
  );
}

export function LockedNotice({ admin }) {
  return (
    <Notice tone="bad" title="This task is locked">
      <span className="inline-flex items-start gap-1.5"><Lock size={14} className="mt-1" aria-hidden />Too many wrong codes were entered. {admin ? 'Unlock it once you have confirmed what happened.' : 'An administrator must unlock it before the handover can continue.'}</span>
    </Notice>
  );
}
