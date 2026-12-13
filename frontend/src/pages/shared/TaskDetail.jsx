// One rescue task, drawn for whoever is looking: donor, NGO, rider or admin.
// The API decides what each of them may see (addresses, phones, codes).
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MapPin, Navigation, Phone, Soup } from 'lucide-react';
import { adminApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { useLiveLocation } from '../../hooks/useLiveLocation.js';
import { basePath } from '../../lib/routes.js';
import { dateTime, time, km, servings } from '../../lib/format.js';
import { Async, Button, ConfirmDialog, Facts, Notice, PageHeader, Panel, Status, Urgency } from '../../components/ui/index.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import { Board, Columns } from '../../components/ui/dashboard.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { ArrivedButton, CodeEntry, CodeTicket, LockedNotice } from '../../components/domain/Handover.jsx';
import { DocumentImage, ReasonPicker, reasonBody } from '../../components/domain/Documents.jsx';
import { HANDOVER_STEP_LABEL } from '../../lib/constants.js';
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
  const markers = [
    { lat: listing.latitude, lng: listing.longitude, label: `Pickup: ${listing.organisation?.name ?? 'Donor'}, ${listing.area}`, mark: 'P', kind: 'pickup', approximate: listing.locationHidden },
    { lat: request.ngo.latitude, lng: request.ngo.longitude, label: `Drop-off: ${request.ngo.name}, ${request.ngo.area}`, mark: 'D', kind: 'drop', approximate: request.ngo.locationHidden },
  ];
  // The rider's live position (shown to the restaurant, the NGO and admins during the task)
  if (task.riderLocation) markers.push({ lat: task.riderLocation.latitude, lng: task.riderLocation.longitude, label: `Rider, ${time(task.riderLocation.at)}`, mark: 'R', kind: 'rider' });
  return markers;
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

const handover = (task, type) => task.handovers.find((h) => h.type === type);

/** Who is at the door: the rider's name and face photo, to check before handing over food. */
function CollectorCheck({ task }) {
  if (!task.volunteer) return null;
  return (
    <div className="bg-sand mb-4 flex items-center gap-4 rounded-lg p-3">
      {task.collectorFace
        ? <DocumentImage id={task.collectorFace.documentId} alt={`Face photo of ${task.volunteer.name}`} className="size-20 shrink-0 rounded-lg object-cover" />
        : <span className="bg-line grid size-20 shrink-0 place-items-center rounded-lg text-xs">No photo</span>}
      <div>
        <p className="font-semibold">{task.volunteer.name}</p>
        {task.volunteer.phone && <p className="text-sm">{task.volunteer.phone}</p>}
        <p className="text-ink-soft text-sm">Check that this is the person in front of you before handing over food.</p>
      </div>
    </div>
  );
}

/** A code that ran out: tell the other side what to do (item 10). */
function CodeRanOut({ stop }) {
  return (
    <Notice tone="warn" className="mb-4" title="The code has run out">
      {stop === 'PICKUP' ? 'Pickup codes last 5 minutes.' : 'Delivery codes last 10 minutes.'} Ask the rider to press "I have arrived" again for a new code.
    </Notice>
  );
}

/** The collector (rider, or NGO staff collecting themselves): arrive, show / enter codes, count. */
function CollectorActions({ task, reload, selfCollect }) {
  const { allocation } = task;
  const pickup = handover(task, 'PICKUP');
  const pickedUp = allocation.quantity - allocation.lostQuantity;
  if (task.status === 'CLAIMED') {
    const code = task.codes?.pickupCode;
    return (
      <Panel>
        <h2 className="mb-1 text-xl font-bold">At the restaurant</h2>
        {task.claimDeadline && <p className="mb-4 text-sm"><Deadline at={task.claimDeadline} prefix="Pick up " /></p>}
        {!code && (
          <>
            <ArrivedButton taskId={task.id} stop="PICKUP" onDone={reload} />
            <p className="text-ink-soft mt-2 text-sm">Press this when you are at the counter. A pickup code appears here for {selfCollect ? 'you' : 'you to show the restaurant'}; it lasts 5 minutes.</p>
          </>
        )}
        {!code && task.codeStatus?.pickup === 'EXPIRED' && <p className="text-danger mb-2 text-sm font-semibold">Your code ran out. Press the button for a new one.</p>}
        {code && (
          <div className="grid gap-3">
            <CodeTicket kind="pickup" code={code} hint={`Show this to the restaurant: they enter it to hand over the food. Valid until ${time(task.codes.pickupCodeExpiresAt)}.`} />
            <div><ArrivedButton taskId={task.id} stop="PICKUP" onDone={reload} again /></div>
          </div>
        )}
        <details className="mt-5">
          <summary className="cursor-pointer text-sm font-semibold">The restaurant gave me a code instead</summary>
          <div className="mt-3"><CodeEntry key="pickup" taskId={task.id} action="pickup" max={allocation.quantity} onDone={reload} giver="the restaurant" quantityLabel="Servings you took" /></div>
        </details>
      </Panel>
    );
  }
  if (task.status === 'PICKED_UP') {
    return (
      <Panel>
        {pickup && pickup.receiverQuantity === null && (
          <div className="mb-6">
            <h2 className="mb-1 text-xl font-bold">How many servings did you take?</h2>
            <p className="text-ink-soft mb-3 text-sm">The restaurant recorded {servings(pickup.giverQuantity)}. Enter your own count.</p>
            <CodeEntry key="pcount" taskId={task.id} action="pickupCount" max={allocation.quantity} expected={pickup.giverQuantity ?? allocation.quantity} onDone={reload} quantityLabel="Servings you took" />
          </div>
        )}
        <h2 className="mb-3 text-xl font-bold">At the NGO</h2>
        {!task.arrivedAtDropoffAt && (
          <>
            <ArrivedButton taskId={task.id} stop="DROPOFF" onDone={reload} />
            <p className="text-ink-soft mt-2 text-sm">Press this when you reach {allocation.request.ngo.name}. They get a delivery code to read to you (valid 10 minutes).</p>
          </>
        )}
        {task.arrivedAtDropoffAt && (
          <>
            {selfCollect && task.codes?.deliveryCode && <div className="mb-4"><CodeTicket kind="delivery" code={task.codes.deliveryCode} hint="Your own delivery code: enter it below once the food is at your site." /></div>}
            <CodeEntry key="deliver" taskId={task.id} action="deliver" max={pickedUp} expected={pickedUp} onDone={reload} giver={selfCollect ? 'your team (shown above)' : 'the NGO'} quantityLabel="Servings handed over" />
            <div className="mt-3"><ArrivedButton taskId={task.id} stop="DROPOFF" onDone={reload} again /></div>
          </>
        )}
      </Panel>
    );
  }
  return null;
}

/** The restaurant: enter the code the collector shows, then (if needed) its count. */
function DonorActions({ task, reload }) {
  const { allocation } = task;
  const pickup = handover(task, 'PICKUP');
  if (task.codes?.pickupCode) return null; // an older task: the restaurant reads out its code (shown above)
  if (['CLAIMED', 'LOCKED'].includes(task.status) && !pickup) {
    if (task.handoverStep !== 'AT_RESTAURANT') {
      return <Notice tone="sand">When the collector arrives, they press "I have arrived" and show you a pickup code. Enter it here before you hand over the food.</Notice>;
    }
    return (
      <Panel>
        <h2 className="mb-1 text-xl font-bold">The collector has arrived</h2>
        <CollectorCheck task={task} />
        {task.codeStatus?.pickup === 'EXPIRED' && <CodeRanOut stop="PICKUP" />}
        {task.codeStatus?.pickup === 'ACTIVE' && task.codeStatus.pickupExpiresAt && <p className="mb-2 text-sm">Their code works until <strong>{time(task.codeStatus.pickupExpiresAt)}</strong>.</p>}
        <p className="text-ink-soft mb-4 text-sm">Ask to see the pickup code on their screen and enter it, with how many servings you hand over.</p>
        <CodeEntry key="dpickup" taskId={task.id} action="pickup" max={allocation.quantity} onDone={reload} giver="the collector (on their screen)" quantityLabel="Servings you hand over" submitLabel="Confirm handover" />
      </Panel>
    );
  }
  if (pickup && pickup.giverQuantity === null && ['PICKED_UP', 'DELIVERED'].includes(task.status)) {
    return (
      <Panel>
        <h2 className="mb-1 text-xl font-bold">How many servings did you hand over?</h2>
        <p className="text-ink-soft mb-3 text-sm">The collector recorded {servings(pickup.receiverQuantity)}.</p>
        <CodeEntry key="dcount" taskId={task.id} action="pickupCount" max={allocation.quantity} expected={pickup.receiverQuantity ?? allocation.quantity} onDone={reload} quantityLabel="Servings handed over" />
      </Panel>
    );
  }
  return null;
}

/** The NGO: read out the delivery code, then confirm how many servings arrived. */
function NgoActions({ task, reload, selfCollect }) {
  const delivery = handover(task, 'DELIVERY');
  if (selfCollect) return null;
  if (task.status === 'PICKED_UP' && task.codeStatus?.delivery === 'EXPIRED') return <CodeRanOut stop="DROPOFF" />;
  if (task.status === 'PICKED_UP' && !task.codes?.deliveryCode) {
    return <Notice tone="sand">The food is on the way. When the rider arrives they press "I have arrived" and your delivery code appears here.</Notice>;
  }
  if (task.status === 'PICKED_UP' && task.codes?.deliveryCode) return <Panel><CollectorCheck task={task} /></Panel>;
  if (task.status === 'DELIVERED' && delivery && delivery.receiverQuantity === null) {
    return (
      <Panel>
        <h2 className="mb-1 text-xl font-bold">How many servings arrived?</h2>
        <p className="text-ink-soft mb-3 text-sm">The rider handed over {servings(delivery.giverQuantity)}. Less than that is reported to the admin and recorded on the rider's record.</p>
        <CodeEntry key="ncount" taskId={task.id} action="deliveryCount" max={delivery.giverQuantity} expected={delivery.giverQuantity} onDone={reload} quantityLabel="Servings received" />
      </Panel>
    );
  }
  return null;
}

// How often an active task's map asks for the rider's position and the road path
const LIVE_REFRESH_MS = 15_000;
const ROAD_COLOUR = '#2563eb';
const APPROACH_COLOUR = '#7c3aed';

/**
 * The task's map: the road from the restaurant to the NGO, and while the rider is on the way
 * their live position, the road to the next stop and "arriving in X min". Refreshes itself.
 */
function TaskMap({ task }) {
  const { user } = useAuth();
  const live = ['CLAIMED', 'PICKED_UP'].includes(task.status);
  const involved = task.yourRole !== null;
  const routeQuery = useApi(() => taskApi.route(task.id), [task.id, task.status], { poll: live ? LIVE_REFRESH_MS : 0, enabled: involved });
  // The rider's own phone keeps sending its position while this page is open
  useLiveLocation(task.yourRole === 'COLLECTOR' && live && !!user.volunteerProfile?.onDuty);

  const r = routeQuery.data;
  const rider = r?.approach?.rider ?? task.riderLocation;
  const markers = taskMarkers(task).filter((m) => m.kind !== 'rider');
  if (rider) markers.push({ lat: rider.latitude, lng: rider.longitude, label: `${task.yourRole === 'COLLECTOR' ? 'You' : 'Rider'}, ${time(rider.at)}`, mark: 'R', kind: 'rider' });
  const paths = [];
  if (r?.stops?.line) paths.push({ line: r.stops.line, colour: ROAD_COLOUR });
  if (r?.approach?.line) paths.push({ line: r.approach.line, colour: APPROACH_COLOUR, dashed: true });

  const stopName = r?.approach?.to === 'DROPOFF' ? task.allocation.request.ngo.name : task.allocation.listing.organisation?.name ?? 'the pickup';
  const road = r?.stops;
  return (
    <>
      {r?.approach && (
        <Notice tone="info" className="mb-3" title={`${task.yourRole === 'COLLECTOR' ? 'You are' : 'The rider is'} about ${r.approach.minutes} min from ${stopName}`}>
          <p className="text-sm">{km(r.approach.km)} {r.approach.source === 'ROAD' ? 'by road' : 'in a straight line'} · position at {time(r.approach.rider.at)} · updates every 15 seconds</p>
        </Notice>
      )}
      <LeafletMap markers={markers} paths={paths.length ? paths : null} route height={400} label="Pickup and drop-off locations" />
      {road ? (
        <p className="text-ink-soft mt-2 text-sm">Restaurant to NGO: about {km(road.km)} {road.source === 'ROAD' ? `by road, about ${road.minutes} minutes' drive (blue line)` : 'in a straight line'}.{r?.approach ? ' Purple dashes: the rider\'s way to the next stop.' : ''}</p>
      ) : task.distanceKm !== null && (
        <p className="text-ink-soft mt-2 text-sm">About {km(task.distanceKm)} {task.distanceSource === 'ROAD' ? `by road${task.travelMinutes ? `, about ${task.travelMinutes} minutes' drive` : ''}` : 'apart in a straight line'}.</p>
      )}
      {live && !rider && involved && task.yourRole !== 'COLLECTOR' && <p className="text-ink-soft text-sm">The rider's live position shows here once their phone shares it.</p>}
      {live && task.yourRole === 'COLLECTOR' && !rider && <p className="text-ink-soft text-sm">Allow location access in your browser and stay on duty, so the restaurant and NGO can see you coming.</p>}
    </>
  );
}

function Detail({ task, reload }) {
  const { user } = useAuth();
  const base = basePath(user);
  const [run, pending] = useAction();
  const [dialog, setDialog] = useState(null);
  const [claimError, setClaimError] = useState('');
  const [cancelReason, setCancelReason] = useState({});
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
        {task.handoverStep && !['DONE', 'CANCELLED', 'WAITING_FOR_RIDER'].includes(task.handoverStep) && <Status value="ACCEPTED" label={HANDOVER_STEP_LABEL[task.handoverStep]} />}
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
              ...task.handovers.map((h) => [
                h.type === 'PICKUP' ? 'Picked up' : 'Delivered',
                `${servings(h.quantity)} at ${dateTime(h.recordedAt)}${h.giverQuantity !== null && h.receiverQuantity !== null && h.giverQuantity !== h.receiverQuantity ? ` (counts: ${h.giverQuantity} given, ${h.receiverQuantity} received)` : ''}${h.giverReason || h.receiverReason ? `. Reason: ${[h.giverReason, h.receiverReason].filter(Boolean).join('; ')}` : ''}`,
              ]),
              ['Rider fare', task.fare?.rs ? `Rs ${task.fare.rs}${task.tripKey ? ` (this stop's share of a ${km(task.fare.km)} trip)` : ` for ${km(task.fare.km)}`}${task.fare.paid ? ' (paid)' : ''}` : task.fare?.estimateRs && !selfCollect ? `About Rs ${task.fare.estimateRs}` : null],
            ]} />
          </Board>
          {(involved || (task.yourRole === 'COLLECTOR' && task.status === 'CLAIMED') || canReject) && (
            <Board title="Actions">
              <div className="grid gap-2 [&>*]:w-full">
                {involved && <Link className="btn btn-quiet btn-sm" to={user.role === 'VOLUNTEER' ? '/rider/tasks' : `${base}/offers/${allocation.id}`}>{user.role === 'VOLUNTEER' ? 'All my tasks' : 'Offer and full timeline'}</Link>}
                {involved && <ReportButton allocationId={allocation.id} />}
                {task.yourRole === 'COLLECTOR' && task.status === 'CLAIMED' && <Button variant="danger" size="sm" onClick={() => setDialog('release')}>Give this task back</Button>}
                {canReject && <Button variant="danger" size="sm" onClick={() => setDialog('quality')}>Reject food for quality</Button>}
              </div>
            </Board>
          )}
        </>
      )}>
        {(task.codes?.pickupCode || task.codes?.deliveryCode) && (
          <div className="grid gap-3 sm:grid-cols-2 [&>*:only-child]:col-span-full">
            {task.codes.pickupCode && task.yourRole === 'DONOR' && <CodeTicket kind="pickup" code={task.codes.pickupCode} hint="Say it to the collector only when they are with you and take the food." />}
            {task.codes.deliveryCode && !selfCollect && <CodeTicket kind="delivery" code={task.codes.deliveryCode} hint={`Read it to the rider now that the food has arrived. Valid until ${time(task.codes.deliveryCodeExpiresAt)}.`} />}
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
        {task.yourRole === 'DONOR' && <DonorActions task={task} reload={reload} />}
        {task.yourRole === 'NGO' && <NgoActions task={task} reload={reload} selfCollect={selfCollect} />}

        <Board title="Pickup and drop-off" icon={MapPin}>
          <div className="grid gap-5 sm:grid-cols-2">
            <Place heading="Pickup" name={listing.organisation?.name ?? 'Donor'} place={listing} contact={task.contacts?.donor} />
            <Place heading="Drop-off" name={request.ngo.name} place={request.ngo} contact={task.contacts?.ngo} />
          </div>
          <div className="mt-5">
            <TaskMap task={task} />
          </div>
        </Board>

        {task.status === 'DELIVERED' && !selfCollect && involved && <RatingPanel taskId={task.id} />}
      </Columns>

      <ConfirmDialog open={dialog === 'release'} onClose={() => setDialog(null)} title="Give this task back?" confirmLabel="Give it back" danger pending={!!pending}
        onConfirm={() => run(() => taskApi.unclaim(task.id, reasonBody(cancelReason)), {
          success: (r) => (r.cancellation?.late ? 'Task given back. This counts as a late cancellation.' : 'Task given back, no penalty. It is open to other riders again.'),
          onDone: reload,
        })}>
        <p className="mb-3">Within 5 minutes of claiming, before you arrive, it is free. Later it counts: 2 late cancellations in 30 days give a warning, 3 mean the NGO blocks you until it lifts the block.</p>
        <ReasonPicker list="riderCancellation" value={cancelReason} onChange={setCancelReason} label="Why are you giving it back?" />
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
  const query = useApi(() => taskApi.get(id), [id], { poll: LIVE_REFRESH_MS });
  return <Async query={query} loadingLabel="Loading task">{(task) => <Detail task={task} reload={query.reload} />}</Async>;
}
