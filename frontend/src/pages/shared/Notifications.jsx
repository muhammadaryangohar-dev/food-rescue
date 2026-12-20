import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, BellOff, TriangleAlert } from 'lucide-react';
import { notificationApi } from '../../api/index.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { useAction } from '../../context/ToastContext.jsx';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { resolveNotificationLink } from '../../lib/routes.js';
import { dateTime, relative } from '../../lib/format.js';
import { Async, Button, EmptyState, PageHeader, Pagination, Tabs, cx, usePages } from '../../components/ui/index.jsx';

const URGENT = ['NEAR_EXPIRY', 'URGENT_PICKUP', 'TASK_LOCKED', 'RIDER_WARNING', 'RIDER_SUSPENDED'];

function List({ rows, open }) {
  const t = useT();
  const { slice, ...paging } = usePages(rows, 15);
  return (
    <div className="panel overflow-hidden">
      <ul className="divide-y divide-line">
        {slice.map((n) => (
          <li key={n.id}>
            <button type="button" onClick={() => open(n)} className={cx('flex w-full cursor-pointer items-start gap-3 px-4 py-4 text-left hover:bg-sand/50 sm:px-5', !n.isRead && 'bg-green-soft/50')}>
              <span aria-hidden className={cx('mt-2 size-2.5 shrink-0 rounded-full', n.isRead ? 'bg-transparent' : 'bg-clay-ink')} />
              <span className="min-w-0 flex-1">
                {URGENT.includes(n.type) && <span className="mb-1 flex items-center gap-1.5 text-sm font-bold text-danger"><TriangleAlert size={14} aria-hidden />{t('Needs attention')}</span>}
                <span className={cx('block', !n.isRead && 'font-semibold')}>{n.message}</span>
                <span className="mt-1 block text-sm text-ink-soft" title={dateTime(n.createdAt)}>{relative(n.createdAt)}{!n.isRead && <span className="sr-only">, {t('unread')}</span>}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <Pagination {...paging} onChange={paging.setPage} />
    </div>
  );
}

export default function Notifications() {
  const t = useT();
  useTitle(t('Notifications'));
  const { user } = useAuth();
  const navigate = useNavigate();
  const query = useApi(() => notificationApi.list(), [], { poll: 25_000 });
  const [tab, setTab] = useState('all');
  const [run, pending] = useAction();

  const open = async (n) => {
    if (!n.isRead) await notificationApi.markRead(n.id).catch(() => {});
    const target = resolveNotificationLink(n.link, user);
    if (target) navigate(target);
    else query.reload();
  };

  return (
    <>
      <PageHeader icon={Bell} title={t('Notifications')} description={t('Your 50 most recent notices.')} actions={
        <Button variant="quiet" loading={!!pending} disabled={!query.data?.some((n) => !n.isRead)} onClick={() => run(() => notificationApi.markAll(), { success: t('All marked as read.'), onDone: query.reload })}>{t('Mark all as read')}</Button>
      } />
      <Async query={query}>
        {(all) => {
          const unread = all.filter((n) => !n.isRead);
          const rows = tab === 'unread' ? unread : all;
          return (
            <>
              <div className="mb-4"><Tabs value={tab} onChange={setTab} options={[['all', t('All'), all.length], ['unread', t('Unread'), unread.length]]} /></div>
              {rows.length ? <List key={tab} rows={rows} open={open} /> : <EmptyState icon={BellOff} title={t("You're all caught up")}>{t('New notices about your food, requests and tasks appear here.')}</EmptyState>}
            </>
          );
        }}
      </Async>
    </>
  );
}
