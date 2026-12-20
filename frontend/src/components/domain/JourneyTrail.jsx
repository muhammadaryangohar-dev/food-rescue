// The "handover trail": the one visual signature of the dashboards. It shows where a
// batch of food is on its way from a kitchen to an NGO, using only real statuses.
import { Check, X } from 'lucide-react';
import { useT } from '../../context/PreferencesContext.jsx';
import { cx } from '../ui/index.jsx';

const STEPS = ['Offered', 'Accepted', 'Collector set', 'Picked up', 'Delivered'];
const ENDED = { REJECTED: 'Rejected', EXPIRED: 'Expired', CANCELLED: 'Cancelled', FAILED: 'Failed' };

/** Index of the last finished step. */
function reached(status, task) {
  if (status === 'DELIVERED') return 4;
  if (status === 'PICKED_UP' || task?.status === 'PICKED_UP') return 3;
  if (status === 'ACCEPTED') return task && task.status !== 'OPEN' ? 2 : 1;
  return 0;
}

export function trailSteps(status, task) {
  const labels = [...STEPS];
  if (task?.collectorType === 'NGO') labels[2] = 'NGO collecting';
  else if (task?.status === 'OPEN') labels[2] = 'Waiting for rider';
  else labels[2] = 'Rider assigned';

  if (ENDED[status]) {
    // A failed delivery got as far as pickup; the others ended at the offer or after acceptance.
    const done = status === 'FAILED' ? 3 : task ? 1 : 0;
    return [...labels.slice(0, done + 1).map((label) => ({ label, state: 'done' })), { label: ENDED[status], state: 'ended' }];
  }
  const done = reached(status, task);
  return labels.map((label, i) => ({ label, state: i <= done ? 'done' : i === done + 1 ? 'next' : 'later' }));
}

export default function JourneyTrail({ status, task, compact }) {
  const t = useT();
  const steps = trailSteps(status, task);
  const current = [...steps].reverse().find((s) => s.state !== 'later' && s.state !== 'next');
  if (compact) {
    return (
      <div className="flex w-full max-w-[9rem] items-center gap-1" role="img" aria-label={t('Progress: {step}', { step: current?.label ? t(current.label) : current?.label })}>
        {steps.map((s, i) => (
          <span key={i} className={cx('h-1.5 flex-1 rounded-full', s.state === 'done' && 'bg-green', s.state === 'next' && 'bg-clay', s.state === 'later' && 'bg-sand-deep', s.state === 'ended' && 'bg-danger')} />
        ))}
      </div>
    );
  }
  return (
    <ol className="flex flex-col sm:flex-row" aria-label={t('Progress of this food')}>
      {steps.map((s, i) => (
        <li key={i} className="relative flex flex-1 items-center gap-3 pb-4 last:pb-0 sm:flex-col sm:items-start sm:gap-2 sm:pb-0" aria-current={s.state === 'next' ? 'step' : undefined}>
          {i < steps.length - 1 && (
            <span aria-hidden className={cx('absolute top-7 bottom-0 left-[13px] w-0.5 sm:top-[13px] sm:right-0 sm:bottom-auto sm:left-7 sm:h-0.5 sm:w-auto', s.state === 'done' && steps[i + 1].state !== 'later' && steps[i + 1].state !== 'next' ? (steps[i + 1].state === 'ended' ? 'bg-danger' : 'bg-green') : 'bg-sand-deep')} />
          )}
          <span aria-hidden className={cx('relative grid size-7 shrink-0 place-items-center rounded-full border-2', s.state === 'done' && 'border-green bg-green text-cream', s.state === 'next' && 'border-clay bg-clay-soft', s.state === 'later' && 'border-sand-deep bg-white', s.state === 'ended' && 'border-danger bg-danger text-white')}>
            {s.state === 'done' && <Check size={14} strokeWidth={3} />}
            {s.state === 'ended' && <X size={14} strokeWidth={3} />}
            {s.state === 'next' && <span className="size-2 rounded-full bg-clay-ink" />}
          </span>
          <span className={cx('text-sm sm:pr-3', s.state === 'later' ? 'text-ink-soft' : 'font-semibold')}>
            {t(s.label)}
            <span className="sr-only">{s.state === 'done' ? ` ${t('(done)')}` : s.state === 'next' ? ` ${t('(next)')}` : s.state === 'later' ? ` ${t('(not yet)')}` : ''}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
