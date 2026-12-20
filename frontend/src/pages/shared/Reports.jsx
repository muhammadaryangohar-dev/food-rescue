// Reports the signed-in user has filed. (Admins resolve them on their own page.)
import { Link } from 'react-router-dom';
import { Flag } from 'lucide-react';
import { reportApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import { REPORT_TYPE_LABEL } from '../../lib/constants.js';
import { dateTime } from '../../lib/format.js';
import { Async, DataTable, EmptyState, PageHeader, Status } from '../../components/ui/index.jsx';

export default function Reports() {
  const t = useT();
  useTitle(t('Reports'));
  const { user } = useAuth();
  const query = useApi(() => reportApi.list(), []);
  return (
    <>
      <PageHeader icon={Flag} title={t('Your reports')} description={t('Problems you reported. To report a new one, open the offer or task it belongs to.')} />
      <Async query={query}>
        {(reports) => (
          <DataTable rows={reports} empty={<EmptyState icon={Flag} title={t('No reports')} tips={[t('Every report is checked by an administrator'), t('Use it for no-shows, wrong quantities, food quality or safety')]}>{t('If something goes wrong with a handover, use "Report a problem" on that offer or task.')}</EmptyState>} columns={[
            { header: t('Problem'), cell: (r) => (<><p className="font-semibold">{t(REPORT_TYPE_LABEL[r.type])}</p><p className="text-sm">{r.description}</p></>) },
            { header: t('Offer'), cell: (r) => (user.role === 'VOLUNTEER' ? `#${r.allocationId}` : <Link className="link" to={`${basePath(user)}/offers/${r.allocationId}`}>#{r.allocationId}</Link>) },
            { header: t('Status'), cell: (r) => <Status value={r.status} label={r.status === 'OPEN' ? 'Under review' : undefined} /> },
            { header: t('Admin note'), cell: (r) => r.resolutionNote ?? '-' },
            { header: t('Sent'), cell: (r) => dateTime(r.createdAt) },
          ]} />
        )}
      </Async>
    </>
  );
}
