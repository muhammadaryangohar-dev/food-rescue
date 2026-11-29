// Reports the signed-in user has filed. (Admins resolve them on their own page.)
import { Link } from 'react-router-dom';
import { Flag } from 'lucide-react';
import { reportApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { REPORT_TYPE_LABEL } from '../../lib/constants.js';
import { dateTime } from '../../lib/format.js';
import { Async, DataTable, EmptyState, PageHeader, Status } from '../../components/ui/index.jsx';

export default function Reports() {
  useTitle('Reports');
  const { user } = useAuth();
  const query = useApi(() => reportApi.list(), []);
  return (
    <>
      <PageHeader title="Your reports" description="Problems you reported. To report a new one, open the offer or task it belongs to." />
      <Async query={query}>
        {(reports) => (
          <DataTable rows={reports} empty={<EmptyState icon={Flag} title="No reports">If something goes wrong with a handover, use "Report a problem" on that offer or task.</EmptyState>} columns={[
            { header: 'Problem', cell: (r) => (<><p className="font-semibold">{REPORT_TYPE_LABEL[r.type]}</p><p className="text-sm">{r.description}</p></>) },
            { header: 'Offer', cell: (r) => (user.role === 'VOLUNTEER' ? `#${r.allocationId}` : <Link className="link" to={`${basePath(user)}/offers/${r.allocationId}`}>#{r.allocationId}</Link>) },
            { header: 'Status', cell: (r) => <Status value={r.status} label={r.status === 'OPEN' ? 'Under review' : undefined} /> },
            { header: 'Admin note', cell: (r) => r.resolutionNote ?? '-' },
            { header: 'Sent', cell: (r) => dateTime(r.createdAt) },
          ]} />
        )}
      </Async>
    </>
  );
}
