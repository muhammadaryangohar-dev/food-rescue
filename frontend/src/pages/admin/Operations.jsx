// Admin operations: overview queue, approvals, monitoring and issue reports.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BadgeCheck, CircleCheckBig, Flag, Gauge, Lock, Percent, RefreshCw, ShieldCheck, Shuffle, Trash2, TriangleAlert, Users } from 'lucide-react';
import { adminApi, allocationApi, insightApi, listingApi, reportApi, requestApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { NGO_TYPE_LABEL, ORG_TYPE_LABEL, REPORT_TYPE_LABEL, VEHICLE_LABEL } from '../../lib/constants.js';
import { date, dateOnly, dateTime, num, percent } from '../../lib/format.js';
import { Async, Button, Checkbox, ConfirmDialog, DataTable, EmptyState, Facts, Field, Figures, FormError, Modal, Notice, PageHeader, Panel, SearchInput, Select, Status, Tabs, Tag, Textarea, Urgency } from '../../components/ui/index.jsx';
import ChartPanel, { SERIES } from '../../components/domain/Chart.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import { OfferActions } from '../../components/domain/Offers.jsx';
import { Board, BoardEmpty, BoardLink, Columns, Shortcuts, Welcome, greeting } from '../../components/ui/dashboard.jsx';

// ---------------------------------------------------------------- overview

/** Three things only an administrator can clear. */
function Queue({ items }) {
  return (
    <ul className="mb-5 grid gap-3 md:grid-cols-3">
      {items.map(({ to, icon: Icon, label, count, hint }) => (
        <li key={label}>
          <Link to={to} className="panel hover:!border-green/40 flex h-full items-center gap-3.5 px-5 py-4">
            <Icon size={18} strokeWidth={1.7} className="text-green shrink-0" aria-hidden />
            <span className="min-w-0 flex-1"><span className="block text-[0.9rem] leading-snug font-semibold">{label}</span><span className="text-ink-soft text-[0.79rem]">{hint}</span></span>
            {count > 0 && <span className="bg-clay size-1.5 shrink-0 rounded-full" aria-hidden />}
            <span className="font-display text-2xl font-semibold tabular-nums">{count ?? '-'}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AdminOverview() {
  useTitle('Admin overview');
  const { user } = useAuth();
  const verifications = useApi(() => adminApi.verifications('PENDING'), [], { poll: 45_000 });
  const locked = useApi(() => taskApi.mine('LOCKED'), [], { poll: 45_000 });
  const reports = useApi(() => reportApi.list('OPEN'), [], { poll: 60_000 });
  const listings = useApi(() => listingApi.list({ status: 'OPEN' }), [], { poll: 60_000 });
  const impact = useApi(() => insightApi.impact({ scope: 'all', days: 30 }), []);
  const [run, pending] = useAction();
  const [sweep, setSweep] = useState(null);
  const urgent = listings.data?.filter((l) => l.nearExpiry && l.quantities.remaining > 0) ?? [];

  return (
    <>
      <Welcome hello={`${greeting()}, ${user.name.split(' ')[0]}`} title="Platform overview" description="What needs an administrator now, then how the platform is doing."
        actions={<Button variant="accent" loading={!!pending} onClick={() => run(() => adminApi.sweep(), { success: 'Expiry sweep finished.', onDone: async (r) => { setSweep(r); await Promise.all([locked.reload(), listings.reload()]); } })}><RefreshCw size={16} aria-hidden />Run expiry sweep</Button>} />
      {sweep && (
        <Notice tone="sand" className="mb-5" title="Sweep result">
          {Object.entries(sweep).filter(([, v]) => typeof v === 'number').map(([k, v]) => `${k.replace(/([A-Z])/g, ' $1').toLowerCase()}: ${v}`).join(' · ')}
        </Notice>
      )}
      <h2 className="sr-only">Needs attention</h2>
      <Queue items={[
        { to: '/admin/approvals', icon: BadgeCheck, label: 'Waiting for approval', hint: 'Organisations to check', count: verifications.data?.organisations.length },
        { to: '/admin/monitoring?tab=tasks', icon: Lock, label: 'Locked tasks', hint: 'Too many wrong codes', count: locked.data?.length },
        { to: '/admin/reports', icon: Flag, label: 'Open reports', hint: 'Problems to resolve', count: reports.data?.length },
      ]} />
      {impact.data && (
        <Figures className="mb-5" items={[
          { label: 'Rescued, 30 days', value: num(impact.data.totals.rescued), note: `${num(impact.data.totals.deliveries)} verified deliveries`, icon: CircleCheckBig },
          { label: 'Prevented', value: num(impact.data.totals.prevented), note: 'self-reported', icon: ShieldCheck },
          { label: 'Lost', value: num(impact.data.totals.lost), note: 'expired or lost on the way', icon: Trash2 },
          { label: 'Rescue rate', value: percent(impact.data.totals.rescueRate), note: `of ${num(impact.data.totals.listed)} listed`, icon: Percent },
        ]} />
      )}
      <Columns aside={(
        <>
          <Board title="Close to safe time" description="Open food not yet offered in full" icon={TriangleAlert} pad={false}>
            <Async query={listings}>
              {() => (urgent.length === 0 ? <BoardEmpty title="Nothing urgent right now" /> : (
                <ul className="divide-line divide-y">
                  {urgent.slice(0, 6).map((l) => <li key={l.id} className="px-4 py-3 sm:px-5"><p><Link className="link text-[0.93rem]" to={`/admin/listings/${l.id}`}>{l.quantities.remaining} servings: {l.description}</Link></p><div className="mt-1.5"><Urgency hoursLeft={l.hoursLeft} nearExpiry /></div></li>)}
                </ul>
              ))}
            </Async>
          </Board>
          <Shortcuts items={[
            { to: '/admin/matching', icon: Shuffle, label: 'Matching', hint: 'Run or compare weights' },
            { to: '/admin/users', icon: Users, label: 'Users', hint: 'Accounts and access' },
            { to: '/admin/reliability', icon: Gauge, label: 'Reliability', hint: 'NGOs and riders' },
          ]} />
        </>
      )}>
        <Async query={impact}>
          {(data) => <ChartPanel title="Last 30 days" data={data.trend} xKey="period" formatX={(v) => date(`${v}T00:00:00Z`).replace(/ \d{4}$/, '')} series={[SERIES.rescued, SERIES.prevented, SERIES.lost]} />}
        </Async>
        <p><BoardLink to="/admin/impact">Full impact and fairness</BoardLink></p>
      </Columns>
    </>
  );
}

// ---------------------------------------------------------------- approvals

function OrgReview({ org, onDecide }) {
  const donor = org.type !== 'NGO';
  return (
    <Panel>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold">{org.name}</h3>
          <div className="mt-1.5 flex flex-wrap gap-2"><Tag icon={false}>{ORG_TYPE_LABEL[org.type]}</Tag><Status value={org.verificationStatus} label={org.verificationStatus === 'REJECTED' ? 'Not approved' : undefined} />{org.licenceExpired && <Tag tone="bad">Licence expired</Tag>}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {org.verificationStatus !== 'VERIFIED' && <Button size="sm" disabled={org.licenceExpired} onClick={() => onDecide(org, 'VERIFIED')}>Approve</Button>}
          {org.verificationStatus !== 'REJECTED' && <Button variant="danger" size="sm" onClick={() => onDecide(org, 'REJECTED')}>{org.verificationStatus === 'VERIFIED' ? 'Revoke' : 'Reject'}</Button>}
          {org.verificationStatus !== 'PENDING' && <Button variant="quiet" size="sm" onClick={() => onDecide(org, 'PENDING')}>Send back to pending</Button>}
        </div>
      </div>
      <Facts columns={3} className="mt-4" items={[
        ['Address', `${org.address}, ${org.area}`],
        ['Registered', date(org.createdAt)],
        ['Accounts', org.users.map((u) => `${u.name} (${u.email}${u.phone ? `, ${u.phone}` : ''})`).join('; ')],
        donor && ['Food licence', org.licenceNumber],
        donor && ['Issued by', org.licenceAuthority],
        donor && ['Expires', org.licenceExpiresOn ? dateOnly(org.licenceExpiresOn) : 'No expiry recorded'],
        !donor && ['NGO type', NGO_TYPE_LABEL[org.ngoType]],
        !donor && ['People served', org.beneficiaries],
        !donor && ['Daily capacity', org.dailyCapacity],
        !donor && ['Service radius', org.serviceRadiusKm && `${org.serviceRadiusKm} km`],
        !donor && ['About', org.description],
      ].filter(Boolean)} />
      {org.licenceExpired && <p className="mt-3 text-sm text-danger">An expired licence cannot be approved. The business must add a renewed licence in its profile.</p>}
    </Panel>
  );
}

export function Approvals() {
  useTitle('Approvals');
  const [status, setStatus] = useState('PENDING');
  const [kind, setKind] = useState('organisations');
  const [search, setSearch] = useState('');
  const query = useApi(() => adminApi.verifications(status), [status], { poll: 60_000 });
  const [decision, setDecision] = useState(null);
  const [reset, setReset] = useState(false);
  const [run, pending] = useAction();

  const ask = (target, next, rider) => { setReset(false); setDecision({ target, next, rider }); };
  const name = decision && (decision.rider ? decision.target.user.name : decision.target.name);
  const verb = decision && (decision.next === 'VERIFIED' ? 'Approve' : decision.next === 'PENDING' ? 'Set to pending' : decision.rider ? 'Block' : 'Reject');

  return (
    <>
      <PageHeader title="Approvals" description="Approve organisations after checking their details. Food Riders are normally approved by the organisations they ride for; you can also approve or block one." />
      <div className="toolbar">
        <Tabs label="Kind" value={kind} onChange={setKind} options={[['organisations', 'Organisations', query.data?.organisations.length], ['riders', 'Food Riders', query.data?.volunteers.length]]} />
        <Tabs label="Status" value={status} onChange={setStatus} options={[['PENDING', 'Pending'], ['VERIFIED', 'Approved'], ['REJECTED', kind === 'riders' ? 'Blocked' : 'Rejected']]} />
        <SearchInput value={search} onChange={setSearch} placeholder="Search name" />
      </div>
      <Async query={query}>
        {(data) => {
          const needle = search.trim().toLowerCase();
          if (kind === 'organisations') {
            const rows = data.organisations.filter((o) => o.name.toLowerCase().includes(needle));
            if (!rows.length) return <EmptyState icon={BadgeCheck} title="No organisations in this list" />;
            if (status === 'PENDING') return <div className="grid gap-4">{rows.map((o) => <OrgReview key={o.id} org={o} onDecide={ask} />)}</div>;
            return (
              <DataTable key={status} rows={rows} pageSize={15} columns={[
                { header: 'Organisation', cell: (o) => (<><span className="font-semibold">{o.name}</span><p className="text-sm text-ink-soft">{ORG_TYPE_LABEL[o.type]} · {o.area}</p></>) },
                { header: 'Licence or type', cell: (o) => (o.type === 'NGO' ? NGO_TYPE_LABEL[o.ngoType] : (<>{o.licenceNumber}{o.licenceExpired && <Tag tone="bad" className="ml-1">Expired</Tag>}<p className="text-sm text-ink-soft">{o.licenceExpiresOn ? `to ${dateOnly(o.licenceExpiresOn)}` : ''}</p></>)) },
                { header: '', cell: (o) => (<div className="flex flex-wrap gap-2">{status === 'REJECTED' && <Button size="sm" disabled={o.licenceExpired} onClick={() => ask(o, 'VERIFIED')}>Approve</Button>}{status === 'VERIFIED' && <Button variant="danger" size="sm" onClick={() => ask(o, 'REJECTED')}>Revoke</Button>}<Button variant="quiet" size="sm" onClick={() => ask(o, 'PENDING')}>Set pending</Button></div>) },
              ]} />
            );
          }
          const rows = data.volunteers.filter((v) => v.user.name.toLowerCase().includes(needle));
          return (
            <DataTable key={status} rows={rows} empty={<EmptyState title="No riders in this list" />} columns={[
              { header: 'Rider', cell: (v) => (<><span className="font-semibold">{v.user.name}</span><p className="text-sm text-ink-soft">{v.user.email}{v.user.phone && ` · ${v.user.phone}`}</p></>) },
              { header: 'Vehicle', cell: (v) => (v.vehicleType ? `${VEHICLE_LABEL[v.vehicleType]} (${v.maxServings ?? '-'})` : '-') },
              { header: 'CNIC ends', cell: (v) => v.cnicLast4 ?? '-' },
              { header: 'No-shows', align: 'right', cell: (v) => v.noShowCount },
              { header: '', cell: (v) => (
                <div className="flex flex-wrap gap-2">
                  {status !== 'VERIFIED' && <Button size="sm" onClick={() => ask(v, 'VERIFIED', true)}>Approve</Button>}
                  {status !== 'REJECTED' && <Button variant="danger" size="sm" onClick={() => ask(v, 'REJECTED', true)}>Block</Button>}
                  {status === 'REJECTED' && <Button variant="quiet" size="sm" onClick={() => ask(v, 'PENDING', true)}>Unblock to pending</Button>}
                  {status === 'VERIFIED' && v.noShowCount > 0 && <Button variant="quiet" size="sm" onClick={() => { setReset(true); setDecision({ target: v, next: 'VERIFIED', rider: true }); }}>Reset no-shows</Button>}
                </div>
              ) },
            ]} />
          );
        }}
      </Async>
      <ConfirmDialog open={!!decision} onClose={() => setDecision(null)} title={decision ? `${verb}: ${name}?` : ''} confirmLabel={verb ?? 'Confirm'} danger={decision?.next === 'REJECTED'} pending={!!pending}
        onConfirm={() => run(
          () => (decision.rider ? adminApi.setRider(decision.target.id, decision.next, reset) : adminApi.setOrganisation(decision.target.id, decision.next)),
          { success: 'Saved. They have been notified.', onDone: query.reload },
        )}>
        {decision?.rider && decision.next === 'REJECTED' && <p>A block works everywhere, even where organisations have approved this rider.</p>}
        {decision && !decision.rider && decision.next === 'VERIFIED' && <p>Confirm that you have checked {decision.target.type === 'NGO' ? 'this NGO' : 'the food licence'}.</p>}
        {decision?.rider && decision.next === 'VERIFIED' && <Checkbox className="mt-2" label="Also reset their no-show count to zero" checked={reset} onChange={(e) => setReset(e.target.checked)} />}
      </ConfirmDialog>
    </>
  );
}

// ---------------------------------------------------------------- monitoring

function MonitorListings() {
  const [status, setStatus] = useState('OPEN');
  const [search, setSearch] = useState('');
  const query = useApi(() => listingApi.list({ status }), [status], { poll: 45_000 });
  return (
    <>
      <div className="toolbar"><Tabs value={status} onChange={setStatus} options={[['OPEN', 'Open'], ['CLOSED', 'Closed'], ['EXPIRED', 'Expired']]} /><SearchInput value={search} onChange={setSearch} placeholder="Search food or donor" /></div>
      <Async query={query}>
        {(rows) => (
          <DataTable key={`${status}${search}`} rows={rows.filter((l) => `${l.description} ${l.donorName}`.toLowerCase().includes(search.toLowerCase()))} pageSize={15} empty={<EmptyState title="No listings" />} columns={[
            { header: 'Food', cell: (l) => (<><Link className="link" to={`/admin/listings/${l.id}`}>{l.description}</Link><p className="text-sm text-ink-soft">{l.category.name}</p></>) },
            { header: 'Donor', cell: (l) => l.donorName },
            { header: 'Safe time', cell: (l) => (status === 'OPEN' ? <Urgency hoursLeft={l.hoursLeft} nearExpiry={l.nearExpiry} /> : dateTime(l.safeUntil)) },
            { header: 'Listed', align: 'right', cell: (l) => l.quantities.confirmed },
            { header: 'Free', align: 'right', cell: (l) => l.quantities.remaining },
            { header: 'Delivered', align: 'right', cell: (l) => l.quantities.delivered },
          ]} />
        )}
      </Async>
    </>
  );
}

function MonitorRequests() {
  const [status, setStatus] = useState('OPEN');
  const query = useApi(() => requestApi.list({ status }), [status], { poll: 45_000 });
  return (
    <>
      <div className="toolbar"><Tabs value={status} onChange={setStatus} options={[['OPEN', 'Open'], ['FULFILLED', 'Fulfilled'], ['EXPIRED', 'Expired'], ['CANCELLED', 'Cancelled']]} /></div>
      <Async query={query}>
        {(rows) => (
          <DataTable key={status} rows={rows} pageSize={15} empty={<EmptyState title="No requests" />} columns={[
            { header: 'Request', cell: (r) => <Link className="link" to={`/admin/requests/${r.id}`}>#{r.id} {r.category.name}</Link> },
            { header: 'NGO', cell: (r) => r.ngo.name },
            { header: 'Needed by', cell: (r) => dateTime(r.requiredBy) },
            { header: 'Requested', align: 'right', cell: (r) => r.requestedQuantity },
            { header: 'Delivered', align: 'right', cell: (r) => r.quantities.delivered },
            { header: 'Still needed', align: 'right', cell: (r) => r.quantities.remainingNeed },
          ]} />
        )}
      </Async>
    </>
  );
}

function MonitorOffers() {
  const [status, setStatus] = useState('PROPOSED,ACCEPTED,PICKED_UP');
  const query = useApi(() => allocationApi.list({ status }), [status], { poll: 45_000 });
  return (
    <>
      <div className="toolbar"><Tabs value={status} onChange={setStatus} options={[['PROPOSED,ACCEPTED,PICKED_UP', 'In progress'], ['DELIVERED', 'Delivered'], ['REJECTED,EXPIRED,CANCELLED,FAILED', 'Ended']]} /></div>
      <Async query={query}>
        {(rows) => (
          <DataTable key={status} rows={rows} pageSize={15} empty={<EmptyState title="No offers" />} columns={[
            { header: 'Offer', cell: (a) => (<><Link className="link" to={`/admin/offers/${a.id}`}>#{a.id} {a.listing.description}</Link><p className="text-sm text-ink-soft">{a.listing.organisation?.name} to {a.request.ngo.name}</p></>) },
            { header: 'Servings', align: 'right', cell: (a) => a.quantity },
            { header: 'Status', cell: (a) => <Status value={a.status} /> },
            { header: 'Progress', cell: (a) => <JourneyTrail compact status={a.status} task={a.task} /> },
            { header: 'Offered', cell: (a) => dateTime(a.proposedAt) },
            { header: '', cell: (a) => <OfferActions size="sm" allocation={a} role="ADMIN" onDone={query.reload} /> },
          ]} />
        )}
      </Async>
    </>
  );
}

function MonitorTasks() {
  const [status, setStatus] = useState('OPEN,CLAIMED,PICKED_UP,LOCKED');
  const query = useApi(() => taskApi.mine(status), [status], { poll: 30_000 });
  const [run, pending] = useAction();
  return (
    <>
      <div className="toolbar"><Tabs value={status} onChange={setStatus} options={[['OPEN,CLAIMED,PICKED_UP,LOCKED', 'Active'], ['LOCKED', 'Locked'], ['DELIVERED', 'Delivered'], ['CANCELLED', 'Cancelled']]} /></div>
      <Async query={query}>
        {(rows) => (
          <DataTable key={status} rows={rows} pageSize={15} empty={<EmptyState title="No tasks in this list" />} columns={[
            { header: 'Task', cell: (t) => (<><Link className="link" to={`/admin/tasks/${t.id}`}>#{t.id} {t.allocation.quantity} servings</Link><p className="text-sm text-ink-soft">{t.allocation.listing.organisation?.name} to {t.allocation.request.ngo.name}</p></>) },
            { header: 'Collector', cell: (t) => (t.collectorType === 'NGO' ? 'NGO (self-collect)' : t.volunteer?.name ?? 'No rider yet') },
            { header: 'Status', cell: (t) => <Status value={t.status} /> },
            { header: 'Progress', cell: (t) => <JourneyTrail compact status={t.allocation.status} task={t} /> },
            { header: 'Safe time', cell: (t) => (['DELIVERED', 'CANCELLED'].includes(t.status) ? '-' : <Urgency hoursLeft={t.hoursLeft} nearExpiry={t.nearExpiry} />) },
            { header: '', cell: (t) => t.status === 'LOCKED' && <Button size="sm" loading={pending === t.id} onClick={() => run(() => adminApi.unlockTask(t.id), { key: t.id, success: 'Task unlocked.', onDone: query.reload })}>Unlock</Button> },
          ]} />
        )}
      </Async>
    </>
  );
}

export function Monitoring() {
  useTitle('Monitoring');
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'tasks';
  const views = { tasks: MonitorTasks, offers: MonitorOffers, listings: MonitorListings, requests: MonitorRequests };
  const View = views[tab] ?? MonitorTasks;
  return (
    <>
      <PageHeader title="Monitoring" description="Rescue tasks, offers, listings and requests across the platform. Each list shows up to 200 of the most relevant rows." />
      <div className="mb-4"><Tabs label="What to monitor" value={tab} onChange={(v) => setParams({ tab: v }, { replace: true })} options={[['tasks', 'Deliveries'], ['offers', 'Allocations'], ['listings', 'Listings'], ['requests', 'Requests']]} /></div>
      <View />
    </>
  );
}

// ---------------------------------------------------------------- reports

function Resolve({ report, onClose, onDone }) {
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [reverse, setReverse] = useState(false);
  const [error, setError] = useState(null);
  const [run, pending] = useAction();
  const canReverse = status === 'UPHELD' && report.allocation.status === 'DELIVERED';
  const submit = (e) => {
    e.preventDefault();
    if (!status || note.trim().length < 3) return setError({ message: 'Choose a decision and write a short note' });
    return run(() => adminApi.resolveReport(report.id, { status, resolutionNote: note.trim(), ...(canReverse && reverse ? { reverseDelivery: true } : {}) }), { success: 'Report resolved.', onDone: async () => { onClose(); await onDone(); }, onError: (err) => { setError(err); return true; } });
  };
  return (
    <Modal open onClose={onClose} title={`Resolve report #${report.id}`}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <FormError error={error} />
        <p className="rounded-md bg-sand p-3">{report.description}</p>
        <Field label="Decision"><Select value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Choose one" options={[['UPHELD', 'Uphold: the report is correct'], ['DISMISSED', 'Dismiss the report']]} /></Field>
        <Field label="Note"><Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} /></Field>
        {canReverse && <Checkbox label="Reverse the delivery" hint="It becomes failed and stops counting as rescued." checked={reverse} onChange={(e) => setReverse(e.target.checked)} />}
        {status === 'UPHELD' && report.type === 'NO_SHOW' && <Notice tone="warn">Upholding a no-show report adds a no-show to the rider on this task.</Notice>}
        <div className="flex justify-end gap-2"><Button variant="quiet" onClick={onClose}>Go back</Button><Button type="submit" loading={!!pending}>Resolve report</Button></div>
      </form>
    </Modal>
  );
}

export function AdminReports() {
  useTitle('Reports');
  const { user } = useAuth();
  const [status, setStatus] = useState('OPEN');
  const query = useApi(() => reportApi.list(status), [status], { poll: 60_000 });
  const [resolving, setResolving] = useState(null);
  return (
    <>
      <PageHeader title="Reports" description={`Problems raised about allocations. Resolved by ${user.name} and other administrators.`} />
      <div className="mb-4"><Tabs value={status} onChange={setStatus} options={[['OPEN', 'Open'], ['UPHELD', 'Upheld'], ['DISMISSED', 'Dismissed']]} /></div>
      <Async query={query}>
        {(rows) => (
          <DataTable key={status} rows={rows} empty={<EmptyState icon={Flag} title="No reports here" />} columns={[
            { header: 'Report', cell: (r) => (<><span className="font-semibold">{REPORT_TYPE_LABEL[r.type]}</span><p className="max-w-md text-sm">{r.description}</p></>) },
            { header: 'From', cell: (r) => (<>{r.reporter.name}<p className="text-sm text-ink-soft">{dateTime(r.createdAt)}</p></>) },
            { header: 'Allocation', cell: (r) => (<><Link className="link" to={`/admin/offers/${r.allocationId}`}>#{r.allocationId}</Link> <Status value={r.allocation.status} /></>) },
            status !== 'OPEN' && { header: 'Resolution', cell: (r) => (<>{r.resolutionNote}<p className="text-sm text-ink-soft">{r.resolvedBy?.name}, {dateTime(r.resolvedAt)}</p></>) },
            status === 'OPEN' && { header: '', cell: (r) => <Button size="sm" onClick={() => setResolving(r)}>Resolve</Button> },
          ].filter(Boolean)} />
        )}
      </Async>
      {resolving && <Resolve report={resolving} onClose={() => setResolving(null)} onDone={query.reload} />}
    </>
  );
}
