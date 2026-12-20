import { useState } from 'react';
import { Flag } from 'lucide-react';
import { reportApi } from '../../api/index.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { REPORT_TYPE_LABEL } from '../../lib/constants.js';
import { Button, Field, Modal, Select, Textarea } from '../ui/index.jsx';

export default function ReportButton({ allocationId }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [type, setType] = useState('');
  const [description, setDescription] = useState('');
  const [tried, setTried] = useState(false);
  const [run, pending] = useAction();

  const submit = (e) => {
    e.preventDefault();
    setTried(true);
    if (!type || description.trim().length < 5) return;
    run(() => reportApi.create({ allocationId, type, description: description.trim() }), {
      success: t('Report sent. An administrator will review it.'),
      onDone: () => { setOpen(false); setType(''); setDescription(''); setTried(false); },
    });
  };

  return (
    <>
      <Button variant="quiet" size="sm" onClick={() => setOpen(true)}><Flag size={15} aria-hidden />{t('Report a problem')}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={t('Report a problem')}>
        <form onSubmit={submit} noValidate className="grid gap-4">
          <Field label={t('What went wrong?')} error={tried && !type ? t('Choose a type') : null}>
            <Select value={type} onChange={(e) => setType(e.target.value)} placeholder={t('Choose one')} options={Object.entries(REPORT_TYPE_LABEL).map(([value, label]) => [value, t(label)])} />
          </Field>
          <Field label={t('What happened?')} error={tried && description.trim().length < 5 ? t('Describe what happened (at least 5 characters)') : null}>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1000} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="quiet" onClick={() => setOpen(false)}>{t('Go back')}</Button>
            <Button type="submit" loading={!!pending}>{t('Send report')}</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
