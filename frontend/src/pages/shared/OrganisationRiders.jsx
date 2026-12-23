// An NGO's own Food Riders (since 2026-12-13 riders work for NGOs only): applications,
// approval after a CNIC check and acceptance of responsibility, suspension and removal,
// with a reason from the list. The NGO sees each rider's CNIC picture, face photo,
// driving licence and vehicle papers.
import { useState } from 'react';
import { Bike, CircleCheckBig, FileText, IdCard, Phone, ShieldCheck, Star, UserRoundCheck, UserRoundX, UsersRound } from 'lucide-react';
import { riderApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { VEHICLE_LABEL } from '../../lib/constants.js';
import { date, hourLabel } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, Facts, Figures, Modal, Notice, PageHeader, Status, Tabs, Tag } from "../../components/ui/index.jsx";
import { Avatar, Board, Columns, MiniStats } from '../../components/ui/dashboard.jsx';
import { Stars } from '../../components/domain/RatingPanel.jsx';
import { VerificationNotice } from '../../components/domain/Common.jsx';
import { DocumentList, ReasonPicker, reasonBody, reasonProblem } from '../../components/domain/Documents.jsx';

const GROUPS = { applications: ['PENDING'], active: ['APPROVED'], suspended: ['SUSPENDED'], past: ['REJECTED', 'REMOVED', 'LEFT', 'EXPIRED'] };
const ACTION = {
  REJECT: { title: 'Reject this application?', label: 'Reject application', done: 'Application rejected.', note: 'The rider must wait before applying to you again.' },
  SUSPEND: { title: 'Suspend this rider?', label: 'Suspend rider', done: 'Rider suspended.', note: 'They cannot take your tasks while suspended. Reinstate them to lift it.' },
  REMOVE: { title: 'Remove this rider?', label: 'Remove rider', done: 'Rider removed.', note: 'This ends their membership. They must wait before applying again.' },
};

function Approve({ member, onClose, onDone }) {
  const t = useT();
  const [checked, setChecked] = useState(false);
  const [terms, setTerms] = useState(false);
  const termsText = useApi(() => riderApi.terms(), []);
  const [run, pending] = useAction();
  return (
    <Modal open onClose={onClose} title={t('Approve {name}', { name: member.rider.name })} wide>
      <form onSubmit={(e) => { e.preventDefault(); run(() => riderApi.decide(member.id, { action: 'APPROVE', cnicChecked: true, termsAccepted: true }), { success: t('{name} can now ride for you.', { name: member.rider.name }), onDone: async () => { onClose(); await onDone(); } }); }} className="grid gap-5">
        <Notice tone="sand">{t('Meet the rider. Their CNIC card must show')} <strong className="font-mono">{member.rider.cnic ?? member.rider.cnicLast4}</strong>{member.rider.drivingLicenceNumber && <>; {t('driving licence')} <strong className="font-mono">{member.rider.drivingLicenceNumber}</strong></>}. {t('Compare their face with the photo below.')}</Notice>
        <section>
          <StepTitle icon={FileText} n={1}>{t('Documents')}</StepTitle>
          <div className="border-line rounded-xl border px-4 py-1"><DocumentList documents={member.rider.documents} empty={t('The rider has not uploaded any documents yet.')} /></div>
        </section>
        <section className="grid gap-3">
          <StepTitle icon={ShieldCheck} n={2}>{t('Your checks')}</StepTitle>
          <div className="bg-sand/50 grid gap-3 rounded-xl p-4">
            <Checkbox label={t("I have checked the rider's original CNIC card and face in person")} checked={checked} onChange={(e) => setChecked(e.target.checked)} />
            <Checkbox label={t('We accept responsibility for this rider')} hint={termsText.data} checked={terms} onChange={(e) => setTerms(e.target.checked)} />
          </div>
        </section>
        <div className="border-line flex flex-wrap justify-end gap-2 border-t pt-4">
          <Button variant="quiet" onClick={onClose}>{t('Go back')}</Button>
          <Button type="submit" disabled={!checked || !terms} loading={!!pending}>{t('Approve rider')}</Button>
        </div>
      </form>
    </Modal>
  );
}

/** A numbered step heading inside the approval dialog. */
function StepTitle({ icon: Icon, n, children }) {
  return (
    <h3 className="mb-2.5 flex items-center gap-2.5 text-[0.95rem]">
      <span className="icon-chip sm" data-tone="green"><Icon size={15} aria-hidden /></span>
      <span><span className="text-ink-soft mr-1.5 tabular-nums">{n}.</span>{children}</span>
    </h3>
  );
}

/** Identity facts beside the uploaded documents: shown open for applications, folded away otherwise. */
function Papers({ member, record }) {
  const t = useT();
  const { rider } = member;
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <p className="text-ink-soft mb-2.5 flex items-center gap-1.5 text-[0.78rem] font-semibold tracking-wide uppercase"><IdCard size={14} aria-hidden />{t('Identity and vehicle')}</p>
        <Facts columns={2} items={[
          [t('CNIC'), <span key="cnic" className="font-mono">{rider.cnic ?? t('ends in {digits}', { digits: rider.cnicLast4 })}</span>],
          [t('Driving licence'), rider.drivingLicenceNumber],
          [t('Vehicles'), rider.vehicles?.length ? rider.vehicles.map((v) => `${t(VEHICLE_LABEL[v.type])}${v.registrationNumber ? ` ${v.registrationNumber}` : ''}${v.isActive ? ` ${t('(in use)')}` : ''}`).join(', ') : null],
          [t('Applied'), date(member.appliedAt)],
          [t('Emergency contact'), rider.emergencyContact && `${rider.emergencyContact.name}, ${rider.emergencyContact.phone}`],
          [t('Reliability'), record?.reliability ? <Status value={record.reliability.level} /> : null],
          [t('Badges'), record?.badges.length ? record.badges.map((b) => b.label).join(', ') : null],
        ]} />
      </div>
      <div className="bg-sand/45 border-line min-w-0 rounded-xl border px-4 pt-3 pb-1">
        <p className="text-ink-soft flex items-center gap-1.5 text-[0.78rem] font-semibold tracking-wide uppercase"><FileText size={14} aria-hidden />{t('Documents')}</p>
        <div className="pb-2"><DocumentList documents={rider.documents} empty={t('No documents uploaded.')} /></div>
      </div>
    </div>
  );
}

/** The one-line summary a rider gets in the list: who, status and a few headline numbers. */
function riderColumns(t, onOpen) {
  return [
    { header: t('Rider'), cell: (m) => {
      const { rider } = m;
      return (
        <div className="flex items-center gap-3">
          <span className="max-md:hidden"><Avatar name={rider.name} /></span>
          <div className="min-w-0"><span className="font-semibold">{rider.name}</span><p className="text-ink-soft text-sm">{[rider.vehicleType && t(VEHICLE_LABEL[rider.vehicleType]), rider.serviceArea].filter(Boolean).join(' · ') || '-'}</p></div>
        </div>
      );
    } },
    { header: t('Status'), cell: (m) => (
      <div className="flex flex-wrap gap-1.5">
        <Status value={m.status} label={m.status === 'PENDING' ? t('Waiting for your decision') : m.status === 'REJECTED' ? t('Rejected') : undefined} />
        {m.status === 'APPROVED' && <Tag tone={m.rider.onDuty ? 'good' : 'neutral'}>{m.rider.onDuty ? t('On duty') : t('Off duty')}</Tag>}
        {m.rider.adminCheck !== 'VERIFIED' && <Tag tone="warn">{t('Admin check not passed')}</Tag>}
      </div>) },
    { header: t('Record'), cell: (m) => (m.record && m.status !== 'PENDING'
      ? <span className="text-sm">{t('{n} deliveries', { n: m.record.deliveries })}{m.record.onTimeRate !== null && ` · ${m.record.onTimeRate}% ${t('on time')}`}</span>
      : <span className="text-ink-soft text-sm">{t('Applied')} {date(m.appliedAt)}</span>) },
    { header: '', cell: (m) => <Button variant={m.status === 'PENDING' ? 'primary' : 'quiet'} size="sm" onClick={() => onOpen(m.id)}>{m.status === 'PENDING' ? t('Review') : t('Details')}</Button> },
  ];
}

/** Everything about one rider, in a popup: stats, papers, documents and the decision buttons. */
function RiderDetail({ member, onAction, onClose }) {
  const t = useT();
  const { rider, record } = member;
  const accepted = ['APPROVED', 'SUSPENDED'].includes(member.status);
  const hours = rider.workingHours ? t('{from} to {to}', { from: hourLabel(rider.workingHours.from), to: hourLabel(rider.workingHours.to) }) : t('any time');
  return (
    <Modal open onClose={onClose} title={rider.name} wide>
      <div className="grid gap-4">
        <div className="flex flex-wrap items-start gap-4">
          <Avatar name={rider.name} size="lg" />
          <div className="min-w-0 flex-1 basis-52">
            <p className="text-ink-soft text-sm">{[rider.vehicleType && t('{vehicle}, up to {n} servings', { vehicle: t(VEHICLE_LABEL[rider.vehicleType]), n: rider.maxServings ?? t('any') }), rider.serviceArea, hours].filter(Boolean).join(' · ')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Status value={member.status} label={member.status === 'PENDING' ? t('Waiting for your decision') : member.status === 'REJECTED' ? t('Rejected') : undefined} />
              {member.status === 'APPROVED' && <Tag tone={rider.onDuty ? 'good' : 'neutral'}>{rider.onDuty ? t('On duty') : t('Off duty')}</Tag>}
              {rider.adminCheck !== 'VERIFIED' && <Tag tone="warn">{t('Admin check not passed')}</Tag>}
              {member.termsAcceptedAt && <Tag tone="info" icon={false}>{t('Your responsibility')}</Tag>}
              {record && record.warning !== 'NONE' && <Status value={record.warning} />}
            </div>
          </div>
          {rider.phone && <a className="btn btn-quiet btn-sm" href={`tel:${rider.phone}`}><Phone size={14} aria-hidden />{rider.phone}</a>}
        </div>

        {member.riderNote && <p className="bg-sand rounded-2xl px-4 py-2.5 text-sm">{t('Note from rider:')} {member.riderNote}</p>}
        {member.decisionReason && <p className="text-ink-soft text-sm">{t('Reason recorded:')} {member.decisionReason}</p>}

        {record && (
          <MiniStats items={[
            [t('Deliveries'), t('{n} ({servings} servings)', { n: record.deliveries, servings: record.servingsDelivered })],
            [t('On time'), record.onTimeRate === null ? t('No history') : `${record.onTimeRate}%`],
            [t('No-shows'), record.noShows],
            [t('Rating'), record.ratings.average === null ? t('{count} of {needed} needed', { count: record.ratings.count, needed: record.ratings.shownFrom }) : <span className="inline-flex items-center gap-1.5">{record.ratings.average}<Stars value={record.ratings.average} /></span>],
          ]} />
        )}

        <div className="border-line border-t pt-4"><Papers member={member} record={record} /></div>

        <div className="border-line flex flex-wrap items-center justify-end gap-2 border-t pt-4">
          {member.status === 'PENDING' && (<><Button variant="quiet" onClick={() => onAction('REJECT', member)}>{t('Reject')}</Button><Button disabled={rider.adminCheck !== 'VERIFIED'} onClick={() => onAction('APPROVE', member)}>{t('Check documents and approve')}</Button></>)}
          {accepted && <Button variant="danger" onClick={() => onAction('REMOVE', member)}>{t('Remove')}</Button>}
          {member.status === 'APPROVED' && <Button variant="quiet" onClick={() => onAction('SUSPEND', member)}>{t('Suspend')}</Button>}
          {member.status === 'SUSPENDED' && <Button onClick={() => onAction('REINSTATE', member)}>{t('Reinstate')}</Button>}
          {!['PENDING', 'APPROVED', 'SUSPENDED'].includes(member.status) && <span className="text-ink-soft text-sm">{t('No action needed')}</span>}
        </div>
      </div>
    </Modal>
  );
}

function OwnRating() {
  const t = useT();
  const query = useApi(() => riderApi.myOrganisationRating(), []);
  const { user } = useAuth();
  const r = query.data;
  if (!r) return null;
  const side = user.role === 'NGO' ? r.asNgo : r.asDonor;
  return (
    <Board title={t('How riders rate you')} icon={Star} pad={false}>
      <div className="px-4 py-4 sm:px-5">
        {side.average === null
          ? <p className="text-sm">{t('An average appears after {n} ratings. {count} so far.', { n: r.shownFrom, count: side.count })}</p>
          : <p className="flex items-center gap-3"><span className="font-display text-4xl font-extrabold">{side.average}</span><span><Stars value={side.average} /><span className="text-ink-soft block text-sm">{t('from {n} ratings', { n: side.count })}</span></span></p>}
      </div>
      {r.recentComments.length > 0 && (
        <ul className="divide-line border-line divide-y border-t">
          {r.recentComments.map((c, i) => <li key={i} className="px-4 py-3 sm:px-5"><Stars value={c.stars} /><p className="text-sm">{c.comment}</p><p className="text-ink-soft text-xs">{date(c.createdAt)}</p></li>)}
        </ul>
      )}
    </Board>
  );
}

export default function OrganisationRiders() {
  const t = useT();
  useTitle(t('Food Riders'));
  const query = useApi(() => riderApi.organisationRiders(), [], { poll: 45_000 });
  const [tab, setTab] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [openId, setOpenId] = useState(null); // the rider whose full details are open
  const [reason, setReason] = useState({});
  const [reasonError, setReasonError] = useState(null);
  const [run, pending] = useAction();

  const onAction = (action, member) => {
    if (action === 'REINSTATE') run(() => riderApi.decide(member.id, { action }), { success: t('Rider reinstated.'), onDone: () => { setOpenId(null); query.reload(); } });
    else { setReason({}); setReasonError(null); setDialog({ action, member }); }
  };
  const info = dialog && ACTION[dialog.action];

  return (
    <>
      <PageHeader icon={Bike} title={t('Food Riders')} description={t('Riders apply to ride for your NGO after an administrator has checked them. Meet each rider, check their CNIC and face, and approve: your NGO then takes responsibility for them and pays them per completed ride.')} />
      <VerificationNotice />
      <Columns aside={<OwnRating />}>
      <div className="min-w-0">
      <Async query={query} loadingLabel={t('Loading riders')}>
        {(members) => {
          const count = (k) => members.filter((m) => GROUPS[k].includes(m.status)).length;
          const current = tab ?? (count('applications') ? 'applications' : 'active');
          const rows = members.filter((m) => GROUPS[current].includes(m.status));
          return (
            <>
              <Figures className="mb-5" items={[
                { label: t('Applications'), value: count('applications'), note: t('waiting for your decision'), icon: UserRoundCheck, chip: 'clay', tone: count('applications') ? 'warn' : undefined },
                { label: t('Approved'), value: count('active'), note: t('ride for you'), icon: UsersRound, chip: 'green' },
                { label: t('On duty now'), value: members.filter((m) => m.status === 'APPROVED' && m.rider.onDuty).length, note: t('can take a ride'), icon: CircleCheckBig, chip: 'blue' },
                { label: t('Suspended'), value: count('suspended'), note: t('cannot take your tasks'), icon: UserRoundX, chip: 'violet' },
              ]} />
              <div className="mb-4"><Tabs value={current} onChange={setTab} options={[['applications', t('Applications'), count('applications')], ['active', t('Approved'), count('active')], ['suspended', t('Suspended'), count('suspended')], ['past', t('Past'), count('past')]]} /></div>
              {rows.length ? (
                <>
                  <DataTable key={current} rows={rows} pageSize={12} onRowClick={(m) => setOpenId(m.id)} rowLabel={(m) => `${t('Details')}: ${m.rider.name}`} columns={riderColumns(t, setOpenId)} />
                  {members.find((m) => m.id === openId) && <RiderDetail member={members.find((m) => m.id === openId)} onAction={onAction} onClose={() => setOpenId(null)} />}
                </>
              )
                : <EmptyState icon={Bike} title={t('No riders in this list')} tips={[t('Riders are approved by the administrator first, then apply to up to 3 NGOs'), t('You meet the rider, check the CNIC and face photo, then approve'), t('One approval is enough for them to deliver your food')]}>{t('Riders choose your organisation from their app and apply.')}</EmptyState>}
            </>
          );
        }}
      </Async>
      </div>
      </Columns>
      {dialog?.action === 'APPROVE' && <Approve member={dialog.member} onClose={() => setDialog(null)} onDone={() => { setOpenId(null); return query.reload(); }} />}
      <ConfirmDialog open={!!info} onClose={() => setDialog(null)} title={info ? t(info.title) : undefined} confirmLabel={info ? t(info.label) : undefined} danger pending={!!pending}
        onConfirm={() => {
          const why = reasonProblem(reason);
          setReasonError(why);
          if (why) return false;
          const r = reasonBody(reason);
          return run(() => riderApi.decide(dialog.member.id, { action: dialog.action, ...(r.reasonCode ? { reasonCode: r.reasonCode } : {}), ...(r.note ? { reason: r.note } : {}) }), { success: t(info.done), onDone: () => { setOpenId(null); query.reload(); } });
        }}>
        <p className="mb-3">{info ? t(info.note) : undefined}</p>
        <ReasonPicker list="riderRejection" value={reason} onChange={(r) => { setReason(r); setReasonError(null); }} label={t('Reason (the rider will see this)')} error={reasonError} />
      </ConfirmDialog>
    </>
  );
}
