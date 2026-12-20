// Ratings after a rider delivery. The API says who the user may still rate (canRate).
import { useState } from 'react';
import { Star } from 'lucide-react';
import { taskApi } from '../../api/index.js';
import { useApi } from '../../hooks/useApi.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { dateTime } from '../../lib/format.js';
import { Button, Field, Panel, Textarea, cx } from '../ui/index.jsx';

const DIRECTION = {
  DONOR_TO_RIDER: { label: 'Rate the Food Rider', given: 'Donor rated the rider' },
  NGO_TO_RIDER: { label: 'Rate the Food Rider', given: 'NGO rated the rider' },
  RIDER_TO_DONOR: { label: 'Rate the donor', given: 'Rider rated the donor', target: 'DONOR' },
  RIDER_TO_NGO: { label: 'Rate the NGO', given: 'Rider rated the NGO', target: 'NGO' },
};

export function Stars({ value }) {
  const t = useT();
  return (
    <span className="inline-flex gap-0.5" role="img" aria-label={t('{value} out of 5 stars', { value })}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} size={15} aria-hidden className={n <= Math.round(value) ? 'fill-clay text-clay' : 'text-sand-deep'} />)}
    </span>
  );
}

function RateForm({ taskId, direction, onDone }) {
  const t = useT();
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [run, pending] = useAction();
  const info = DIRECTION[direction];
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!stars) return;
        run(() => taskApi.rate(taskId, { stars, ...(comment.trim() ? { comment: comment.trim() } : {}), ...(info.target ? { target: info.target } : {}) }), {
          success: t('Rating saved.'),
          onDone,
        });
      }}
      className="grid gap-3"
    >
      <fieldset>
        <legend className="mb-1.5 font-semibold">{t(info.label)}</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded-md p-1.5 has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-clay">
              <input type="radio" name={`stars-${direction}`} value={n} checked={stars === n} onChange={() => setStars(n)} className="sr-only" />
              <Star size={28} aria-hidden className={cx(n <= stars ? 'fill-clay text-clay' : 'text-ink-soft')} />
              <span className="sr-only">{n > 1 ? t('{n} stars', { n }) : t('{n} star', { n })}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t('Comment')} optional><Textarea value={comment} onChange={(e) => setComment(e.target.value)} maxLength={300} /></Field>
      <Button type="submit" disabled={!stars} loading={!!pending} className="justify-self-start">{t('Send rating')}</Button>
    </form>
  );
}

export default function RatingPanel({ taskId }) {
  const t = useT();
  const query = useApi(() => taskApi.rating(taskId), [taskId]);
  const rating = query.data;
  if (!rating) return null;
  if (rating.canRate.length === 0 && rating.given.length === 0) return null;
  return (
    <Panel>
      <h2 className="mb-3 text-lg font-bold">{t('Ratings')}</h2>
      <div className="grid gap-6">
        {rating.given.map((g) => (
          <div key={g.direction}>
            <p className="text-sm font-semibold text-ink-soft">{DIRECTION[g.direction]?.given && t(DIRECTION[g.direction].given)}</p>
            <Stars value={g.stars} />
            {g.comment && <p className="mt-1">{g.comment}</p>}
          </div>
        ))}
        {rating.canRate.map((d) => <RateForm key={d} taskId={taskId} direction={d} onDone={query.reload} />)}
        {rating.canRate.length > 0 && <p className="text-sm text-ink-soft">{t('Ratings close {time}.', { time: dateTime(rating.closesAt) })}</p>}
      </div>
    </Panel>
  );
}
