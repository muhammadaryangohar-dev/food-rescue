// Where a delivery is, for everyone involved (restaurant, NGO, rider, admin): one bar from
// "waiting for a rider" to "delivered", built from the task's real handover step.
import { ProgressSteps } from '../ui/index.jsx';
import { useT } from '../../context/PreferencesContext.jsx';

const ORDER = ['WAITING_FOR_RIDER', 'GOING_TO_RESTAURANT', 'AT_RESTAURANT', 'GOING_TO_NGO', 'AT_NGO', 'DONE'];
const LABEL = {
  WAITING_FOR_RIDER: 'Rider',
  GOING_TO_RESTAURANT: 'On the way',
  AT_RESTAURANT: 'At restaurant',
  GOING_TO_NGO: 'Picked up',
  AT_NGO: 'At NGO',
  DONE: 'Delivered',
};

/** steps for ProgressSteps from a task view (needs task.handoverStep). */
export function taskSteps(task, t = (x) => x) {
  const step = task.handoverStep ?? 'WAITING_FOR_RIDER';
  if (step === 'CANCELLED') {
    return [{ label: t(LABEL.WAITING_FOR_RIDER), state: 'done' }, { label: t('Cancelled'), state: 'ended' }];
  }
  const at = ORDER.indexOf(step);
  return ORDER.map((key, i) => ({
    label: t(LABEL[key]),
    // the first step is "done" once a rider (or the NGO itself) has the task
    state: step === 'DONE' || i < at ? 'done' : i === at ? 'current' : 'next',
  }));
}

export default function TaskProgress({ task, className }) {
  const t = useT();
  return <ProgressSteps steps={taskSteps(task, t)} label={t('Delivery progress')} className={className} />;
}
