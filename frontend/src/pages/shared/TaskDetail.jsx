// One rescue task, drawn for whoever is looking: donor, NGO, rider or admin.
// The API decides what each of them may see (addresses, phones, codes).
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ClipboardCheck, HandHeart, ListChecks, MapPin, Navigation, PackageCheck, Phone, Soup, Store } from 'lucide-react';
import { adminApi, taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { useLiveLocation } from '../../hooks/useLiveLocation.js';
import { basePath } from '../../lib/routes.js';
import { dateTime, time, km, servings } from '../../lib/format.js';
import { Async, Button, ConfirmDialog, Facts, Notice, PageHeader, Panel, Status, Urgency, cx } from '../../components/ui/index.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';
import TaskProgress from '../../components/domain/TaskProgress.jsx';
import { Board } from '../../components/ui/dashboard.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { ArrivedButton, CodeEntry, CodeTicket, LockedNotice } from '../../components/domain/Handover.jsx';
import { DocumentImage, ReasonPicker, reasonBody, reasonProblem } from '../../components/domain/Documents.jsx';
import { capitalise, handoverStepLabel, pickupPlace } from '../../lib/constants.js';
import RatingPanel from '../../components/domain/RatingPanel.jsx';
import ReportButton from '../../components/domain/ReportDialog.jsx';
import { Deadline } from '../../components/domain/Common.jsx';

// English fallback for the helpers below when no translator is passed in (callers outside a component)
const plain = (text, vars) => (vars ? Object.entries(vars).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, String(v)), text) : text);

/** Explains the claim errors the API returns, using the server's own message. */
export function claimProblem(error, t = plain) {
  const code = error.details?.code;
  if (code === 'RESERVED_FOR_ORG_RIDERS') return `${error.message} ${t('It opens to you at {time}.', { time: time(error.details.availableAt) })}`;
  return error.message;
}

export function taskMarkers(task, t = plain) {
  const { listing, request } = task.allocation;
  const markers = [
    { lat: listing.latitude, lng: listing.longitude, label: t('Pickup: {name}, {area}', { name: listing.organisation?.name ?? t('Donor'), area: listing.area }), mark: 'P', kind: 'pickup', approximate: listing.locationHidden },
    { lat: request.ngo.latitude, lng: request.ngo.longitude, label: t('Drop-off: {name}, {area}', { name: request.ngo.name, area: request.ngo.area }), mark: 'D', kind: 'drop', approximate: request.ngo.locationHidden },
  ];
  // The rider's live position (shown to the restaurant, the NGO and admins during the task)
  if (task.riderLocation) markers.push({ lat: task.riderLocation.latitude, lng: task.riderLocation.longitude, label: t('Rider, {time}', { time: time(task.riderLocation.at) }), mark: 'R', kind: 'rider' });
  return markers;
}

export function Place({ heading, name, place, contact, drop }) {
  const t = useT();
  const exact = !place.locationHidden && place.address;
  const Icon = drop ? HandHeart : Store;
  return (
    <div className="border-line bg-sand/60 flex min-w-0 gap-3 rounded-lg border p-4">
      <span className="icon-chip" data-tone={drop ? 'clay' : 'green'}><Icon size={18} strokeWidth={2} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <h3 className="text-[0.75rem] font-semibold tracking-wide text-ink-soft uppercase">{heading}</h3>
        <p className="font-display mt-0.5 text-lg leading-snug font-bold">{name}</p>
        <p>{exact ? `${place.address}, ${place.area}` : place.area}</p>
        {!exact && <p className="text-sm text-ink-soft">{t('The exact address is shown only to the people involved while the task is active.')}</p>}
        <div className="mt-2 flex flex-wrap gap-2">
          {contact?.phone && (
            <a className="btn btn-quiet min-h-11" href={`tel:${contact.phone.replace(/\s/g, '')}`}><Phone size={15} aria-hidden />{contact.name}: {contact.phone}</a>
          )}
          {exact && place.latitude != null && (
            <a className="btn btn-quiet min-h-11" href={`https://www.openstreetmap.org/?mlat=${place.latitude}&mlon=${place.longitude}#map=17/${place.latitude}/${place.longitude}`} target="_blank" rel="noreferrer">
              <Navigation size={15} aria-hidden />{t('Open in map')}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}

/** The heading of one handover step: an icon badge, the title and an optional line under it. */
function StepHead({ icon: Icon, tone = 'green', title, children, className }) {
  return (
    <div className={cx('mb-4 flex items-start gap-3', className)}>
      <span className="icon-chip" data-tone={tone}><Icon size={19} strokeWidth={2} aria-hidden /></span>
      <div className="min-w-0 pt-0.5">
        <h2 className="text-xl leading-tight font-bold">{title}</h2>
        {children && <div className="mt-1 text-sm">{children}</div>}
      </div>
    </div>
  );
}

const handover = (task, type) => task.handovers.find((h) => h.type === type);

/** Who is at the door: the rider's name and face photo, to check before handing over food. */
function CollectorCheck({ task }) {
  const t = useT();
  if (!task.volunteer) return null;
  return (
    <div className="bg-sand border-line mb-4 flex items-center gap-4 rounded-lg border p-3">
      {task.collectorFace
        ? <DocumentImage id={task.collectorFace.documentId} alt={t('Face photo of {name}', { name: task.volunteer.name })} className="size-20 shrink-0 rounded-lg object-cover" />
        : <span className="bg-line grid size-20 shrink-0 place-items-center rounded-lg text-xs">{t('No photo')}</span>}
      <div>
        <p className="font-semibold">{task.volunteer.name}</p>
        {task.volunteer.phone && <p className="text-sm">{task.volunteer.phone}</p>}
        <p className="text-ink-soft text-sm">{t('Check that this is the person in front of you before handing over food.')}</p>
      </div>
    </div>
  );
}

/** A code that ran out: tell the other side what to do (item 10). */
function CodeRanOut({ stop }) {
  const t = useT();
  return (
    <Notice tone="warn" className="mb-4" title={t('The code has run out')}>
      {stop === 'PICKUP' ? t('Pickup codes last 5 minutes.') : t('Delivery codes last 10 minutes.')} {t('Ask the rider to press "I have arrived" again for a new code.')}
    </Notice>
  );
}

/** The collector (rider, or NGO staff collecting themselves): arrive, show / enter codes, count. */
function CollectorActions({ task, reload, selfCollect }) {
  const t = useT();
  const { allocation } = task;
  const place = pickupPlace(task); // restaurant or marquee
  const pickup = handover(task, 'PICKUP');
  const pickedUp = allocation.quantity - allocation.lostQuantity;
  if (task.status === 'CLAIMED') {
    const code = task.codes?.pickupCode;
    return (
      <Panel>
        <StepHead icon={Store} title={t('At the {place}', { place })}>
          {task.claimDeadline && <p><Deadline at={task.claimDeadline} prefix={`${t('Pick up')} `} /></p>}
        </StepHead>
        {!code && (
          <>
            <ArrivedButton taskId={task.id} stop="PICKUP" onDone={reload} place={place} />
            <p className="text-ink-soft mt-2 text-sm">{selfCollect ? t('Press this when you are at the counter. A pickup code appears here for you; it lasts 5 minutes.') : t('Press this when you are at the counter. A pickup code appears here for you to show the {place}; it lasts 5 minutes.', { place })}</p>
          </>
        )}
        {!code && task.codeStatus?.pickup === 'EXPIRED' && <p className="text-danger mb-2 text-sm font-semibold">{t('Your code ran out. Press the button for a new one.')}</p>}
        {code && (
          <div className="grid gap-3">
            <CodeTicket kind="pickup" code={code} hint={t('Show this to the {place}: they enter it to hand over the food. Valid until {time}.', { place, time: time(task.codes.pickupCodeExpiresAt) })} />
            <div><ArrivedButton taskId={task.id} stop="PICKUP" onDone={reload} again place={place} /></div>
          </div>
        )}
        {/* Backup way: the restaurant / marquee read out a backup code because this screen could not show one */}
        {task.codeStatus?.pickupBackup === 'ACTIVE' && (
          <div className="border-line mt-5 border-t pt-4">
            <Notice tone="info" className="mb-3" title={t('The {place} made a backup code', { place })}>{t('Ask them to read it out, then enter it here.')}</Notice>
            <CodeEntry key="backup" taskId={task.id} action="pickup" max={allocation.quantity} onDone={reload} giver={t('the {place}', { place })} quantityLabel={t('Servings you took')} />
          </div>
        )}
        {task.codeStatus?.pickupBackup === 'EXPIRED' && <p className="text-danger mt-4 text-sm font-semibold">{t('The backup code ran out. Ask the {place} to make a new one.', { place })}</p>}
        {/* Tasks from before 13 December: the restaurant holds the code and reads it out */}
        {task.codeStatus?.legacyPickup && (
          <div className="border-line mt-5 border-t pt-4">
            <p className="mb-3 text-sm font-semibold">{t('Enter the code the {place} reads out', { place })}</p>
            <CodeEntry key="pickup" taskId={task.id} action="pickup" max={allocation.quantity} onDone={reload} giver={t('the {place}', { place })} quantityLabel={t('Servings you took')} />
          </div>
        )}
      </Panel>
    );
  }
  if (task.status === 'PICKED_UP') {
    return (
      <Panel>
        {pickup && pickup.receiverQuantity === null && (
          <div className="border-line mb-6 border-b pb-6">
            <StepHead icon={ClipboardCheck} tone="clay" title={t('How many servings did you take?')} className="!mb-3" />
            <p className="text-ink-soft mb-3 text-sm">{t('The {place} recorded {servings}. Enter your own count.', { place, servings: servings(pickup.giverQuantity), n: pickup.giverQuantity })}</p>
            <CodeEntry key={`pcount-${pickup.giverQuantity}`} taskId={task.id} action="pickupCount" max={allocation.quantity} expected={pickup.giverQuantity ?? allocation.quantity} offered={allocation.quantity} onDone={reload} quantityLabel={t('Servings you took')} />
          </div>
        )}
        <StepHead icon={HandHeart} tone="clay" title={t('At the NGO')} />
        {!task.arrivedAtDropoffAt && (
          <>
            <ArrivedButton taskId={task.id} stop="DROPOFF" onDone={reload} />
            <p className="text-ink-soft mt-2 text-sm">{t('Press this when you reach {ngo}. They get a delivery code to read to you (valid 10 minutes).', { ngo: allocation.request.ngo.name })}</p>
          </>
        )}
        {task.arrivedAtDropoffAt && (
          <>
            {selfCollect && task.codes?.deliveryCode && <div className="mb-4"><CodeTicket kind="delivery" code={task.codes.deliveryCode} hint={t('Your own delivery code: enter it below once the food is at your site.')} /></div>}
            <CodeEntry key={`deliver-${pickedUp}`} taskId={task.id} action="deliver" max={pickedUp} expected={pickedUp} onDone={reload} giver={selfCollect ? t('your team (shown above)') : t('the NGO')} quantityLabel={t('Servings handed over')} />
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
  const t = useT();
  const { allocation } = task;
  const pickup = handover(task, 'PICKUP');
  if (task.codes?.pickupCode) return null; // an older task: the restaurant reads out its code (shown above)
  if (['CLAIMED', 'LOCKED'].includes(task.status) && !pickup) {
    // A locked task (too many wrong codes) waits for an administrator: no code form
    if (task.status === 'LOCKED') return null;
    if (task.handoverStep !== 'AT_RESTAURANT') {
      return (
        <Panel>
          <Notice tone="sand">{t('When the collector arrives, they press "I have arrived" and show you a pickup code. Enter it here before you hand over the food.')}</Notice>
          <BackupCode task={task} reload={reload} />
        </Panel>
      );
    }
    return (
      <Panel>
        <StepHead icon={PackageCheck} title={t('The collector has arrived')} />
        <CollectorCheck task={task} />
        {task.codeStatus?.pickup === 'EXPIRED' && <CodeRanOut stop="PICKUP" />}
        {task.codeStatus?.pickup === 'ACTIVE' && task.codeStatus.pickupExpiresAt && <p className="mb-2 text-sm">{t('Their code works until')} <strong>{time(task.codeStatus.pickupExpiresAt)}</strong>.</p>}
        <p className="text-ink-soft mb-4 text-sm">{t('Ask to see the pickup code on their screen and enter it, with how many servings you hand over.')}</p>
        <CodeEntry key="dpickup" taskId={task.id} action="pickup" max={allocation.quantity} onDone={reload} giver={t('the collector (on their screen)')} quantityLabel={t('Servings you hand over')} submitLabel={t('Confirm handover')} />
        <BackupCode task={task} reload={reload} />
      </Panel>
    );
  }
  if (pickup && pickup.giverQuantity === null && ['PICKED_UP', 'DELIVERED'].includes(task.status)) {
    return (
      <Panel>
        <StepHead icon={ClipboardCheck} tone="clay" title={t('How many servings did you hand over?')} className="!mb-3" />
        <p className="text-ink-soft mb-3 text-sm">{t('The collector recorded {servings}.', { servings: servings(pickup.receiverQuantity), n: pickup.receiverQuantity })}</p>
        <CodeEntry key={`dcount-${pickup.receiverQuantity}`} taskId={task.id} action="pickupCount" max={allocation.quantity} expected={pickup.receiverQuantity ?? allocation.quantity} offered={allocation.quantity} onDone={reload} quantityLabel={t('Servings handed over')} />
      </Panel>
    );
  }
  return null;
}

/**
 * Backup way (2026-12-21): the collector is here but cannot show a code (phone not working).
 * The restaurant / marquee makes a backup code, reads it out, and the collector enters it.
 */
function BackupCode({ task, reload }) {
  const t = useT();
  const [run, pending] = useAction();
  const [asking, setAsking] = useState(false);
  const code = task.codes?.backupPickupCode;
  const make = () => run(() => taskApi.backupCode(task.id), { success: t('Backup code ready. Read it out to the collector.'), onDone: async () => { setAsking(false); await reload(); } });
  if (code) {
    return (
      <div className="border-line mt-5 grid gap-3 border-t pt-4">
        <CodeTicket kind="pickup" code={code} hint={t('Backup code: read it out to the collector, who enters it on their screen. Valid until {time}.', { time: time(task.codes.backupPickupCodeExpiresAt) })} />
        <div><Button size="sm" variant="quiet" loading={!!pending} onClick={make}>{t('Make a new backup code')}</Button></div>
      </div>
    );
  }
  return (
    <div className="border-line mt-5 border-t pt-4">
      {task.codeStatus?.pickupBackup === 'EXPIRED' && <p className="text-danger mb-2 text-sm font-semibold">{t('The backup code ran out. Make a new one if you still need it.')}</p>}
      <Button variant="quiet" onClick={() => setAsking(true)}>{t("Collector is here but can't show a code")}</Button>
      <p className="text-ink-soft mt-2 text-sm">{t('Only if their phone is not working: you get a code to read out to them, and they enter it.')}</p>
      <ConfirmDialog open={asking} onClose={() => setAsking(false)} title={t('Make a backup code?')} confirmLabel={t('Make the code')} pending={!!pending} onConfirm={async () => { await make(); return true; }}>
        {t('First check that the person at your counter is the collector shown on this task. The code lasts 5 minutes.')}
      </ConfirmDialog>
    </div>
  );
}

/** The NGO: read out the delivery code, then confirm how many servings arrived. */
function NgoActions({ task, reload, selfCollect }) {
  const t = useT();
  const delivery = handover(task, 'DELIVERY');
  if (selfCollect) return null;
  if (task.status === 'PICKED_UP' && task.codeStatus?.delivery === 'EXPIRED') return <CodeRanOut stop="DROPOFF" />;
  if (task.status === 'PICKED_UP' && !task.codes?.deliveryCode) {
    return <Notice tone="sand">{t('The food is on the way. When the rider arrives they press "I have arrived" and your delivery code appears here.')}</Notice>;
  }
  if (task.status === 'PICKED_UP' && task.codes?.deliveryCode) return <Panel><CollectorCheck task={task} /></Panel>;
  if (task.status === 'DELIVERED' && delivery && delivery.receiverQuantity === null) {
    return (
      <Panel>
        <StepHead icon={ClipboardCheck} tone="clay" title={t('How many servings arrived?')} className="!mb-3" />
        <p className="text-ink-soft mb-3 text-sm">{t("The rider handed over {servings}. Less than that is reported to the admin and recorded on the rider's record.", { servings: servings(delivery.giverQuantity), n: delivery.giverQuantity })}</p>
        <CodeEntry key={`ncount-${delivery.giverQuantity}`} taskId={task.id} action="deliveryCount" max={delivery.giverQuantity} expected={delivery.giverQuantity} onDone={reload} quantityLabel={t('Servings received')} />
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
  const t = useT();
  const { user } = useAuth();
  const live = ['CLAIMED', 'PICKED_UP'].includes(task.status);
  const involved = task.yourRole !== null;
  const routeQuery = useApi(() => taskApi.route(task.id), [task.id, task.status], { poll: live ? LIVE_REFRESH_MS : 0, enabled: involved });
  // The rider's own phone keeps sending its position while this page is open
  useLiveLocation(task.yourRole === 'COLLECTOR' && live && !!user.volunteerProfile?.onDuty);

  const r = routeQuery.data;
  const rider = r?.approach?.rider ?? task.riderLocation;
  const markers = taskMarkers(task, t).filter((m) => m.kind !== 'rider');
  if (rider) markers.push({ lat: rider.latitude, lng: rider.longitude, label: task.yourRole === 'COLLECTOR' ? t('You, {time}', { time: time(rider.at) }) : t('Rider, {time}', { time: time(rider.at) }), mark: 'R', kind: 'rider' });
  const paths = [];
  if (r?.stops?.line) paths.push({ line: r.stops.line, colour: ROAD_COLOUR });
  if (r?.approach?.line) paths.push({ line: r.approach.line, colour: APPROACH_COLOUR, dashed: true });

  const stopName = r?.approach?.to === 'DROPOFF' ? task.allocation.request.ngo.name : task.allocation.listing.organisation?.name ?? t('the pickup');
  const road = r?.stops;
  return (
    <>
      {r?.approach && (
        <Notice tone="info" className="mb-3" title={task.yourRole === 'COLLECTOR' ? t('You are about {minutes} min from {stop}', { minutes: r.approach.minutes, stop: stopName }) : t('The rider is about {minutes} min from {stop}', { minutes: r.approach.minutes, stop: stopName })}>
          <p className="text-sm">{km(r.approach.km)} {r.approach.source === 'ROAD' ? t('by road') : t('in a straight line')} · {t('position at {time}', { time: time(r.approach.rider.at) })} · {t('updates every 15 seconds')}</p>
        </Notice>
      )}
      <div className="border-line overflow-hidden rounded-lg border"><LeafletMap markers={markers} paths={paths.length ? paths : null} route height={400} label={t('Pickup and drop-off locations')} /></div>
      {road ? (
        <p className="text-ink-soft mt-2 text-sm">{road.source === 'ROAD' ? t("{Place} to NGO: about {km} by road, about {minutes} minutes' drive (blue line).", { Place: capitalise(pickupPlace(task)), km: km(road.km), minutes: road.minutes }) : t('{Place} to NGO: about {km} in a straight line.', { Place: capitalise(pickupPlace(task)), km: km(road.km) })}{r?.approach ? ` ${t("Purple dashes: the rider's way to the next stop.")}` : ''}</p>
      ) : task.distanceKm !== null && (
        <p className="text-ink-soft mt-2 text-sm">{task.distanceSource === 'ROAD' ? (task.travelMinutes ? t("About {km} by road, about {minutes} minutes' drive.", { km: km(task.distanceKm), minutes: task.travelMinutes }) : t('About {km} by road.', { km: km(task.distanceKm) })) : t('About {km} apart in a straight line.', { km: km(task.distanceKm) })}</p>
      )}
      {live && !rider && involved && task.yourRole !== 'COLLECTOR' && <p className="text-ink-soft text-sm">{t("The rider's live position shows here once their phone shares it.")}</p>}
      {live && task.yourRole === 'COLLECTOR' && !rider && <p className="text-ink-soft text-sm">{t('Allow location access in your browser and stay on duty, so the {place} and NGO can see you coming.', { place: pickupPlace(task) })}</p>}
    </>
  );
}

function Detail({ task, reload }) {
  const t = useT();
  const { user } = useAuth();
  const base = basePath(user);
  const [run, pending] = useAction();
  const [dialog, setDialog] = useState(null);
  const [claimError, setClaimError] = useState('');
  const [cancelReason, setCancelReason] = useState({});
  const [cancelError, setCancelError] = useState(null);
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
      success: t('Task claimed. The exact addresses are now shown.'),
      onDone: reload,
      onError: (e) => { setClaimError(claimProblem(e, t)); reload(); return true; },
    });
  };

  return (
    <>
      <PageHeader
        back={[user.role === 'VOLUNTEER' ? (canClaim ? '/rider/available' : '/rider/tasks') : user.role === 'ADMIN' ? '/admin/monitoring?tab=tasks' : user.role === 'NGO' ? '/ngo/deliveries' : `${base}/handovers`, t('Back')]}
        title={t('{servings} for {ngo}', { servings: servings(allocation.quantity), n: allocation.quantity, ngo: request.ngo.name })}
        description={listing.description}
        icon={PackageCheck}
      />
      <div className="-mt-3 mb-5 flex flex-wrap gap-2">
        <Status value={task.status} label={task.status === 'OPEN' ? (selfCollect ? 'Open' : 'Waiting for a rider') : undefined} />
        {!['DELIVERED', 'CANCELLED'].includes(task.status) && <Urgency hoursLeft={task.hoursLeft} nearExpiry={task.nearExpiry} />}
        {task.handoverStep && !['DONE', 'CANCELLED', 'WAITING_FOR_RIDER'].includes(task.handoverStep) && <Status value="ACCEPTED" label={handoverStepLabel(task.handoverStep, task)} />}
      </div>

      {/* Delivery progress for everyone involved; the offer trail stays below it */}
      <Panel className="mb-5">
        {['OPEN', 'CLAIMED', 'PICKED_UP', 'DELIVERED', 'CANCELLED'].includes(task.status) && <TaskProgress task={task} className="mb-5" />}
        <JourneyTrail status={allocation.status} task={task} />
      </Panel>

      {task.status === 'LOCKED' && (
        <div className="mb-5">
          <LockedNotice admin={user.role === 'ADMIN'} />
          {user.role === 'ADMIN' && <Button className="mt-3" loading={!!pending} onClick={() => run(() => adminApi.unlockTask(task.id), { success: t('Task unlocked.'), onDone: reload })}>{t('Unlock task')}</Button>}
        </div>
      )}
      {allocation.status === 'FAILED' && <Notice tone="bad" className="mb-5" title={t('This delivery failed')}>{allocation.decisionReason}</Notice>}

      {/* Phones: one column (handover steps, then places and map, then the facts).
          Wide screens: steps and facts on the left, places and the map on the right. */}
      <div className="@container">
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 @4xl:grid-cols-2 @4xl:grid-rows-[auto_1fr]">
          <div className="grid min-w-0 gap-5 empty:hidden @4xl:col-start-1 @4xl:row-start-1">
            {(task.codes?.pickupCode || task.codes?.deliveryCode) && (
              <div className="grid gap-3 sm:grid-cols-2 [&>*:only-child]:col-span-full">
                {task.codes.pickupCode && task.yourRole === 'DONOR' && <CodeTicket kind="pickup" code={task.codes.pickupCode} hint={t('Say it to the collector only when they are with you and take the food.')} />}
                {task.codes.deliveryCode && !selfCollect && <CodeTicket kind="delivery" code={task.codes.deliveryCode} hint={t('Read it to the rider now that the food has arrived. Valid until {time}.', { time: time(task.codes.deliveryCodeExpiresAt) })} />}
              </div>
            )}

            {canClaim && (
              <Panel>
                {claimError && <Notice tone="warn" className="mb-3" role="alert">{claimError}</Notice>}
                <Button size="lg" className="w-full" loading={!!pending} onClick={claim}>{t('Claim this task')}</Button>
                <p className="text-ink-soft mt-2 text-sm">{t('Claim only if you can collect in time. A claim that runs out counts as a no-show.')}</p>
              </Panel>
            )}

            {collector && ['CLAIMED', 'PICKED_UP'].includes(task.status) && <CollectorActions task={task} reload={reload} selfCollect={selfCollect} />}
            {task.yourRole === 'DONOR' && <DonorActions task={task} reload={reload} />}
            {task.yourRole === 'NGO' && <NgoActions task={task} reload={reload} selfCollect={selfCollect} />}
          </div>
          <div className="min-w-0 @4xl:col-start-2 @4xl:row-span-2 @4xl:row-start-1">
            <Board title={t('Pickup and drop-off')} icon={MapPin}>
              <div className="@container">
                <div className="grid gap-3 @2xl:grid-cols-2">
                  <Place heading={t('Pickup')} name={listing.organisation?.name ?? t('Donor')} place={listing} contact={task.contacts?.donor} />
                  <Place heading={t('Drop-off')} name={request.ngo.name} place={request.ngo} contact={task.contacts?.ngo} drop />
                </div>
              </div>
              <div className="mt-5">
                <TaskMap task={task} />
              </div>
            </Board>
          </div>
          <div className="grid min-w-0 gap-5 @4xl:col-start-1 @4xl:row-start-2">
            <Board title={t('Food and timing')} icon={Soup}>
              <Facts className="!gap-y-3" items={[
                [t('Category'), listing.category?.name],
                [t('Servings'), allocation.quantity],
                [t('Safe until'), dateTime(listing.safeUntil)],
                [t('Pick up by'), allocation.pickupDeadline && dateTime(allocation.pickupDeadline)],
                [t('NGO needs it by'), dateTime(request.requiredBy)],
                [t('Collected by'), selfCollect ? t('The NGO itself') : task.volunteer ? task.volunteer.name : t('No rider yet')],
                [t('Rider phone'), task.volunteer?.phone && <a className="link" href={`tel:${task.volunteer.phone}`}>{task.volunteer.phone}</a>],
                [t('Handling notes'), listing.handlingNotes],
                [t('Dietary information'), listing.dietaryInfo],
                ...task.handovers.map((h) => [
                  h.type === 'PICKUP' ? t('Picked up') : t('Delivered'),
                  `${t('{servings} at {time}', { servings: servings(h.quantity), n: h.quantity, time: dateTime(h.recordedAt) })}${h.giverQuantity !== null && h.receiverQuantity !== null && h.giverQuantity !== h.receiverQuantity ? ` ${t('(counts: {given} given, {received} received)', { given: h.giverQuantity, received: h.receiverQuantity })}` : ''}${h.giverReason || h.receiverReason ? `. ${t('Reason: {reason}', { reason: [h.giverReason, h.receiverReason].filter(Boolean).join('; ') })}` : ''}`,
                ]),
                [t('Rider fare'), task.fare?.rs ? `${t('Rs {rs}', { rs: task.fare.rs })}${task.tripKey ? ` ${t("(this stop's share of a {km} trip)", { km: km(task.fare.km) })}` : ` ${t('for {km}', { km: km(task.fare.km) })}`}${task.fare.paid ? ` ${t('(paid)')}` : ''}` : task.fare?.estimateRs && !selfCollect ? t('About Rs {rs}', { rs: task.fare.estimateRs }) : null],
              ]} />
            </Board>
            {(involved || (task.yourRole === 'COLLECTOR' && task.status === 'CLAIMED') || canReject) && (
              <Board title={t('Actions')} icon={ListChecks} tone="blue">
                <div className="grid gap-2 [&>*]:w-full">
                  {involved && <Link className="btn btn-quiet min-h-12" to={user.role === 'VOLUNTEER' ? '/rider/tasks' : `${base}/offers/${allocation.id}`}>{user.role === 'VOLUNTEER' ? t('All my tasks') : t('Offer and full timeline')}</Link>}
                  {involved && <ReportButton allocationId={allocation.id} />}
                  {task.yourRole === 'COLLECTOR' && task.status === 'CLAIMED' && <Button variant="danger" className="min-h-12" onClick={() => { setCancelReason({}); setCancelError(null); setDialog('release'); }}>{t('Give this task back')}</Button>}
                  {canReject && <Button variant="danger" className="min-h-12" onClick={() => setDialog('quality')}>{t('Reject food for quality')}</Button>}
                </div>
              </Board>
            )}
            {task.status === 'DELIVERED' && !selfCollect && involved && <RatingPanel taskId={task.id} />}
          </div>
        </div>
      </div>

      <ConfirmDialog open={dialog === 'release'} onClose={() => setDialog(null)} title={t('Give this task back?')} confirmLabel={t('Give it back')} danger pending={!!pending}
        onConfirm={() => {
          const why = reasonProblem(cancelReason);
          setCancelError(why);
          if (why) return false;
          return run(() => taskApi.unclaim(task.id, reasonBody(cancelReason)), {
            success: (r) => (r.cancellation?.late ? t('Task given back. This counts as a late cancellation.') : t('Task given back, no penalty. It is open to other riders again.')),
            onDone: reload,
          });
        }}>
        <p className="mb-3">{t('Within 5 minutes of claiming, before you arrive, it is free. Later it counts: 2 late cancellations in 30 days give a warning, 3 mean the NGO blocks you until it lifts the block.')}</p>
        <ReasonPicker list="riderCancellation" value={cancelReason} onChange={(r) => { setCancelReason(r); setCancelError(null); }} label={t('Why are you giving it back?')} error={cancelError} />
      </ConfirmDialog>
      <ConfirmDialog open={dialog === 'quality'} onClose={() => setDialog(null)} title={t('Reject this food?')} confirmLabel={t('Reject food')} danger pending={!!pending}
        reason={{ label: t('What is wrong with the food?'), required: true }}
        onConfirm={(reason) => run(() => taskApi.rejectQuality(task.id, reason), { success: t('Food rejected. All of it is recorded as lost.'), onDone: reload })}>
        {t('Do this only when the food arrives and is not fit to serve. The delivery is marked as failed and cannot be undone here.')}
      </ConfirmDialog>
    </>
  );
}

export default function TaskDetail() {
  const t = useT();
  const { id } = useParams();
  useTitle(t('Task #{id}', { id }));
  const query = useApi(() => taskApi.get(id), [id], { poll: LIVE_REFRESH_MS });
  return <Async query={query} loadingLabel={t('Loading task')}>{(task) => <Detail task={task} reload={query.reload} />}</Async>;
}
