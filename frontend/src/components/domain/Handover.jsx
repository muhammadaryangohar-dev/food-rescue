// Pickup and delivery codes (2026-12-13 rules). Codes are made when the collector presses
// "I have arrived": at the restaurant the COLLECTOR sees the pickup code and shows it to the
// restaurant, which enters it; at the NGO the NGO sees the delivery code and reads it to the
// collector, who enters it. Both sides then confirm how many servings changed hands.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound, Lock, MapPinned } from 'lucide-react';
import { taskApi } from '../../api/index.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { Button, Field, Input, Notice, cx } from '../ui/index.jsx';
import { ReasonPicker, reasonBody, reasonProblem } from './Documents.jsx';

// Both codes look alike; the label and a small dot say which is which
const CODE_DOT = { pickup: 'bg-clay', delivery: 'bg-green' };

export function CodeTicket({ code, kind, hint, compact }) {
  const t = useT();
  return (
    <div className={cx('code-surface pop-in relative overflow-hidden rounded-lg border', compact ? 'py-3 pr-4 pl-5' : 'py-4 pr-5 pl-6')}>
      <span className={cx('absolute inset-y-0 left-0 w-1.5', CODE_DOT[kind])} aria-hidden />
      <p className="text-ink-soft flex items-center gap-2 text-[0.82rem] font-semibold">
        <KeyRound size={14} aria-hidden /> {kind === 'pickup' ? t('Pickup code') : t('Delivery code')}
      </p>
      {compact ? (
        <p className="text-ink mt-0.5 font-mono text-2xl font-semibold tracking-[0.24em]" aria-label={code.split('').join(' ')}>{code}</p>
      ) : (
        // One box per digit, so the code is easy to read out loud or across a counter
        <p className="text-ink mt-2.5 grid max-w-[21rem] grid-cols-6 gap-1.5 font-mono text-[1.75rem] leading-none font-bold sm:text-[2rem]" aria-label={code.split('').join(' ')}>
          <span className="sr-only">{code.split('').join(' ')}</span>
          {code.split('').map((digit, i) => <span key={i} aria-hidden className="bg-sand border-line grid h-14 place-items-center rounded-md border sm:h-16">{digit}</span>)}
        </p>
      )}
      {hint && <p className="text-ink-soft mt-2.5 text-[0.83rem]">{hint}</p>}
    </div>
  );
}

/**
 * One batch of food in a list: how much, who, status chips and, when this user may
 * see it, the code. Adapts to the width of whatever holds it.
 */
export function HandoverRow({ quantity, title, subtitle, meta, code, kind, to, linkLabel, trail, children }) {
  const t = useT();
  return (
    <li className="@container">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-5 py-4">
        <p className="w-12 shrink-0 self-start pt-0.5 text-center">
          <span className="font-display block text-[1.45rem] leading-none font-semibold tabular-nums">{quantity}</span>
          <span className="text-ink-soft text-[0.68rem]">{t('servings')}</span>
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
              <p className="text-ink-soft flex items-center gap-1.5 text-[0.68rem] font-medium"><span className={cx('size-1.5 rounded-full', CODE_DOT[kind])} aria-hidden />{kind === 'pickup' ? t('Pickup code') : t('Delivery code')}</p>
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
 * `expected` what should change hands (for a second count: the other side's count) and
 * `offered` the servings on the offer. Like the server, a count that differs from `expected`
 * or is below `offered` needs a reason (change list items 58-60). Wrong codes show the tries
 * left; the fifth wrong one locks the task (423). The count starts at `expected` and does not
 * follow later changes, so callers key the component by it.
 */
export function CodeEntry({ taskId, type, action = type, max, expected = max, offered = expected, onDone, giver, quantityLabel, quantityHint, submitLabel }) {
  const t = useT();
  const [code, setCode] = useState('');
  const [quantity, setQuantity] = useState(String(expected));
  const [reason, setReason] = useState({});
  const [problem, setProblem] = useState(null);
  const [run, pending] = useAction();
  const withCode = action === 'pickup' || action === 'deliver';
  const pickupSide = action === 'pickup' || action === 'pickupCount';
  const empty = String(quantity).trim() === '';
  const q = empty ? NaN : Number(quantity);
  const short = Number.isInteger(q) && (q !== expected || q < offered);
  const shortText = q < expected ? t('That is less than the {n} servings expected.', { n: expected })
    : q !== expected ? t('That is not the {n} servings the other side counted.', { n: expected })
      : t('That is less than the {n} servings offered.', { n: offered });

  const submit = (e) => {
    e.preventDefault();
    if (withCode && !/^\d{6}$/.test(code)) return setProblem({ field: 'code', message: t('The code has 6 digits') });
    if (empty) return setProblem({ field: 'quantity', message: t('Enter a number') });
    if (!Number.isInteger(q) || q < 0 || q > max) return setProblem({ field: 'quantity', message: t('Enter a whole number from 0 to {max}', { max }) });
    // A reason is needed when the count is short, or when the server already asked for one
    // (the other side counted differently in the meantime)
    const needReason = short || problem?.field === 'reason';
    const why = needReason ? reasonProblem(reason) : null;
    if (why) return setProblem({ field: 'reason', message: t(why) });
    setProblem(null);
    const extra = needReason ? reasonBody(reason) : {};
    const call = {
      pickup: () => taskApi.pickup(taskId, code, q, extra),
      deliver: () => taskApi.deliver(taskId, code, q, extra),
      pickupCount: () => taskApi.pickupCount(taskId, q, extra),
      deliveryCount: () => taskApi.deliveryCount(taskId, q, extra),
    }[action];
    return run(call, {
      success: (r) => (r.alreadyRecorded ? t('This was already recorded.') : withCode ? (pickupSide ? t('Pickup confirmed: {n} servings.', { n: q }) : t('Delivery confirmed: {n} servings. Thank you.', { n: q })) : t('Your count is saved: {n} servings.', { n: q })),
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
        <Field label={pickupSide ? t('Pickup code') : t('Delivery code')} hint={giver ? t('Ask {giver} for the 6-digit code.', { giver }) : undefined} error={problem?.field === 'code' ? problem.message : null}>
          <Input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" className="!h-14 text-center font-mono !text-2xl tracking-[0.35em]" />
        </Field>
      )}
      <Field
        label={quantityLabel ?? (pickupSide ? t('Servings picked up') : t('Servings delivered'))}
        hint={quantityHint ?? (pickupSide ? t('If there is less food than offered, enter what actually changed hands.') : t('Enter what arrived. Any shortfall is recorded and reported.'))}
        error={problem?.field === 'quantity' ? problem.message : null}
      >
        <Input type="number" inputMode="numeric" min={0} max={max} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
      </Field>
      {/* Also shown when the server asks for a reason the client did not expect */}
      {(short || problem?.field === 'reason') && (
        <div className="bg-sand border-line pop-in rounded-lg border p-4">
          <p className="mb-3 text-sm font-semibold">{short ? shortText : t('A reason is needed for this count.')} {t('Say why.')}</p>
          <ReasonPicker list="handoverShortfall" value={reason} onChange={setReason} label={t('Reason')} />
          {problem?.field === 'reason' && <p className="text-danger mt-2 text-sm" role="alert">{problem.message}</p>}
        </div>
      )}
      <Button type="submit" size="lg" loading={!!pending}>{submitLabel ?? (withCode ? (pickupSide ? t('Confirm pickup') : t('Confirm delivery')) : t('Save my count'))}</Button>
    </form>
  );
}

/** "I have arrived": makes a fresh code at that stop (pickup code for the collector, delivery code for the NGO). */
export function ArrivedButton({ taskId, stop, onDone, again, place = 'restaurant' }) {
  const t = useT();
  const [run, pending] = useAction();
  return (
    <Button size={again ? 'sm' : 'lg'} variant={again ? 'quiet' : 'primary'} className={again ? '' : 'w-full'} loading={!!pending}
      onClick={() => run(() => taskApi.arrived(taskId, stop), {
        success: stop === 'PICKUP' ? t('Your pickup code is ready. Show it to the {place}.', { place }) : t('The NGO now has the delivery code. Ask them to read it to you.'),
        onDone,
      })}
    >
      <MapPinned size={again ? 14 : 18} aria-hidden />{again ? t('Get a new code') : stop === 'PICKUP' ? t('I have arrived at the {place}', { place }) : t('I have arrived at the NGO')}
    </Button>
  );
}

export function LockedNotice({ admin }) {
  const t = useT();
  return (
    <Notice tone="bad" title={t('This task is locked')}>
      <span className="inline-flex items-start gap-1.5"><Lock size={14} className="mt-1" aria-hidden />{t('Too many wrong codes were entered.')} {admin ? t('Unlock it once you have confirmed what happened.') : t('An administrator must unlock it before the handover can continue.')}</span>
    </Notice>
  );
}
