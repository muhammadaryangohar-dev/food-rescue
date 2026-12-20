// Small pieces shared by several roles.
import { Link } from 'react-router-dom';
import { ShieldAlert, Gauge } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useNow } from '../../hooks/useApi.js';
import { publicApi } from '../../api/index.js';
import { SCORE_PARTS } from '../../lib/constants.js';
import { basePath } from '../../lib/routes.js';
import { dateOnly, dateTime, relative } from '../../lib/format.js';
import { Button, Notice, Panel, Status, Tag } from '../ui/index.jsx';

/** forWho: 'RESTAURANT' or 'EVENT' for a donor's own categories; omit for all (NGO requests). */
export function useCategories(forWho) {
  return useApi(() => publicApi.categories(forWho), [forWho]);
}

/** Explains why actions are blocked until the account is verified. */
export function VerificationNotice() {
  const t = useT();
  const { user, refresh } = useAuth();
  if (user.verified) return null;
  const org = user.organisation;
  let title = t('Your organisation is waiting for admin approval');
  let body = t('You can look around now. Posting food, requesting food and other actions open as soon as an administrator verifies your organisation.');
  let tone = 'warn';
  if (user.role === 'VOLUNTEER') {
    if (user.volunteerProfile?.approvalStatus === 'REJECTED') {
      tone = 'bad';
      title = t('Your rider account has been blocked');
      body = t('An administrator has blocked this account. Contact an administrator for details.');
    } else if (user.volunteerProfile?.adminCheckStatus !== 'VERIFIED') {
      title = t('Waiting for the admin check');
      body = t('An administrator checks your CNIC, name, driving licence and vehicle papers first (usually within 24 hours). Make sure they are uploaded in your profile.');
    } else {
      title = t('Apply to up to 3 NGOs');
      body = t('The admin check passed. Apply to NGOs; one approval lets you go on duty and claim its tasks.');
    }
  } else if (org?.blockedAt) {
    tone = 'bad';
    title = t('Your organisation has been blocked');
    body = org.blockReason ? t('Reason: {reason}. Contact an administrator.', { reason: org.blockReason }) : t('Contact an administrator for details.');
  } else if (org?.verificationStatus === 'REJECTED') {
    tone = 'bad';
    title = t('Your organisation was not approved');
    body = org.rejectionNote ? `${org.rejectionNote} ${t('Fix this in your profile and an administrator checks it again.')}` : t('Contact an administrator for details.');
  } else if (org?.verificationStatus === 'PENDING' && org.type !== 'NGO') {
    body = t('An administrator checks your food authority certificate and approves you. Make sure it is uploaded in your profile.');
  } else if (org?.verificationStatus === 'VERIFIED') {
    tone = 'bad';
    title = t('Your food licence expired on {date}', { date: dateOnly(org.licenceExpiresOn) });
    body = t('Update the licence in your profile. An administrator checks it again before you can donate.');
  }
  return (
    <Notice
      tone={tone}
      title={title}
      className="mb-6"
      action={
        <span className="flex flex-wrap gap-2">
          {user.role === 'VOLUNTEER' && <Link to="/rider/organisations" className="btn btn-quiet btn-sm">{t('My NGOs')}</Link>}
          {user.role !== 'ADMIN' && <Link to={`${basePath(user)}/profile?section=${user.role === 'NGO' ? 'organisation' : 'documents'}`} className="btn btn-quiet btn-sm">{t('Documents')}</Link>}
          <Button variant="quiet" size="sm" onClick={refresh}><ShieldAlert size={15} aria-hidden />{t('Check again')}</Button>
        </span>
      }
    >
      {body}
    </Notice>
  );
}

export function ScoreBreakdown({ breakdown, score }) {
  const t = useT();
  if (!breakdown) return null;
  return (
    <div>
      {score !== null && score !== undefined && <p className="mb-2 font-semibold">{t('Match score {score} / 100', { score: Math.round(score * 10) / 10 })}</p>}
      <dl className="grid gap-1.5 text-sm">
        {SCORE_PARTS.filter(([k]) => typeof breakdown[k] === 'number').map(([key, label]) => (
          <div key={key} className="grid grid-cols-[7.5rem_1fr_3rem] items-center gap-3">
            <dt className="text-ink-soft">{t(label)}</dt>
            <dd className="h-1.5 overflow-hidden rounded-full bg-sand" aria-hidden><span className="block h-full bg-green" style={{ width: `${Math.min(100, (breakdown[key] / 30) * 100)}%` }} /></dd>
            <dd className="text-right tabular-nums">{Math.round(breakdown[key] * 10) / 10}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-2 text-[0.78rem] text-ink-soft">{t("Numbers are points earned. The maximum for each part is set by the platform's weights.")}</p>
    </div>
  );
}

export function Deadline({ at, prefix = '' }) {
  const now = useNow();
  if (!at) return null;
  const soon = new Date(at).getTime() - now < 10 * 60_000;
  return (
    <span className={soon ? 'font-semibold text-danger' : undefined}>
      {prefix}{relative(at, now)} <span className="text-ink-soft">({dateTime(at)})</span>
    </span>
  );
}

export function Reliability({ data }) {
  const t = useT();
  if (!data) return null;
  return (
    <Panel>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-3 text-[1rem] font-semibold">
          <span className="icon-chip sm" data-tone="violet"><Gauge size={16} strokeWidth={2} aria-hidden /></span>
          {t('Reliability')}
        </h2>
        <Status value={data.level} />
      </div>
      <p className="font-display mt-2 text-3xl font-bold">{data.score ?? t('New')}{data.score !== null && <span className="text-base text-ink-soft"> / 100</span>}</p>
      <p className="mt-1 text-sm text-ink-soft">{data.explanation}</p>
    </Panel>
  );
}

export const FromEvent = ({ listing }) => {
  const t = useT();
  return listing?.sourceType === 'EVENT' ? <Tag tone="neutral" icon={false}>{t('Event leftovers')}</Tag> : null;
};
