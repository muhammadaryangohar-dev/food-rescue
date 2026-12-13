// An NGO's own Food Riders (since 2026-12-13 riders work for NGOs only): applications,
// approval after a CNIC check and acceptance of responsibility, suspension and removal,
// with a reason from the list. The NGO sees each rider's CNIC picture, face photo,
// driving licence and vehicle papers.
import { useState } from 'react';
import { Bike, Phone, Star } from 'lucide-react';
import { riderApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { VEHICLE_LABEL } from '../../lib/constants.js';
import { date, hourLabel } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, EmptyState, Facts, Modal, Notice, PageHeader, Status, Tabs, Tag } from '../../components/ui/index.jsx';
import { Avatar, Board, Columns, MiniStats } from '../../components/ui/dashboard.jsx';
import { Stars } from '../../components/domain/RatingPanel.jsx';
import { VerificationNotice } from '../../components/domain/Common.jsx';
import { DocumentList, ReasonPicker, reasonBody } from '../../components/domain/Documents.jsx';

const GROUPS = { applications: ['PENDING'], active: ['APPROVED'], suspended: ['SUSPENDED'], past: ['REJECTED', 'REMOVED', 'LEFT', 'EXPIRED'] };
const ACTION = {
  REJECT: { title: 'Reject this application?', label: 'Reject application', done: 'Application rejected.', note: 'The rider must wait before applying to you again.' },
  SUSPEND: { title: 'Suspend this rider?', label: 'Suspend rider', done: 'Rider suspended.', note: 'They cannot take your tasks while suspended. Reinstate them to lift it.' },
  REMOVE: { title: 'Remove this rider?', label: 'Remove rider', done: 'Rider removed.', note: 'This ends their membership. They must wait before applying again.' },
};

function Approve({ member, onClose, onDone }) {
  const [checked, setChecked] = useState(false);
  const [terms, setTerms] = useState(false);
  const termsText = useApi(() => riderApi.terms(), []);
  const [run, pending] = useAction();
  return (
    <Modal open onClose={onClose} title={`Approve ${member.rider.name}`} wide>
      <form onSubmit={(e) => { e.preventDefault(); run(() => riderApi.decide(member.id, { action: 'APPROVE', cnicChecked: true, termsAccepted: true }), { success: `${member.rider.name} can now ride for you.`, onDone: async () => { onClose(); await onDone(); } }); }} className="grid gap-4">
        <Notice tone="sand">Meet the rider. The CNIC card's last 4 digits must be <strong className="font-mono">{member.rider.cnicLast4}</strong>{member.rider.drivingLicenceNumber && <>; driving licence <strong className="font-mono">{member.rider.drivingLicenceNumber}</strong></>}. Compare their face with the photo below.</Notice>
        <DocumentList documents={member.rider.documents} empty="The rider has not uploaded any documents yet." />
        <Checkbox label="I have checked the rider's original CNIC card and face in person" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
        <Checkbox label="We accept responsibility for this rider" hint={termsText.data} checked={terms} onChange={(e) => setTerms(e.target.checked)} />
        <div className="flex justify-end gap-2">
          <Button variant="quiet" onClick={onClose}>Go back</Button>
          <Button type="submit" disabled={!checked || !terms} loading={!!pending}>Approve rider</Button>
        </div>
      </form>
    </Modal>
  );
}

function RiderCard({ member, onAction }) {
  const { rider, record } = member;
  const accepted = ['APPROVED', 'SUSPENDED'].includes(member.status);
  const hours = rider.workingHours ? `${hourLabel(rider.workingHours.from)} to ${hourLabel(rider.workingHours.to)}` : 'any time';
  return (
    <article className="panel p-4 sm:p-5">
      <div className="flex flex-wrap items-start gap-4">
        <Avatar name={rider.name} size="lg" />
        <div className="min-w-0 flex-1 basis-52">
          <h2 className="text-lg font-bold">{rider.name}</h2>
          <p className="text-ink-soft text-sm">{[rider.vehicleType && `${VEHICLE_LABEL[rider.vehicleType]}, up to ${rider.maxServings ?? 'any'} servings`, rider.serviceArea, hours].filter(Boolean).join(' · ')}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Status value={member.status} label={member.status === 'PENDING' ? 'Waiting for your decision' : member.status === 'REJECTED' ? 'Rejected' : undefined} />
            {member.status === 'APPROVED' && <Tag tone={rider.onDuty ? 'good' : 'neutral'}>{rider.onDuty ? 'On duty' : 'Off duty'}</Tag>}
            {rider.adminCheck !== 'VERIFIED' && <Tag tone="warn">Admin check not passed</Tag>}
            {member.termsAcceptedAt && <Tag tone="info" icon={false}>Your responsibility</Tag>}
            {record && record.warning !== 'NONE' && <Status value={record.warning} />}
          </div>
        </div>
        {rider.phone && <a className="btn btn-quiet btn-sm" href={`tel:${rider.phone}`}><Phone size={14} aria-hidden />{rider.phone}</a>}
      </div>

      {member.riderNote && <p className="bg-sand mt-4 rounded-2xl px-4 py-2.5 text-sm">Note from rider: {member.riderNote}</p>}
      {member.decisionReason && <p className="text-ink-soft mt-3 text-sm">Reason recorded: {member.decisionReason}</p>}

      {record && (
        <MiniStats className="mt-4" items={[
          ['Deliveries', `${record.deliveries} (${record.servingsDelivered} servings)`],
          ['On time', record.onTimeRate === null ? 'No history' : `${record.onTimeRate}%`],
          ['No-shows', record.noShows],
          ['Rating', record.ratings.average === null ? `${record.ratings.count} of ${record.ratings.shownFrom} needed` : <span className="inline-flex items-center gap-1.5">{record.ratings.average}<Stars value={record.ratings.average} /></span>],
        ]} />
      )}

      <details className="mt-3">
        <summary className="text-green cursor-pointer text-sm font-bold">More details</summary>
        <Facts columns={3} className="mt-3" items={[
          ['CNIC ends in', rider.cnicLast4],
          ['Driving licence', rider.drivingLicenceNumber],
          ['Vehicles', rider.vehicles?.length ? rider.vehicles.map((v) => `${VEHICLE_LABEL[v.type]}${v.registrationNumber ? ` ${v.registrationNumber}` : ''}${v.isActive ? ' (in use)' : ''}`).join(', ') : null],
          ['Applied', date(member.appliedAt)],
          ['Emergency contact', rider.emergencyContact && `${rider.emergencyContact.name}, ${rider.emergencyContact.phone}`],
          ['Reliability', record?.reliability ? <Status value={record.reliability.level} /> : null],
          ['Badges', record?.badges.length ? record.badges.map((b) => b.label).join(', ') : null],
        ]} />
        <div className="mt-3"><DocumentList documents={rider.documents} empty="No documents uploaded." /></div>
      </details>

      <div className="border-line mt-4 flex flex-wrap justify-end gap-2 border-t pt-4">
        {member.status === 'PENDING' && (<><Button variant="quiet" size="sm" onClick={() => onAction('REJECT', member)}>Reject</Button><Button size="sm" disabled={rider.adminCheck !== 'VERIFIED'} onClick={() => onAction('APPROVE', member)}>Check documents and approve</Button></>)}
        {accepted && <Button variant="danger" size="sm" onClick={() => onAction('REMOVE', member)}>Remove</Button>}
        {member.status === 'APPROVED' && <Button variant="quiet" size="sm" onClick={() => onAction('SUSPEND', member)}>Suspend</Button>}
        {member.status === 'SUSPENDED' && <Button size="sm" onClick={() => onAction('REINSTATE', member)}>Reinstate</Button>}
        {!['PENDING', 'APPROVED', 'SUSPENDED'].includes(member.status) && <span className="text-ink-soft text-sm">No action needed</span>}
      </div>
    </article>
  );
}

function OwnRating() {
  const query = useApi(() => riderApi.myOrganisationRating(), []);
  const { user } = useAuth();
  const r = query.data;
  if (!r) return null;
  const side = user.role === 'NGO' ? r.asNgo : r.asDonor;
  return (
    <Board title="How riders rate you" icon={Star} pad={false}>
      <div className="px-4 py-4 sm:px-5">
        {side.average === null
          ? <p className="text-sm">An average appears after {r.shownFrom} ratings. {side.count} so far.</p>
          : <p className="flex items-center gap-3"><span className="font-display text-4xl font-extrabold">{side.average}</span><span><Stars value={side.average} /><span className="text-ink-soft block text-sm">from {side.count} ratings</span></span></p>}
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
  useTitle('Food Riders');
  const query = useApi(() => riderApi.organisationRiders(), [], { poll: 45_000 });
  const [tab, setTab] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [reason, setReason] = useState({});
  const [run, pending] = useAction();

  const onAction = (action, member) => {
    if (action === 'REINSTATE') run(() => riderApi.decide(member.id, { action }), { success: 'Rider reinstated.', onDone: query.reload });
    else { setReason({}); setDialog({ action, member }); }
  };
  const info = dialog && ACTION[dialog.action];

  return (
    <>
      <PageHeader title="Food Riders" description="Riders apply to ride for your NGO after an administrator has checked them. Meet each rider, check their CNIC and face, and approve: your NGO then takes responsibility for them and pays them per completed ride." />
      <VerificationNotice />
      <Columns aside={<OwnRating />}>
      <div className="min-w-0">
      <Async query={query} loadingLabel="Loading riders">
        {(members) => {
          const count = (k) => members.filter((m) => GROUPS[k].includes(m.status)).length;
          const current = tab ?? (count('applications') ? 'applications' : 'active');
          const rows = members.filter((m) => GROUPS[current].includes(m.status));
          return (
            <>
              <div className="mb-4"><Tabs value={current} onChange={setTab} options={[['applications', 'Applications', count('applications')], ['active', 'Approved', count('active')], ['suspended', 'Suspended', count('suspended')], ['past', 'Past', count('past')]]} /></div>
              {rows.length ? <div className="grid gap-4">{rows.map((m) => <RiderCard key={m.id} member={m} onAction={onAction} />)}</div>
                : <EmptyState icon={Bike} title="No riders in this list">Riders choose your organisation from their app and apply.</EmptyState>}
            </>
          );
        }}
      </Async>
      </div>
      </Columns>
      {dialog?.action === 'APPROVE' && <Approve member={dialog.member} onClose={() => setDialog(null)} onDone={query.reload} />}
      <ConfirmDialog open={!!info} onClose={() => setDialog(null)} title={info?.title} confirmLabel={info?.label} danger pending={!!pending}
        onConfirm={() => {
          const r = reasonBody(reason);
          return run(() => riderApi.decide(dialog.member.id, { action: dialog.action, ...(r.reasonCode ? { reasonCode: r.reasonCode } : {}), ...(r.note ? { reason: r.note } : {}) }), { success: info.done, onDone: query.reload });
        }}>
        <p className="mb-3">{info?.note}</p>
        <ReasonPicker list="riderRejection" value={reason} onChange={setReason} label="Reason (the rider will see this)" />
      </ConfirmDialog>
    </>
  );
}
