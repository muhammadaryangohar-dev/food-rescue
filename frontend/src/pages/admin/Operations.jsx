// Admin operations: approvals, monitoring and issue reports (the home page is CommandCentre.jsx).
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, BadgeCheck, Building2, Check, CircleCheckBig, CircleX, FileText, Flag, HandHeart, ListChecks, Lock, Package, PencilLine, Shuffle, Store, Truck, UserCheck, Wallet } from 'lucide-react';
import { adminApi, allocationApi, listingApi, reportApi, requestApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { NGO_TYPE_LABEL, ORG_TYPE_LABEL, REPORT_TYPE_LABEL, VEHICLE_LABEL } from '../../lib/constants.js';
import { date, dateOnly, dateTime } from '../../lib/format.js';
import { Async, Button, ButtonLink, Checkbox, ConfirmDialog, DataTable, EmptyState, Facts, Field, FormError, Input, Modal, Notice, PageHeader, SearchInput, Select, Status, Tabs, Tag, Textarea, Urgency, cx } from '../../components/ui/index.jsx';
import { Avatar } from '../../components/ui/dashboard.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import { OfferActions } from '../../components/domain/Offers.jsx';
import { DocumentList, ReasonPicker, reasonBody, reasonProblem } from '../../components/domain/Documents.jsx';
import { CITY_AUTHORITY, DOCUMENT_LABEL } from '../../lib/constants.js';

// ---------------------------------------------------------------- overview

// The admin home is the live command centre (map, alerts, live figures), in its own file.
export { AdminOverview } from './CommandCentre.jsx';

// ---------------------------------------------------------------- approvals

const PROBLEM_LABEL = {
  LICENCE_MISSING: 'No certificate uploaded',
  LICENCE_NUMBER_MISSING: 'No licence number yet',
  EXPIRY_MISSING: 'No expiry date yet',
  LICENCE_EXPIRED: 'Licence expired',
  WRONG_AUTHORITY: 'Wrong authority for the city',
  OWNER_DETAILS_MISSING: 'Owner details missing',
  LICENCE_NAME_MISMATCH: 'Name on certificate differs',
};

/** The admin corrects or fills in the licence details after looking at the certificate (item 13). */
function LicenceEdit({ org, onClose, onDone }) {
  const t = useT();
  const [f, setF] = useState({ licenceNumber: org.licenceNumber ?? '', licenceExpiresOn: org.licenceExpiresOn?.slice(0, 10) ?? '', city: org.city ?? 'Islamabad', licenceAuthority: org.licenceAuthority ?? CITY_AUTHORITY[org.city ?? 'Islamabad'] });
  const [error, setError] = useState(null);
  const [problems, setProblems] = useState({});
  const [run, pending] = useAction();
  const scan = org.licence?.certificate?.scanned;
  const set = (k, v) => { setF((x) => ({ ...x, [k]: v })); setProblems((p) => ({ ...p, [k]: undefined })); };
  const submit = (e) => {
    e.preventDefault();
    const found = {};
    const number = f.licenceNumber.trim();
    if (number && (number.length < 3 || number.length > 50)) found.licenceNumber = t('The licence number has 3 to 50 characters');
    // A date input gives YYYY-MM-DD; comparing with today's local date avoids time-zone slips
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
    if (f.licenceExpiresOn && f.licenceExpiresOn < today) found.licenceExpiresOn = t('The expiry date is in the past');
    if (f.licenceAuthority && f.licenceAuthority !== CITY_AUTHORITY[f.city]) found.licenceAuthority = t('{city} licences come from the {authority}', { city: t(f.city), authority: t(CITY_AUTHORITY[f.city]) });
    setProblems(found);
    if (Object.keys(found).length) return;
    const body = Object.fromEntries(Object.entries({ ...f, licenceNumber: number }).filter(([, v]) => v));
    run(() => adminApi.setLicence(org.id, body), { success: t('Licence details saved.'), onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={t('Licence of {name}', { name: org.name })}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        {scan && <Notice tone="sand">{t('Read from the certificate:')} {[scan.licenceAuthority, scan.licenceNumber, scan.licenceExpiresOn && t('expires {date}', { date: scan.licenceExpiresOn }), scan.businessName].filter(Boolean).join(' · ') || t('nothing could be read')}</Notice>}
        <Field label={t('City')}><Select value={f.city} onChange={(e) => { set('city', e.target.value); set('licenceAuthority', CITY_AUTHORITY[e.target.value]); }} options={Object.keys(CITY_AUTHORITY).map((c) => [c, t(c)])} /></Field>
        <Field label={t('Authority')} error={problems.licenceAuthority}><Select value={f.licenceAuthority} onChange={(e) => set('licenceAuthority', e.target.value)} options={Object.values(CITY_AUTHORITY).map((a) => [a, t(a)])} /></Field>
        <Field label={t('Licence number')} error={problems.licenceNumber}><Input value={f.licenceNumber} onChange={(e) => set('licenceNumber', e.target.value)} maxLength={50} /></Field>
        <Field label={t('Expires on')} error={problems.licenceExpiresOn}><Input type="date" value={f.licenceExpiresOn} onChange={(e) => set('licenceExpiresOn', e.target.value)} /></Field>
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>{t('Go back')}</Button><Button type="submit" loading={!!pending}>{t('Save')}</Button></div>
      </form>
    </Modal>
  );
}

// What the admin still needs before approving a rider
const MISSING_LABEL = { CNIC: 'CNIC number', DRIVING_LICENCE_NUMBER: 'Driving licence number', EMERGENCY_CONTACT: 'Emergency contact', RIDER_CNIC: 'CNIC picture', RIDER_FACE: 'Face photo', DRIVING_LICENCE: 'Driving licence picture', VEHICLE_DOCUMENT: 'Vehicle papers' };
const missingText = (missing, t = (text) => text) => missing.map((m) => (MISSING_LABEL[m] ?? DOCUMENT_LABEL[m] ? t(MISSING_LABEL[m] ?? DOCUMENT_LABEL[m]) : m.replaceAll('_', ' ').toLowerCase())).join(', ');

/** Rider details for the admin approval: one admin decision; NGO approvals are listed per NGO. */
function RiderDetails({ id, onClose, actions }) {
  const t = useT();
  const query = useApi(() => adminApi.volunteer(id), [id]);
  return (
    <Modal open onClose={onClose} title={t('Rider details')} wide>
      <Async query={query}>
        {(v) => (
          <div className="grid gap-4">
            <div className="flex items-center gap-3"><Avatar name={v.user.name} size="lg" /><div className="min-w-0"><p className="font-display text-lg font-bold break-words">{v.user.name}</p><p className="text-ink-soft text-sm break-all">{v.user.email}</p></div></div>
            <Facts columns={2} className="border-line border-t pt-4" items={[
              [t('Name'), v.user.name], [t('Email'), v.user.email], [t('Phone'), v.user.phone],
              [t('CNIC'), <span key="c" className="font-mono">{v.cnic ?? '-'}{!v.cnicFull && v.cnic && <span className="font-sans text-ink-soft"> {t('(the rider has not re-entered it yet)')}</span>}</span>],
              [t('Driving licence'), v.drivingLicenceNumber ?? t('not given')],
              [t('Admin approval'), <Status key="a" value={v.adminCheckStatus} label={v.adminCheckStatus === 'VERIFIED' ? t('Approved') : v.adminCheckStatus === 'REJECTED' ? t('Blocked') : undefined} />], [t('No-shows'), v.noShowCount],
              [t('Vehicles'), v.vehicles.map((x) => `${t(VEHICLE_LABEL[x.type])}${x.registrationNumber ? ` ${x.registrationNumber}` : ''}${x.isActive ? ` ${t('(in use)')}` : ''}`).join(', ') || '-'],
              [t('NGO approvals'), v.memberships.filter((m) => m.organisation.type === 'NGO').map((m) => `${m.organisation.name}: ${m.status === 'APPROVED' ? t('approved') : m.status === 'PENDING' ? t('applied') : t(m.status.toLowerCase())}`).join(', ') || t('none yet (the rider applies after your approval)')],
              [t('Emergency contact'), `${v.emergencyContactName ?? '-'}, ${v.emergencyContactPhone ?? '-'}`],
            ]} />
            {v.missing?.length > 0 ? (
              <Notice tone="warn" title={t('Cannot be approved yet')}>
                <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">{v.missing.map((m) => <li key={m} className="flex items-center gap-1.5"><CircleX size={14} className="shrink-0" aria-hidden />{missingText([m], t)}</li>)}</ul>
                <p className="mt-1.5 text-[0.85rem]">{t('The rider adds these in their profile.')}</p>
              </Notice>
            ) : v.adminCheckStatus === 'PENDING' && <Notice tone="info">{t('Everything is uploaded. Check the pictures against the details above, then approve.')}</Notice>}
            <div className="border-line bg-sand/50 rounded-xl border px-4 py-2">
              <ReviewHeading icon={FileText}>{t('Documents')}</ReviewHeading>
              <DocumentList documents={v.documents} empty={t('No documents uploaded.')} />
            </div>
            {actions && <div className="border-line flex flex-wrap justify-end gap-2 border-t pt-4">{actions}</div>}
          </div>
        )}
      </Async>
    </Modal>
  );
}

/** A small heading inside a review card. */
function ReviewHeading({ icon: Icon, children }) {
  return <h4 className="text-ink-soft mb-2.5 flex items-center gap-2 text-[0.78rem] font-semibold tracking-wide uppercase"><Icon size={14} aria-hidden />{children}</h4>;
}

/** What still stops an approval, as a checklist; a green line when nothing is missing. */
function Checklist({ items, okText }) {
  if (!items.length) {
    return <p className="bg-green-soft text-green-deep flex items-start gap-2 rounded-lg px-3 py-2.5 text-[0.88rem] font-medium"><CircleCheckBig size={16} className="mt-0.5 shrink-0" aria-hidden />{okText}</p>;
  }
  return (
    <ul className="grid gap-1.5">
      {items.map(({ key, label, bad }) => (
        <li key={key} className={cx('flex items-start gap-2 rounded-lg px-3 py-2 text-[0.88rem] font-medium', bad ? 'bg-danger-soft text-danger' : 'bg-warn-soft text-warn')}>
          <CircleX size={16} className="mt-0.5 shrink-0" aria-hidden />{label}
        </li>
      ))}
    </ul>
  );
}

function OrgReview({ org, onDecide, onEditLicence, onBlock }) {
  const t = useT();
  const donor = org.type !== 'NGO';
  const problems = org.licence?.problems ?? [];
  return (
    <article className="border-line overflow-hidden rounded-xl border">
      <header className="border-line flex flex-wrap items-center gap-3.5 border-b px-5 py-4">
        <span className="icon-chip" data-tone={donor ? 'clay' : 'green'}>{donor ? <Store size={18} aria-hidden /> : <HandHeart size={18} aria-hidden />}</span>
        <div className="flex min-w-0 flex-1 flex-wrap gap-1.5"><Tag icon={false}>{t(ORG_TYPE_LABEL[org.type])}</Tag><Status value={org.verificationStatus} label={org.verificationStatus === 'REJECTED' ? t('Not approved') : undefined} />{org.blockedAt && <Tag tone="bad">{t('Blocked')}</Tag>}</div>
        <span className="text-ink-soft text-[0.8rem]">{t('Registered')} {date(org.createdAt)}</span>
      </header>
      <div className="grid gap-6 p-5">
        <div className="min-w-0">
          <ReviewHeading icon={Building2}>{t('Details')}</ReviewHeading>
          <Facts columns={2} items={[
            [t('Address'), `${org.address}, ${org.area}`],
            [t('Accounts'), org.users.map((u) => `${u.name} (${u.email}${u.phone ? `, ${u.phone}` : ''})`).join('; ')],
            donor && [t('City'), org.city && t(org.city)],
            donor && [t('Owner'), org.ownerName ? `${org.ownerName}${org.ownerCnic ? `, ${t('CNIC')} ${org.ownerCnic}` : ''}` : t('not given')],
            org.rejectionNote && [t('Last rejection'), org.rejectionNote],
            org.blockReason && [t('Blocked because'), org.blockReason],
            donor && [t('Food licence'), org.licenceNumber ?? t('not given yet')],
            donor && [t('Issued by'), org.licenceAuthority && t(org.licenceAuthority)],
            donor && [t('Expires'), org.licenceExpiresOn ? dateOnly(org.licenceExpiresOn) : t('No expiry recorded')],
            !donor && [t('NGO type'), NGO_TYPE_LABEL[org.ngoType] && t(NGO_TYPE_LABEL[org.ngoType])],
            !donor && [t('People served'), org.beneficiaries],
            !donor && [t('Daily capacity'), org.dailyCapacity],
            !donor && [t('Service radius'), org.serviceRadiusKm && t('{n} km', { n: org.serviceRadiusKm })],
            !donor && [t('About'), org.description],
          ].filter(Boolean)} />
        </div>
        {donor && (
          <div className="grid min-w-0 content-start gap-5">
            <div>
              <ReviewHeading icon={ListChecks}>{t('Licence checks')}</ReviewHeading>
              <Checklist okText={t('No problems found in the licence checks.')}
                items={problems.map((p) => ({ key: p, label: PROBLEM_LABEL[p] ? t(PROBLEM_LABEL[p]) : p, bad: p === 'LICENCE_EXPIRED' || p === 'WRONG_AUTHORITY' }))} />
              {org.licenceExpired && <p className="text-danger mt-2 text-sm">{t('An expired licence cannot be approved. The business must add a renewed licence in its profile.')}</p>}
            </div>
            <div className="border-line bg-sand/50 rounded-xl border px-4 py-2">
              <ReviewHeading icon={FileText}>{t('Documents')}</ReviewHeading>
              <DocumentList documents={org.documents ?? []} empty={t('No certificate uploaded yet. It is needed before approving.')} />
            </div>
          </div>
        )}
      </div>
      <footer className="border-line bg-sand/50 flex flex-wrap items-center justify-between gap-3 border-t px-5 py-3.5">
        <div className="flex flex-wrap gap-2">
          {donor && <Button variant="quiet" size="sm" onClick={() => onEditLicence(org)}><PencilLine size={14} aria-hidden />{t('Licence details')}</Button>}
          <Button variant={org.blockedAt ? 'quiet' : 'danger'} size="sm" onClick={() => onBlock(org)}>{org.blockedAt ? t('Unblock') : t('Block')}</Button>
        </div>
        <div className="flex flex-wrap gap-2">
          {org.verificationStatus !== 'PENDING' && <Button variant="quiet" size="sm" onClick={() => onDecide(org, 'PENDING')}>{t('Send back to pending')}</Button>}
          {org.verificationStatus !== 'REJECTED' && <Button variant="danger" size="sm" onClick={() => onDecide(org, 'REJECTED')}>{org.verificationStatus === 'VERIFIED' ? t('Revoke') : t('Reject')}</Button>}
          {org.verificationStatus !== 'VERIFIED' && <Button size="sm" disabled={org.licenceExpired} onClick={() => onDecide(org, 'VERIFIED')}><Check size={15} aria-hidden />{t('Approve')}</Button>}
        </div>
      </footer>
    </article>
  );
}

/** What a pending list row says about a rider's papers, at a glance. */
const DocsTag = ({ v, t }) => (v.missing?.length ? <span title={missingText(v.missing, t)}><Tag tone="warn">{t('{n} missing', { n: v.missing.length })}</Tag></span> : <Tag tone="good">{t('complete')}</Tag>);

export function Approvals() {
  const t = useT();
  useTitle(t('Approvals'));
  const [status, setStatus] = useState('PENDING');
  // ?kind=riders opens the Food Riders tab (link from the command centre)
  const [searchParams] = useSearchParams();
  const [kind, setKind] = useState(() => (searchParams.get('kind') === 'riders' ? 'riders' : 'organisations'));
  const [search, setSearch] = useState('');
  const query = useApi(() => adminApi.verifications(status), [status], { poll: 60_000 });
  const [decision, setDecision] = useState(null);
  const [reset, setReset] = useState(false);
  const [reason, setReason] = useState({});
  const [reasonError, setReasonError] = useState(null);
  const [editing, setEditing] = useState(null);
  const [blocking, setBlocking] = useState(null);
  const [details, setDetails] = useState(null);
  const [reviewId, setReviewId] = useState(null); // the pending organisation whose full details are open
  const [run, pending] = useAction();

  const ask = (target, next, rider) => { setReset(false); setReason({}); setReasonError(null); setDecision({ target, next, rider }); };
  const name = decision && (decision.rider ? decision.target.user.name : decision.target.name);
  const verb = decision && (decision.next === 'VERIFIED' ? (decision.rider ? t('Approve rider') : t('Approve')) : decision.next === 'PENDING' ? t('Set to pending') : decision.rider ? t('Block') : t('Reject'));

  return (
    <>
      <PageHeader icon={BadgeCheck} title={t('Approvals')} description={t('Newest first. Approve businesses after checking their food authority certificate. Approve new Food Riders once (CNIC, face photo, driving licence, vehicle papers) within 24 hours; NGOs then accept them. Rejecting always needs a reason.')} />
      <div className="toolbar panel p-3">
        <Tabs label={t('Kind')} value={kind} onChange={setKind} options={[['organisations', t('Organisations'), query.data?.organisations.length], ['riders', t('Food Riders'), query.data?.volunteers.length]]} />
        <Tabs label={t('Status')} value={status} onChange={setStatus} options={[['PENDING', t('Pending')], ['VERIFIED', t('Approved')], ['REJECTED', kind === 'riders' ? t('Blocked') : t('Rejected')]]} />
        <SearchInput value={search} onChange={setSearch} placeholder={t('Search name')} />
      </div>
      <Async query={query}>
        {(data) => {
          const needle = search.trim().toLowerCase();
          if (kind === 'organisations') {
            const rows = data.organisations.filter((o) => o.name.toLowerCase().includes(needle));
            if (!rows.length) return <EmptyState icon={BadgeCheck} title={t('No organisations in this list')} />;
            if (status === 'PENDING') {
              const reviewed = rows.find((o) => o.id === reviewId);
              return (
                <>
                  <DataTable key={kind} rows={rows} pageSize={15} onRowClick={(o) => setReviewId(o.id)} rowLabel={(o) => `${t('Review')}: ${o.name}`} columns={[
                    { header: t('Organisation'), cell: (o) => (
                      <div className="flex items-center gap-3">
                        <span className="icon-chip max-md:hidden" data-tone={o.type === 'NGO' ? 'green' : 'clay'} aria-hidden>{o.type === 'NGO' ? <HandHeart size={18} /> : <Store size={18} />}</span>
                        <div className="min-w-0"><span className="font-semibold">{o.name}</span><p className="text-sm text-ink-soft">{t(ORG_TYPE_LABEL[o.type])} · {o.area}</p></div>
                      </div>) },
                    { header: t('Registered'), cell: (o) => date(o.createdAt) },
                    { header: t('Checks'), cell: (o) => (o.type === 'NGO'
                      ? (NGO_TYPE_LABEL[o.ngoType] ? t(NGO_TYPE_LABEL[o.ngoType]) : '-')
                      : o.licenceExpired ? <Tag tone="bad">{t('Licence expired')}</Tag>
                      : (o.licence?.problems?.length ?? 0) > 0 ? <Tag tone="warn">{t('{n} to check', { n: o.licence.problems.length })}</Tag>
                      : <Tag tone="good">{t('no problems found')}</Tag>) },
                    { header: '', cell: (o) => <Button variant="quiet" size="sm" onClick={() => setReviewId(o.id)}><FileText size={14} aria-hidden />{t('Review')}</Button> },
                  ]} />
                  {reviewed && (
                    <Modal open onClose={() => setReviewId(null)} title={reviewed.name} wide>
                      <OrgReview org={reviewed} onDecide={ask} onEditLicence={setEditing} onBlock={setBlocking} />
                    </Modal>
                  )}
                </>
              );
            }
            return (
              <DataTable key={status} rows={rows} pageSize={15} columns={[
                { header: t('Organisation'), cell: (o) => (<><span className="font-semibold">{o.name}</span><p className="text-sm text-ink-soft">{t(ORG_TYPE_LABEL[o.type])} · {o.area}</p></>) },
                { header: t('Licence or type'), cell: (o) => (o.type === 'NGO' ? NGO_TYPE_LABEL[o.ngoType] && t(NGO_TYPE_LABEL[o.ngoType]) : (<>{o.licenceNumber}{o.licenceExpired && <Tag tone="bad" className="ml-1">{t('Expired')}</Tag>}<p className="text-sm text-ink-soft">{o.licenceExpiresOn ? t('to {date}', { date: dateOnly(o.licenceExpiresOn) }) : ''}</p></>)) },
                { header: '', cell: (o) => (<div className="flex flex-wrap gap-2">{status === 'REJECTED' && <Button size="sm" disabled={o.licenceExpired} onClick={() => ask(o, 'VERIFIED')}>{t('Approve')}</Button>}{status === 'VERIFIED' && <Button variant="danger" size="sm" onClick={() => ask(o, 'REJECTED')}>{t('Revoke')}</Button>}<Button variant="quiet" size="sm" onClick={() => ask(o, 'PENDING')}>{t('Set pending')}</Button><Button variant={o.blockedAt ? 'quiet' : 'danger'} size="sm" onClick={() => setBlocking(o)}>{o.blockedAt ? t('Unblock') : t('Block')}</Button></div>) },
              ]} />
            );
          }
          const rows = data.volunteers.filter((v) => v.user.name.toLowerCase().includes(needle));
          if (status === 'PENDING') {
            if (!rows.length) return <EmptyState icon={UserCheck} title={t('No riders in this list')} />;
            const reviewed = rows.find((v) => v.id === reviewId);
            return (
              <>
                <DataTable key={kind} rows={rows} pageSize={15} onRowClick={(v) => setReviewId(v.id)} rowLabel={(v) => `${t('Review')}: ${v.user.name}`} columns={[
                  { header: t('Rider'), cell: (v) => (<div className="flex items-center gap-3"><span className="max-md:hidden"><Avatar name={v.user.name} size="sm" /></span><div className="min-w-0"><span className="font-semibold">{v.user.name}</span><p className="text-sm break-all text-ink-soft">{v.user.email}{v.user.phone && ` · ${v.user.phone}`}</p></div></div>) },
                  { header: t('Vehicle'), cell: (v) => (v.vehicleType ? `${t(VEHICLE_LABEL[v.vehicleType])} (${v.maxServings ?? '-'})` : '-') },
                  { header: t('Documents'), cell: (v) => <DocsTag v={v} t={t} /> },
                  { header: '', cell: (v) => <Button variant="quiet" size="sm" onClick={() => setReviewId(v.id)}><FileText size={14} aria-hidden />{t('Review')}</Button> },
                ]} />
                {reviewed && (
                  <RiderDetails id={reviewed.id} onClose={() => setReviewId(null)} actions={<>
                    <Button variant="danger" size="sm" onClick={() => ask(reviewed, 'REJECTED', true)}>{t('Block')}</Button>
                    <Button size="sm" disabled={reviewed.missing?.length > 0} title={reviewed.missing?.length ? t('Missing: {items}', { items: missingText(reviewed.missing, t) }) : undefined} onClick={() => ask(reviewed, 'VERIFIED', true)}><Check size={15} aria-hidden />{t('Approve rider')}</Button>
                  </>} />
                )}
              </>
            );
          }
          return (
            <DataTable key={status} rows={rows} empty={<EmptyState title={t('No riders in this list')} />} columns={[
              { header: t('Rider'), cell: (v) => (<div className="flex items-center gap-3"><span className="max-md:hidden"><Avatar name={v.user.name} size="sm" /></span><div className="min-w-0"><span className="font-semibold">{v.user.name}</span><p className="text-sm break-all text-ink-soft">{v.user.email}{v.user.phone && ` · ${v.user.phone}`}</p></div></div>) },
              { header: t('Vehicle'), cell: (v) => (v.vehicleType ? `${t(VEHICLE_LABEL[v.vehicleType])} (${v.maxServings ?? '-'})` : '-') },
              { header: t('CNIC'), cell: (v) => <span className="font-mono text-sm">{v.cnic ?? '-'}</span> },
              { header: t('Licence'), cell: (v) => v.drivingLicenceNumber ?? <Tag tone="warn">{t('missing')}</Tag> },
              { header: t('Documents'), cell: (v) => (v.missing?.length ? <span title={missingText(v.missing, t)}><Tag tone="warn">{t('{n} missing', { n: v.missing.length })}</Tag></span> : <Tag tone="good">{t('complete')}</Tag>) },
              { header: t('No-shows'), align: 'right', cell: (v) => v.noShowCount },
              { header: '', cell: (v) => (
                <div className="flex flex-wrap gap-2">
                  <Button variant="quiet" size="sm" onClick={() => setDetails(v.id)}>{t('Details')}</Button>
                  {status !== 'VERIFIED' && <Button size="sm" disabled={v.missing?.length > 0} title={v.missing?.length ? t('Missing: {items}', { items: missingText(v.missing, t) }) : undefined} onClick={() => ask(v, 'VERIFIED', true)}>{t('Approve rider')}</Button>}
                  {status !== 'REJECTED' && <Button variant="danger" size="sm" onClick={() => ask(v, 'REJECTED', true)}>{t('Block')}</Button>}
                  {status === 'REJECTED' && <Button variant="quiet" size="sm" onClick={() => ask(v, 'PENDING', true)}>{t('Unblock to pending')}</Button>}
                  {status === 'VERIFIED' && v.noShowCount > 0 && <Button variant="quiet" size="sm" onClick={() => { setReset(true); setDecision({ target: v, next: 'VERIFIED', rider: true }); }}>{t('Reset no-shows')}</Button>}
                </div>
              ) },
            ]} />
          );
        }}
      </Async>
      <ConfirmDialog open={!!decision} onClose={() => setDecision(null)} title={decision ? `${verb}: ${name}?` : ''} confirmLabel={verb ?? t('Confirm')} danger={decision?.next === 'REJECTED'} pending={!!pending}
        onConfirm={() => {
          const why = decision.next === 'REJECTED' ? reasonProblem(reason) : null;
          setReasonError(why);
          if (why) return false;
          return run(
            () => {
              const extra = decision.next === 'REJECTED' ? reasonBody(reason) : {};
              return decision.rider ? adminApi.setRider(decision.target.id, decision.next, { ...extra, ...(reset ? { resetNoShows: true } : {}) }) : adminApi.setOrganisation(decision.target.id, decision.next, extra);
            },
            { success: t('Saved. They have been notified.'), onDone: query.reload },
          );
        }}>
        {decision?.rider && decision.next === 'REJECTED' && <p className="mb-3">{t('A block works everywhere, even where NGOs have approved this rider.')}</p>}
        {decision?.next === 'REJECTED' && <ReasonPicker list={decision.rider ? 'riderRejection' : 'organisationRejection'} value={reason} onChange={(r) => { setReason(r); setReasonError(null); }} label={t('Reason (they will see it)')} error={reasonError} />}
        {decision?.rider && decision.next === 'VERIFIED' && <p>{t('You have checked the CNIC, face photo, driving licence and vehicle papers. This is the only admin approval: the rider can then apply to up to 3 NGOs and starts once one of them accepts.')}</p>}
        {decision && !decision.rider && decision.next === 'VERIFIED' && <p>{decision.target.type === 'NGO' ? t('Confirm that you have checked this NGO.') : t('Confirm that you have checked the food licence.')}</p>}
        {decision?.rider && decision.next === 'VERIFIED' && <Checkbox className="mt-2" label={t('Also reset their no-show count to zero')} checked={reset} onChange={(e) => setReset(e.target.checked)} />}
      </ConfirmDialog>
      {editing && <LicenceEdit org={editing} onClose={() => setEditing(null)} onDone={query.reload} />}
      {details && <RiderDetails id={details} onClose={() => setDetails(null)} />}
      <ConfirmDialog open={!!blocking} onClose={() => setBlocking(null)} title={blocking ? (blocking.blockedAt ? t('Unblock {name}?', { name: blocking.name }) : t('Block {name}?', { name: blocking.name })) : ''} confirmLabel={blocking?.blockedAt ? t('Unblock') : t('Block')} danger={!blocking?.blockedAt} pending={!!pending}
        reason={blocking && !blocking.blockedAt ? { label: t('Reason (they will see it)'), required: true } : undefined}
        onConfirm={(text) => run(() => adminApi.setBlocked(blocking.id, !blocking.blockedAt, text || undefined), { success: blocking.blockedAt ? t('Unblocked.') : t('Blocked. They cannot log in or act.'), onDone: query.reload })}>
        {blocking?.blockedAt ? t('They can log in and use FoodRescue again.') : t('A blocked organisation cannot log in, list, request or approve riders until you unblock it.')}
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- monitoring

function MonitorListings() {
  const t = useT();
  const [status, setStatus] = useState('OPEN');
  const [search, setSearch] = useState('');
  const query = useApi(() => listingApi.list({ status }), [status], { poll: 45_000 });
  return (
    <>
      <div className="toolbar"><Tabs label={t('Listing status')} value={status} onChange={setStatus} options={[['OPEN', t('Open')], ['CLOSED', t('Closed')], ['EXPIRED', t('Expired')]]} /><SearchInput value={search} onChange={setSearch} label={t('Search')} placeholder={t('Search food or donor')} /></div>
      <Async query={query} loadingLabel={t('Loading listings')}>
        {(rows) => (
          <div key={status} className="fade-in">
            <DataTable key={`${status}${search}`} rows={rows.filter((l) => `${l.description} ${l.donorName}`.toLowerCase().includes(search.toLowerCase()))} pageSize={15}
              empty={<EmptyState icon={Package} title={search ? t('No listings match your search') : t('No listings in this list')} tips={status === 'OPEN' ? [t('Restaurants and marquees list surplus food from their dashboard'), t('Expired and closed food moves to the other tabs')] : undefined} />}
              columns={[
                { header: t('Food'), cell: (l) => (<><Link className="link" to={`/admin/listings/${l.id}`}>{l.description}</Link><p className="text-sm text-ink-soft">{l.category.name}</p></>) },
                { header: t('Donor'), cell: (l) => l.donorName },
                { header: t('Safe time'), cell: (l) => (status === 'OPEN' ? <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} /> : dateTime(l.safeUntil)) },
                { header: t('Listed'), align: 'right', cell: (l) => l.quantities.confirmed },
                { header: t('Free'), align: 'right', cell: (l) => l.quantities.remaining },
                { header: t('Delivered'), align: 'right', cell: (l) => l.quantities.delivered },
              ]} />
          </div>
        )}
      </Async>
    </>
  );
}

function MonitorRequests() {
  const t = useT();
  const [status, setStatus] = useState('OPEN');
  const query = useApi(() => requestApi.list({ status }), [status], { poll: 45_000 });
  return (
    <>
      <div className="toolbar"><Tabs label={t('Request status')} value={status} onChange={setStatus} options={[['OPEN', t('Open')], ['FULFILLED', t('Fulfilled')], ['EXPIRED', t('Expired')], ['CANCELLED', t('Cancelled')]]} /></div>
      <Async query={query} loadingLabel={t('Loading requests')}>
        {(rows) => (
          <div key={status} className="fade-in">
            <DataTable key={status} rows={rows} pageSize={15} empty={<EmptyState icon={HandHeart} title={t('No requests in this list')} tips={status === 'OPEN' ? [t('NGOs post what they need from their dashboard'), t('The matching engine offers food to open requests by itself')] : undefined} />} columns={[
              { header: t('Request'), cell: (r) => <Link className="link" to={`/admin/requests/${r.id}`}>#{r.id} {r.category.name}</Link> },
              { header: t('NGO'), cell: (r) => r.ngo.name },
              { header: t('Needed by'), cell: (r) => dateTime(r.requiredBy) },
              { header: t('Requested'), align: 'right', cell: (r) => r.requestedQuantity },
              { header: t('Delivered'), align: 'right', cell: (r) => r.quantities.delivered },
              { header: t('Still needed'), align: 'right', cell: (r) => r.quantities.remainingNeed },
            ]} />
          </div>
        )}
      </Async>
    </>
  );
}

function MonitorOffers() {
  const t = useT();
  const [status, setStatus] = useState('PROPOSED,ACCEPTED,PICKED_UP');
  const query = useApi(() => allocationApi.list({ status }), [status], { poll: 45_000 });
  return (
    <>
      <div className="toolbar"><Tabs label={t('Allocation status')} value={status} onChange={setStatus} options={[['PROPOSED,ACCEPTED,PICKED_UP', t('In progress')], ['DELIVERED', t('Delivered')], ['REJECTED,EXPIRED,CANCELLED,FAILED', t('Ended')]]} /></div>
      <Async query={query} loadingLabel={t('Loading allocations')}>
        {(rows) => (
          <div key={status} className="fade-in">
            <DataTable key={status} rows={rows} pageSize={15} empty={<EmptyState icon={Shuffle} title={t('No allocations in this list')} tips={status === 'PROPOSED,ACCEPTED,PICKED_UP' ? [t('Allocations appear when the matching engine pairs food with a request'), t('You can run matching or make an offer by hand on the Matching page')] : undefined} action={status === 'PROPOSED,ACCEPTED,PICKED_UP' ? <ButtonLink variant="quiet" size="sm" to="/admin/matching">{t('Open Matching')}</ButtonLink> : undefined} />} columns={[
              { header: t('Offer'), cell: (a) => (<><Link className="link" to={`/admin/offers/${a.id}`}>#{a.id} {a.listing.description}</Link><p className="text-sm text-ink-soft">{t('{from} to {to}', { from: a.listing.organisation?.name ?? '-', to: a.request.ngo.name })}</p></>) },
              { header: t('Servings'), align: 'right', cell: (a) => a.quantity },
              { header: t('Status'), cell: (a) => <Status value={a.status} /> },
              { header: t('Progress'), cell: (a) => <JourneyTrail compact status={a.status} task={a.task} /> },
              { header: t('Offered'), cell: (a) => dateTime(a.proposedAt) },
              { header: '', cell: (a) => <OfferActions size="sm" allocation={a} role="ADMIN" onDone={query.reload} /> },
            ]} />
          </div>
        )}
      </Async>
    </>
  );
}

function MonitorTasks() {
  const t = useT();
  const [status, setStatus] = useState('OPEN,CLAIMED,PICKED_UP,LOCKED');
  const query = useApi(() => taskApi.mine(status), [status], { poll: 30_000 });
  const [run, pending] = useAction();
  return (
    <>
      <div className="toolbar"><Tabs label={t('Delivery status')} value={status} onChange={setStatus} options={[['OPEN,CLAIMED,PICKED_UP,LOCKED', t('Active')], ['LOCKED', t('Locked')], ['DELIVERED', t('Delivered')], ['CANCELLED', t('Cancelled')]]} /></div>
      <Async query={query} loadingLabel={t('Loading deliveries')}>
        {(rows) => (
          <div key={status} className="fade-in">
            <DataTable key={status} rows={rows} pageSize={15} empty={<EmptyState icon={status === 'LOCKED' ? Lock : Truck} title={status === 'LOCKED' ? t('No locked deliveries') : t('No deliveries in this list')} tips={status === 'LOCKED' ? [t('A delivery locks after too many wrong pickup or delivery codes'), t('Unlock it here once you have spoken to the people involved')] : status.includes('CLAIMED') ? [t('A delivery starts when an NGO accepts an offer'), t('Food Riders then claim it from their app')] : undefined} />} columns={[
              { header: t('Task'), cell: (x) => (<><Link className="link" to={`/admin/tasks/${x.id}`}>#{x.id} {t('{n} servings', { n: x.allocation.quantity })}</Link><p className="text-sm text-ink-soft">{t('{from} to {to}', { from: x.allocation.listing.organisation?.name ?? '-', to: x.allocation.request.ngo.name })}</p></>) },
              { header: t('Collector'), cell: (x) => (x.collectorType === 'NGO' ? t('NGO (self-collect)') : x.volunteer?.name ?? t('No rider yet')) },
              { header: t('Status'), cell: (x) => <Status value={x.status} /> },
              { header: t('Progress'), cell: (x) => <JourneyTrail compact status={x.allocation.status} task={x} /> },
              { header: t('Safe time'), cell: (x) => (['DELIVERED', 'CANCELLED'].includes(x.status) ? '-' : <Urgency hoursLeft={x.hoursLeft} nearExpiry={x.nearExpiry} />) },
              { header: '', cell: (x) => x.status === 'LOCKED' && <Button size="sm" loading={pending === x.id} onClick={() => run(() => adminApi.unlockTask(x.id), { key: x.id, success: t('Task unlocked.'), onDone: query.reload })}>{t('Unlock')}</Button> },
            ]} />
          </div>
        )}
      </Async>
    </>
  );
}

/** A tab label with a small icon in front. */
const TabLabel = ({ icon: Icon, children }) => <span className="inline-flex items-center gap-1.5"><Icon size={15} aria-hidden />{children}</span>;

export function Monitoring() {
  const t = useT();
  useTitle(t('Monitoring'));
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'tasks';
  const views = { tasks: MonitorTasks, offers: MonitorOffers, listings: MonitorListings, requests: MonitorRequests };
  const View = views[tab] ?? MonitorTasks;
  return (
    <>
      <PageHeader icon={Activity} title={t('Monitoring')} description={t('Rescue tasks, offers, listings and requests across the platform. Each list shows up to 200 of the most relevant rows and refreshes by itself.')} />
      <div className="mb-5"><Tabs label={t('What to monitor')} value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} options={[
        ['tasks', <TabLabel key="tasks" icon={Truck}>{t('Deliveries')}</TabLabel>],
        ['offers', <TabLabel key="offers" icon={Shuffle}>{t('Allocations')}</TabLabel>],
        ['listings', <TabLabel key="listings" icon={Package}>{t('Listings')}</TabLabel>],
        ['requests', <TabLabel key="requests" icon={HandHeart}>{t('Requests')}</TabLabel>],
      ]} /></div>
      <div key={tab} className="fade-in"><View /></div>
    </>
  );
}

// ---------------------------------------------------------------- reports

function Resolve({ report, onClose, onDone }) {
  const t = useT();
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [reverse, setReverse] = useState(false);
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const canReverse = status === 'UPHELD' && report.allocation.status === 'DELIVERED';
  const submit = (e) => {
    e.preventDefault();
    if (!status || note.trim().length < 3) return setError({ message: t('Choose a decision and write a short note') });
    return run(() => adminApi.resolveReport(report.id, { status, resolutionNote: note.trim(), ...(canReverse && reverse ? { reverseDelivery: true } : {}) }), { success: t('Report resolved.'), onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={t('Resolve report #{id}', { id: report.id })}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        <p className="rounded-md bg-sand p-3">{report.description}</p>
        <Field label={t('Decision')}><Select value={status} onChange={(e) => setStatus(e.target.value)} placeholder={t('Choose one')} options={[['UPHELD', t('Uphold: the report is correct')], ['DISMISSED', t('Dismiss the report')]]} /></Field>
        <Field label={t('Note')}><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
        {canReverse && <Checkbox label={t('Reverse the delivery')} hint={t('It becomes failed and stops counting as rescued.')} checked={reverse} onChange={(e) => setReverse(e.target.checked)} />}
        {status === 'UPHELD' && report.type === 'NO_SHOW' && <Notice tone="warn">{t('Upholding a no-show report adds a no-show to the rider on this task.')}</Notice>}
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>{t('Go back')}</Button><Button type="submit" loading={!!pending}>{t('Resolve report')}</Button></div>
      </form>
    </Modal>
  );
}

/** Rider pay disputes (2026-12-22): the rider said "Not paid" after the NGO marked a ride paid. */
function PayDisputes() {
  const t = useT();
  const query = useApi(() => adminApi.payDisputes(), [], { poll: 60_000 });
  const [settling, setSettling] = useState(null); // { ride, outcome }
  const [run, pending] = useAction();
  const settle = (note) => run(() => adminApi.resolvePayDispute(settling.ride.taskId, settling.outcome, note), {
    success: settling.outcome === 'PAID' ? t('Closed as paid. Both sides were told.') : t('Back on the NGO\'s "to pay" list. Both sides were told.'),
    onDone: query.reload,
  });
  return (
    <section className="mt-8" aria-labelledby="pay-disputes">
      <h2 id="pay-disputes" className="mb-3 flex items-center gap-2.5 text-[1.05rem]"><span className="icon-chip sm" data-tone="red"><Wallet size={15} aria-hidden /></span>{t('Rider pay disputes')}</h2>
      <Async query={query} loadingLabel={t('Loading disputes')}>
        {(rows) => (
          <DataTable rows={rows} rowKey={(r) => r.taskId} empty={<EmptyState compact icon={Wallet} title={t('No payment disputes')}>{t('When a rider says an NGO did not pay a ride it marked paid, it shows here.')}</EmptyState>} columns={[
            { header: t('Rider'), cell: (r) => (<><span className="font-semibold">{r.rider?.name ?? '-'}</span>{r.rider?.phone && <span className="text-ink-soft block text-[0.82rem]">{r.rider.phone}</span>}</>) },
            { header: t('NGO'), cell: (r) => r.ngo },
            { header: t('Ride'), cell: (r) => (<><Link className="link" to={`/admin/tasks/${r.taskId}`}>#{r.taskId}</Link> {r.from}{r.tripKey && <span className="text-ink-soft block text-[0.8rem]">{t('part of a pooled trip')}</span>}</>) },
            { header: t('Fare'), align: 'right', cell: (r) => `Rs ${r.fareRs}` },
            { header: t('Rider says'), cell: (r) => (<><span className="text-danger">&ldquo;{r.disputeReason}&rdquo;</span><span className="text-ink-soft block text-[0.8rem]">{t('Marked paid {date}', { date: dateTime(r.paidAt) })}</span></>) },
            { header: '', cell: (r) => (
              <div className="flex flex-wrap justify-end gap-2">
                <Button size="sm" variant="quiet" onClick={() => setSettling({ ride: r, outcome: 'PAID' })}>{t('Paid after all')}</Button>
                <Button size="sm" onClick={() => setSettling({ ride: r, outcome: 'NOT_PAID' })}>{t('Not paid')}</Button>
              </div>
            ) },
          ]} />
        )}
      </Async>
      <ConfirmDialog open={!!settling} onClose={() => setSettling(null)} pending={!!pending}
        title={settling?.outcome === 'PAID' ? t('Close as paid?') : t('Send back to the NGO to pay?')}
        confirmLabel={settling?.outcome === 'PAID' ? t('Close as paid') : t('Back to "to pay"')}
        reason={{ label: t('What did you find?'), required: true, minLength: 3, maxLength: 500 }}
        onConfirm={async (note) => { await settle(note); setSettling(null); return true; }}>
        {settling?.outcome === 'PAID'
          ? t('Use this when you saw proof of payment (for example a JazzCash receipt).')
          : t('The ride goes back on the NGO\'s "to pay" list, and the NGO marks it paid once it really pays.')}
      </ConfirmDialog>
    </section>
  );
}

export function AdminReports() {
  const t = useT();
  useTitle(t('Reports'));
  const { user } = useAuth();
  const [status, setStatus] = useState('OPEN');
  const query = useApi(() => reportApi.list(status), [status], { poll: 60_000 });
  const [resolving, setResolving] = useState(null);
  return (
    <>
      <PageHeader icon={Flag} title={t('Reports')} description={t('Problems raised about allocations. Resolved by {name} and other administrators.', { name: user.name })} />
      <div className="mb-5"><Tabs label={t('Report status')} value={status} onChange={setStatus} options={[['OPEN', t('Open')], ['UPHELD', t('Upheld')], ['DISMISSED', t('Dismissed')]]} /></div>
      <Async query={query} loadingLabel={t('Loading reports')}>
        {(rows) => (
          <div key={status} className="fade-in">
            <DataTable key={status} rows={rows} empty={<EmptyState icon={Flag} title={status === 'OPEN' ? t('No open reports') : t('No reports here')} tips={status === 'OPEN' ? [t('Restaurants, NGOs and riders report problems from a delivery page'), t('New reports also show on the command centre')] : undefined}>{status === 'OPEN' ? t('Nothing is waiting for a decision.') : undefined}</EmptyState>} columns={[
              { header: t('Report'), cell: (r) => (<div className="flex items-start gap-3"><span className="icon-chip sm max-md:hidden" data-tone={status === 'OPEN' ? 'clay' : status === 'UPHELD' ? 'red' : 'green'}><Flag size={15} aria-hidden /></span><div className="min-w-0"><span className="font-semibold">{REPORT_TYPE_LABEL[r.type]}</span><p className="max-w-md text-sm break-words">{r.description}</p></div></div>) },
              { header: t('From'), cell: (r) => (<>{r.reporter.name}<p className="text-sm text-ink-soft">{dateTime(r.createdAt)}</p></>) },
              { header: t('Allocation'), cell: (r) => (<><Link className="link" to={`/admin/offers/${r.allocationId}`}>#{r.allocationId}</Link> <Status value={r.allocation.status} /></>) },
              status !== 'OPEN' && { header: t('Resolution'), cell: (r) => (<>{r.resolutionNote}<p className="text-sm text-ink-soft">{r.resolvedBy?.name}, {dateTime(r.resolvedAt)}</p></>) },
              status === 'OPEN' && { header: '', cell: (r) => <Button size="sm" onClick={() => setResolving(r)}>{t('Resolve')}</Button> },
            ].filter(Boolean)} />
          </div>
        )}
      </Async>
      <PayDisputes />
      {resolving && <Resolve report={resolving} onClose={() => setResolving(null)} onDone={query.reload} />}
    </>
  );
}
