// Food waiting to leave the donor. Since 2026-12-13 the collector presses "I have arrived"
// and shows a pickup code on their screen; the restaurant enters it in the task to hand over
// the food. (Older tasks still show the restaurant's own code here.)
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { KeyRound } from 'lucide-react';
import { taskApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { dateTime } from '../../lib/format.js';
import { Async, DataTable, EmptyState, PageHeader, Panel, Status, Tabs, Tag, Urgency } from '../../components/ui/index.jsx';
import { HandoverRow } from '../../components/domain/Handover.jsx';
import JourneyTrail from '../../components/domain/JourneyTrail.jsx';

/** Rows for food waiting to leave; place inside a Board or a Panel. */
export function PickupBoard({ tasks, base }) {
  return (
    <ul className="divide-line divide-y">
      {tasks.map((t) => (
        <HandoverRow
          key={t.id}
          quantity={t.allocation.quantity}
          title={t.allocation.request.ngo.name}
          subtitle={t.allocation.listing.description}
          meta={`${t.collectorType === 'NGO' ? 'The NGO collects it itself' : t.volunteer ? `Rider: ${t.volunteer.name}${t.volunteer.phone ? `, ${t.volunteer.phone}` : ''}` : 'Waiting for a Food Rider'}${t.allocation.pickupDeadline ? ` · pick up by ${dateTime(t.allocation.pickupDeadline)}` : ''}`}
          code={t.codes.pickupCode}
          kind="pickup"
          to={`${base}/tasks/${t.id}`}
          linkLabel={t.handoverStep === 'AT_RESTAURANT' ? 'Enter the code' : 'Open task'}
        >
          <Urgency hoursLeft={t.hoursLeft} nearExpiry={t.nearExpiry} />
          {t.handoverStep === 'AT_RESTAURANT' && <Tag tone="warn">Collector is here: enter their code</Tag>}
          {t.status === 'LOCKED' && <Status value="LOCKED" />}
        </HandoverRow>
      ))}
    </ul>
  );
}

export const awaitingPickup = (tasks) => tasks.filter((t) => ['OPEN', 'CLAIMED', 'LOCKED'].includes(t.status) && t.allocation.status === 'ACCEPTED');

export default function Handovers() {
  useTitle('Handovers');
  const { user } = useAuth();
  const base = basePath(user);
  const query = useApi(() => taskApi.mine(), [], { poll: 25_000 });
  const [tab, setTab] = useState('waiting');
  return (
    <>
      <PageHeader title="Handovers" description="When a collector arrives they show you a pickup code on their screen. Open the task, enter the code and how many servings you hand over." />
      <Async query={query} loadingLabel="Loading handovers">
        {(tasks) => {
          const waiting = awaitingPickup(tasks);
          const moving = tasks.filter((t) => t.status === 'PICKED_UP');
          const past = tasks.filter((t) => ['DELIVERED', 'CANCELLED'].includes(t.status));
          return (
            <>
              <div className="mb-4"><Tabs value={tab} onChange={setTab} options={[['waiting', 'Waiting for pickup', waiting.length], ['moving', 'On the way', moving.length], ['past', 'Finished', past.length]]} /></div>
              {tab === 'waiting' && (waiting.length ? <Panel pad={false} className="overflow-hidden"><PickupBoard tasks={waiting} base={base} /></Panel> : <EmptyState icon={KeyRound} title="Nothing waiting for pickup">When an NGO accepts your food, it appears here until the collector picks it up.</EmptyState>)}
              {tab !== 'waiting' && (
                <DataTable key={tab} rows={tab === 'moving' ? moving : past} empty={<EmptyState compact title="Nothing here" />} columns={[
                  { header: 'Food', cell: (t) => <Link className="link" to={`${base}/tasks/${t.id}`}>{t.allocation.listing.description}</Link> },
                  { header: 'NGO', cell: (t) => t.allocation.request.ngo.name },
                  { header: 'Servings', align: 'right', cell: (t) => t.allocation.quantity },
                  { header: 'Status', cell: (t) => <Status value={t.status} /> },
                  { header: 'Progress', cell: (t) => <JourneyTrail compact status={t.allocation.status} task={t} /> },
                ]} />
              )}
            </>
          );
        }}
      </Async>
    </>
  );
}
