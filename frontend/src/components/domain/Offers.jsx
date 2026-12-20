// Offers (allocations): the accept / reject / cancel controls and a table of offers.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { allocationApi } from '../../api/index.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { dateTime, servings } from '../../lib/format.js';
import { Button, ConfirmDialog, DataTable, Modal, Status } from '../ui/index.jsx';
import JourneyTrail from './JourneyTrail.jsx';

/** NGO: accept (rider or self-collect), reject, cancel. Admin: cancel only. */
export function OfferActions({ allocation, role, onDone, size }) {
  const t = useT();
  const [dialog, setDialog] = useState(null);
  const [how, setHow] = useState('rider');
  const [run, pending] = useAction();
  const done = async () => { await onDone?.(); };
  const ngo = role === 'NGO';
  const canCancel = (ngo && allocation.status === 'ACCEPTED') || (role === 'ADMIN' && ['PROPOSED', 'ACCEPTED'].includes(allocation.status));

  const accept = async (e) => {
    e.preventDefault();
    await run(() => allocationApi.accept(allocation.id, how === 'self'), {
      success: how === 'self' ? t('Offer accepted. Your team collects it.') : t('Offer accepted. Riders can now claim it.'),
      onDone: async () => { setDialog(null); await done(); },
      onError: async () => { setDialog(null); await done(); return false; },
    });
  };

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {ngo && allocation.status === 'PROPOSED' && (
          <>
            <Button size={size} onClick={() => setDialog('accept')}>{t('Accept')}</Button>
            <Button variant="quiet" size={size} onClick={() => setDialog('reject')}>{t('Reject')}</Button>
          </>
        )}
        {canCancel && <Button variant="danger" size={size} onClick={() => setDialog('cancel')}>{t('Cancel offer')}</Button>}
      </div>

      <Modal open={dialog === 'accept'} onClose={() => setDialog(null)} title={t('Accept {servings}', { servings: servings(allocation.quantity), n: allocation.quantity })}>
        <form onSubmit={accept}>
          <fieldset className="grid gap-2">
            <legend className="mb-2 font-semibold">{t('Who will collect the food?')}</legend>
            {[
              ['rider', t('A Food Rider'), t('The task opens to riders on duty.')],
              ['self', t('Our own team (self-collect)'), t('Your staff collect it and enter the codes.')],
            ].map(([value, title, hint]) => (
              <label key={value} className="flex cursor-pointer gap-3 rounded-md border-2 border-line p-3.5 has-[:checked]:border-green has-[:checked]:bg-green-soft">
                <input type="radio" name="collector" value={value} checked={how === value} onChange={() => setHow(value)} className="mt-1" />
                <span><span className="block font-semibold">{title}</span><span className="text-sm text-ink-soft">{hint}</span></span>
              </label>
            ))}
          </fieldset>
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setDialog(null)}>{t('Go back')}</Button>
            <Button type="submit" loading={!!pending}>{t('Accept offer')}</Button>
          </div>
        </form>
      </Modal>
      <ConfirmDialog open={dialog === 'reject'} onClose={() => setDialog(null)} title={t('Reject this offer?')} confirmLabel={t('Reject offer')} danger pending={!!pending}
        reason={{ label: t('Why are you rejecting it?'), required: true }}
        onConfirm={(reason) => run(() => allocationApi.reject(allocation.id, reason), { success: t('Offer rejected. The food goes back to matching.'), onDone: done })}>
        {t('This same food will not be offered to this request again.')}
      </ConfirmDialog>
      <ConfirmDialog open={dialog === 'cancel'} onClose={() => setDialog(null)} title={t('Cancel this offer?')} confirmLabel={t('Cancel offer')} danger pending={!!pending}
        reason={{ label: t('Reason') }}
        onConfirm={(reason) => run(() => allocationApi.cancel(allocation.id, reason), { success: t('Offer cancelled.'), onDone: done })}>
        {t('Offers can only be cancelled before the food is picked up.')}
      </ConfirmDialog>
    </>
  );
}

export function OfferTable({ offers, base, show = 'ngo', empty }) {
  const t = useT();
  return (
    <DataTable
      rows={offers}
      empty={empty}
      caption={t('Offers')}
      columns={[
        { header: t('Food'), cell: (a) => (<><Link to={`${base}/offers/${a.id}`} className="link">{a.listing.description}</Link><p className="text-sm text-ink-soft">{a.listing.category?.name}</p></>) },
        show !== 'ngo' && { header: t('From'), cell: (a) => a.listing.organisation?.name },
        show !== 'donor' && { header: t('To'), cell: (a) => a.request.ngo.name },
        { header: t('Servings'), align: 'right', cell: (a) => a.quantity },
        { header: t('Status'), cell: (a) => <Status value={a.status} label={show === 'ngo' && a.status === 'PROPOSED' ? 'Awaiting your answer' : undefined} /> },
        { header: t('Progress'), cell: (a) => <JourneyTrail compact status={a.status} task={a.task} /> },
        { header: t('Offered'), cell: (a) => dateTime(a.proposedAt) },
        { header: '', cell: (a) => (a.task && !['CANCELLED'].includes(a.task.status) ? <Link className="btn btn-quiet btn-sm" to={`${base}/tasks/${a.task.id}`}>{t('Open task')}</Link> : <Link className="btn btn-quiet btn-sm" to={`${base}/offers/${a.id}`}>{t('Details')}</Link>) },
      ].filter(Boolean)}
    />
  );
}

export const OFFER_GROUPS = {
  waiting: ['PROPOSED'],
  active: ['ACCEPTED', 'PICKED_UP'],
  delivered: ['DELIVERED'],
  ended: ['REJECTED', 'EXPIRED', 'CANCELLED', 'FAILED'],
};
