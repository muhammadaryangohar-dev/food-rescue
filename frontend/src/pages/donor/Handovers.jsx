// Food waiting to leave the donor. Since 2026-12-13 the collector presses "I have arrived"
// and shows a pickup code on their screen; the restaurant enters it in the task to hand over
// the food. (Older tasks still show the restaurant's own code here.)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheckBig, KeyRound, PackageCheck, ScanLine, Truck } from 'lucide-react';
import { taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { dateTime } from '../../lib/format.js';
import { Async, DataTable, EmptyState, PageHeader, Status, Tabs, Tag, Urgency } from '../../components/ui/index.jsx';
import { Board } from '../../components/ui/dashboard.jsx';
import { HandoverRow } from '../../components/domain/Handover.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';

/** Rows for food waiting to leave; place inside a Board or a Panel. */
export function PickupBoard({ tasks, base }) {
  const tr = useT();
  return (
    <ul className="divide-line divide-y">
      {tasks.map((t) => (
        <HandoverRow
          key={t.id}
          quantity={t.allocation.quantity}
          title={t.allocation.request.ngo.name}
          subtitle={t.allocation.listing.description}
          meta={`${t.collectorType === 'NGO' ? tr('The NGO collects it itself') : t.volunteer ? tr('Rider: {name}', { name: `${t.volunteer.name}${t.volunteer.phone ? `, ${t.volunteer.phone}` : ''}` }) : tr('Waiting for a Food Rider')}${t.allocation.pickupDeadline ? ` · ${tr('pick up by {time}', { time: dateTime(t.allocation.pickupDeadline) })}` : ''}`}
          code={t.codes.pickupCode}
          kind="pickup"
          to={`${base}/tasks/${t.id}`}
          linkLabel={t.handoverStep === 'AT_RESTAURANT' ? tr('Enter the code') : tr('Open task')}
        >
          <Urgency hoursLeft={t.hoursLeft} nearExpiry={t.nearExpiry} />
          {t.handoverStep === 'AT_RESTAURANT' && <Tag tone="warn">{tr('Collector is here: enter their code')}</Tag>}
          {t.status === 'LOCKED' && <Status value="LOCKED" />}
        </HandoverRow>
      ))}
    </ul>
  );
}

/** The three steps of a handover, shown above the list so new staff know what to do. */
function HowItWorks() {
  const tr = useT();
  const steps = [
    { icon: Truck, tone: 'blue', title: tr('The collector arrives'), text: tr('They press "I have arrived" in the app.') },
    { icon: ScanLine, tone: 'clay', title: tr('They show you a code'), text: tr('The pickup code is on their screen for a few minutes.') },
    { icon: PackageCheck, tone: 'green', title: tr('You enter it'), text: tr('Open the task, type the code and the servings you hand over.') },
  ];
  return (
    <ol className="stagger mb-6 grid gap-3 sm:grid-cols-3">
      {steps.map((s, i) => (
        <li key={s.title} className="panel flex items-start gap-3 p-4">
          <span className="icon-chip sm" data-tone={s.tone}><s.icon size={16} strokeWidth={2} aria-hidden /></span>
          <div className="min-w-0">
            <p className="text-[0.9rem] font-semibold"><span className="text-ink-soft mr-1 tabular-nums">{i + 1}.</span>{s.title}</p>
            <p className="text-ink-soft mt-0.5 text-[0.82rem]">{s.text}</p>
          </div>
        </li>
      ))}
      <li className="text-ink-soft px-1 text-sm sm:col-span-3">{tr('Their phone is not working? Open the task and press "Collector is here but can\'t show a code": you get a backup code to read out, and they enter it.')}</li>
    </ol>
  );
}

export const awaitingPickup = (tasks) => tasks.filter((t) => ['OPEN', 'CLAIMED', 'LOCKED'].includes(t.status) && t.allocation.status === 'ACCEPTED');

export default function Handovers() {
  const tr = useT();
  useTitle(tr('Handovers'));
  const { user } = useAuth();
  const base = basePath(user);
  const query = useApi(() => taskApi.mine(), [], { poll: 25_000 });
  const [tab, setTab] = useState('waiting');
  return (
    <>
      <PageHeader icon={KeyRound} title={tr('Handovers')} description={tr('When a collector arrives they show you a pickup code on their screen. Open the task, enter the code and how many servings you hand over.')} />
      <HowItWorks />
      <Async query={query} loadingLabel={tr('Loading handovers')}>
        {(tasks) => {
          const waiting = awaitingPickup(tasks);
          const moving = tasks.filter((t) => t.status === 'PICKED_UP');
          const past = tasks.filter((t) => ['DELIVERED', 'CANCELLED'].includes(t.status));
          return (
            <>
              <div className="toolbar"><Tabs value={tab} onChange={setTab} options={[['waiting', tr('Waiting for pickup'), waiting.length], ['moving', tr('On the way'), moving.length], ['past', tr('Finished'), past.length]]} /></div>
              {tab === 'waiting' && (waiting.length ? <Board title={tr('Waiting for pickup')} icon={KeyRound} tone="clay" pad={false}><PickupBoard tasks={waiting} base={base} /></Board> : <EmptyState icon={KeyRound} title={tr('Nothing waiting for pickup')}>{tr('When an NGO accepts your food, it appears here until the collector picks it up.')}</EmptyState>)}
              {tab !== 'waiting' && (
                <DataTable key={tab} rows={tab === 'moving' ? moving : past} empty={<EmptyState compact icon={tab === 'moving' ? Truck : CircleCheckBig} title={tr('Nothing here')}>{tab === 'moving' ? tr('Food that has been picked up shows here until it reaches the NGO.') : tr('Delivered and cancelled handovers are kept here.')}</EmptyState>} columns={[
                  { header: tr('Food'), cell: (t) => <Link className="link" to={`${base}/tasks/${t.id}`}>{t.allocation.listing.description}</Link> },
                  { header: tr('NGO'), cell: (t) => t.allocation.request.ngo.name },
                  { header: tr('Servings'), align: 'right', cell: (t) => t.allocation.quantity },
                  { header: tr('Status'), cell: (t) => <Status value={t.status} /> },
                  { header: tr('Progress'), cell: (t) => <JourneyTrail compact status={t.allocation.status} task={t} /> },
                ]} />
              )}
            </>
          );
        }}
      </Async>
    </>
  );
}
