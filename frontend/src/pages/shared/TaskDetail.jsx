// One rescue task, drawn for whoever is looking: donor, NGO, rider or admin.
// The API decides what each of them may see (addresses, phones, codes).
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Navigation, Phone, Soup } from 'lucide-react';
import { adminApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { dateTime, time, km, servings } from '../../lib/format.js';
import { Async, Button, ConfirmDialog, Facts, Notice, PageHeader, Panel, Status, Urgency } from '../../components/ui/index.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import { Board, Columns } from '../../components/ui/dashboard.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { CodeEntry, CodeTicket, LockedNotice } from '../../components/domain/Handover.jsx';
import RatingPanel from '../../components/domain/RatingPanel.jsx';
import ReportButton from '../../components/domain/ReportDialog.jsx';
import { Deadline } from '../../components/domain/Common.jsx';

/** Explains the claim errors the API returns, using the server's own message. */
export function claimProblem(error) {
  const code = error.details?.code;
  if (code === 'RESERVED_FOR_ORG_RIDERS') return `${error.message} It opens to you at ${time(error.details.availableAt)}.`;
  return error.message;
}

export function taskMarkers(task) {
  const { listing, request } = task.allocation;
  return [
    { lat: listing.latitude, lng: listing.longitude, label: `Pickup: ${listing.organisation?.name ?? 'Donor'}, ${listing.area}`, mark: 'P', kind: 'pickup', approximate: listing.locationHidden },
    { lat: request.ngo.latitude, lng: request.ngo.longitude, label: `Drop-off: ${request.ngo.name}, ${request.ngo.area}`, mark: 'D', kind: 'drop', approximate: request.ngo.locationHidden },
  ];
}

export function Place({ heading, name, place, contact }) {
  const exact = !place.locationHidden && place.address;
  return (
    <div className="min-w-0">
      <h3 className="text-sm font-semibold text-ink-soft">{heading}</h3>
      <p className="font-display mt-0.5 text-lg font-bold">{name}</p>
      <p>{exact ? `${place.address}, ${place.area}` : place.area}</p>
      {!exact && <p className="text-sm text-ink-soft">The exact address is shown only to the people involved while the task is active.</p>}
      <div className="mt-2 flex flex-wrap gap-2">
        {contact?.phone && (
          <a className="btn btn-quiet btn-sm" href={`tel:${contact.phone.replace(/\s/g, '')}`}><Phone size={14} aria-hidden />{contact.name}: {contact.phone}</a>
        )}
        {exact && place.latitude != null && (
          <a className="btn btn-quiet btn-sm" href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`} target="_blank" rel="noreferrer">
            <Navigation size={14} aria-hidden />Open in map
          </a>
        )}
      </div>
    </div>
  );
}

function CollectorActions({ task, reload, selfCollect }) {
  const { allocation } = task;
  if (task.status === 'CLAIMED') {
    return (
      <Panel>
        <h2 className="mb-1 text-xl font-bold">Confirm pickup</h2>
        {task.claimDeadline && <p className="mb-4 text-sm"><Deadline at={task.claimDeadline} prefix="Pick up " /></p>}
        <CodeEntry key="pickup" taskId={task.id} type="pickup" max={allocation.quantity} onDone={reload} giver="the donor" />
      </Panel>
    );
  }
  if (task.status === 'PICKED_UP') {
    return (
      <Panel>
        <h2 className="mb-4 text-xl font-bold">Confirm delivery</h2>
        {selfCollect && <Notice tone="sand" className="mb-4">You are collecting this yourselves. Enter your own delivery code once the food reaches your site.</Notice>}
        <CodeEntry key="deliver" taskId={task.id} type="deliver" max={allocation.quantity - allocation.lostQuantity} onDone={reload} giver={selfCollect ? 'your team (shown above)' : 'the NGO'} />
      </Panel>
    );
  }
  return null;
}

function Detail({ task, reload }) {
  const { user } = useAuth();
  const base = basePath(user);
  const [run, pending] = useAction();
  const [dialog, setDialog] = useState(null);
  const [claimError, setClaimError] = useState('');
  const { allocation } = task;
  const { listing, request } = allocation;
  const selfCollect = task.collectorType === 'NGO';
  const collector = task.yourRole === 'COLLECTOR' || (task.yourRole === 'NGO' && selfCollect);
  const canClaim = user.role === 'VOLUNTEER' && task.status === 'OPEN' && !selfCollect;
  const canReject = (task.yourRole === 'NGO' || user.role === 'ADMIN') && allocation.status === 'PICKED_UP';
  const involved = task.yourRole !== null;

  const claim = () => {
    setClaimError('');
    run(() => taskApi.claim(task.id), {
      success: 'Task claimed. The exact addresses are now shown.',
      onDone: reload,
      onError: (e) => { setClaimError(claimProblem(e)); reload(); return true; },
    });
  };

  return (
    <>
      <PageHeader
        back={[user.role === 'VOLUNTEER' ? (canClaim ? '/rider/available' : '/rider/tasks') : user.role === 'ADMIN' ? '/admin/monitoring?tab=tasks' : user.role === 'NGO' ? '/ngo/deliveries' : `${base}/handovers`, 'Back']}
        title={`${servings(allocation.quantity)} for ${request.ngo.name}`}
        description={listing.description}
      />
      <div className="mb-5 flex flex-wrap gap-2">
        <Status value={task.status} label={task.status === 'OPEN' ? (selfCollect ? 'Open' : 'Waiting for a rider') : undefined} />
        {!['DELIVERED', 'CANCELLED'].includes(task.status) && <Urgency hoursLeft={task.hoursLeft} nearExpiry={task.nearExpiry} />}
      </div>

      <Panel className="mb-5"><JourneyTrail status={allocation.status} task={task} /></Panel>

      {task.status === 'LOCKED' && (
        <div className="mb-5">
          <LockedNotice admin={user.role === 'ADMIN'} />
          {user.role === 'ADMIN' && <Button className="mt-3" loading={!!pending} onClick={() => run(() => adminApi.unlockTask(task.id), { success: 'Task unlocked.', onDone: reload })}>Unlock task</Button>}
        </div>
      )}
      {allocation.status === 'FAILED' && <Notice tone="bad" className="mb-5" title="This delivery failed">{allocation.decisionReason}</Notice>}

      <Columns aside={(
        <>
          <Board title="Food and timing" icon={Soup}>
            <Facts columns={1} className="!gap-y-3" items={[
              ['Category', listing.category?.name],
              ['Servings', allocation.quantity],
              ['Safe until', dateTime(listing.safeUntil)],
              ['Pick up by', allocation.pickupDeadline && dateTime(allocation.pickupDeadline)],
              ['NGO needs it by', dateTime(request.requiredBy)],
              ['Collected by', selfCollect ? 'The NGO itself' : task.volunteer ? task.volunteer.name : 'No rider yet'],
              ['Rider phone', task.volunteer?.phone && <a className="link" href={`tel:${task.volunteer.phone}`}>{task.volunteer.phone}</a>],
              ['Handling notes', listing.handlingNotes],
              ['Dietary information', listing.dietaryInfo],
              ...task.handovers.map((h) => [h.type === 'PICKUP' ? 'Picked up' : 'Delivered', `${servings(h.quantity)} at ${dateTime(h.recordedAt)}`]),
            ]} />
          </Board>
          {(involved || (task.yourRole === 'COLLECTOR' && task.status === 'CLAIMED') || canReject) && (
            <Board title="Actions">
              <div className="grid gap-2 [&>*]:w-full">
                {involved && <Link className="btn btn-quiet btn-sm" to={user.role === 'VOLUNTEER' ? '/rider/tasks' : `${base}/offers/${allocation.id}`}>{user.role === 'VOLUNTEER' ? 'All my tasks' : 'Offer and full timeline'}</Link>}
                {involved && <ReportButton allocationId={allocation.id} />}
                {task.yourRole === 'COLLECTOR' && task.status === 'CLAIMED' && <Button variant="danger" size="sm" onClick={() => setDialog('release')}>Release task</Button>}
                {canReject && <Button variant="danger" size="sm" onClick={() => setDialog('quality')}>Reject food for quality</Button>}
              </div>
            </Board>
          )}
        </>
      )}>
        {(task.codes?.pickupCode || task.codes?.deliveryCode) && (
          <div className="grid gap-3 sm:grid-cols-2 [&>*:only-child]:col-span-full">
            {task.codes.pickupCode && <CodeTicket kind="pickup" code={task.codes.pickupCode} hint="Say it to the collector only when they are with you and take the food." />}
            {task.codes.deliveryCode && <CodeTicket kind="delivery" code={task.codes.deliveryCode} hint={selfCollect ? 'Use it to confirm the food reached your site.' : 'Say it to the rider only after the food has arrived.'} />}
          </div>
        )}

        {canClaim && (
          <Panel>
            {claimError && <Notice tone="warn" className="mb-3" role="alert">{claimError}</Notice>}
            <Button size="lg" className="w-full" loading={!!pending} onClick={claim}>Claim this task</Button>
            <p className="text-ink-soft mt-2 text-sm">Claim only if you can collect in time. A claim that runs out counts as a no-show.</p>
          </Panel>
        )}

        {collector && ['CLAIMED', 'PICKED_UP'].includes(task.status) && <CollectorActions task={task} reload={reload} selfCollect={selfCollect} />}

        <Board title="Pickup and drop-off" icon={MapPin}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Place heading="Pickup" name={listing.organisation?.name ?? 'Donor'} place={listing} contact={task.contacts?.donor} />
            <Place heading="Drop-off" name={request.ngo.name} place={request.ngo} contact={task.contacts?.ngo} />
          </div>
          <div className="mt-5">
            <LeafletMap markers={taskMarkers(task)} route height={240} label="Pickup and drop-off locations" />
            {task.distanceKm !== null && <p className="text-ink-soft mt-2 text-sm">About {km(task.distanceKm)} apart in a straight line.</p>}
          </div>
        </Board>

        {task.status === 'DELIVERED' && !selfCollect && involved && <RatingPanel taskId={task.id} />}
      </Columns>

      <ConfirmDialog open={dialog === 'release'} onClose={() => setDialog(null)} title="Release this task?" confirmLabel="Release task" danger pending={!!pending}
        onConfirm={() => run(() => taskApi.unclaim(task.id), { success: 'Task released. It is open to other riders again.', onDone: reload })}>
        Another rider will be able to claim it. Releasing it in the last minutes of your claim can count as a no-show.
      </ConfirmDialog>
      <ConfirmDialog open={dialog === 'quality'} onClose={() => setDialog(null)} title="Reject this food?" confirmLabel="Reject food" danger pending={!!pending}
        reason={{ label: 'What is wrong with the food?', required: true }}
        onConfirm={(reason) => run(() => taskApi.rejectQuality(task.id, reason), { success: 'Food rejected. All of it is recorded as lost.', onDone: reload })}>
        Do this only when the food arrives and is not fit to serve. The delivery is marked as failed and cannot be undone here.
      </ConfirmDialog>
    </>
  );
}

export default function TaskDetail() {
  const { id } = useParams();
  useTitle(`Task #${id}`);
  const query = useApi(() => taskApi.get(id), [id], { poll: 25_000 });
  return <Async query={query} loadingLabel="Loading task">{(task) => <Detail task={task} reload={query.reload} />}</Async>;
}
