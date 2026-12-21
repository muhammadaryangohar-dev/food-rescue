// The signed-in shell: a pale sage sidebar with an emerald accent, and a white workspace. Food Riders get a
// mobile-first shell with a bottom tab bar instead of a drawer.
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Activity, BadgeCheck, Bell, Bike, CalendarDays, ChartNoAxesColumn, ClipboardList, Flag, FlaskConical, Gauge, History, House, KeyRound, LayoutDashboard, ListChecks, LogOut, Menu, PackageSearch, Settings, Shuffle, Soup, Tags, TrendingDown, Truck, UserRound, Users, X, Store, Wallet, Building2,
} from 'lucide-react';
import Brand from '../components/Brand.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useApi } from '../hooks/useApi.js';
import { notificationApi } from '../api/index.js';
import { basePath } from '../lib/routes.js';
import { DONOR_TYPE_LABEL } from '../lib/constants.js';
import { cx } from '../components/ui/index.jsx';
import { Avatar } from '../components/ui/dashboard.jsx';
import { PreferenceSwitches } from '../components/ui/Preferences.jsx';
import { useT } from '../context/PreferencesContext.jsx';

const NAV = {
  restaurant: [
    ['Today', [['', 'Overview', LayoutDashboard], ['handovers', 'Handovers', KeyRound]]],
    ['Rescue', [['listings', 'Surplus listings', Soup], ['offers', 'NGO offers', ListChecks]]],
    ['Prevention', [['planner', 'Daily planner', TrendingDown], ['food-summary', 'Food summary', ChartNoAxesColumn], ['impact', 'Impact', Activity]]],
    ['Team', [['reports', 'Reports', Flag]]],
  ],
  caterer: [
    ['Events', [['', 'Agenda', LayoutDashboard], ['events', 'All events', CalendarDays]]],
    ['Donations', [['listings', 'Donations', Soup], ['offers', 'NGO offers', ListChecks], ['handovers', 'Handovers', KeyRound], ['impact', 'Impact', Activity]]],
    ['Team', [['reports', 'Reports', Flag]]],
  ],
  ngo: [
    ['Today', [['', 'Overview', LayoutDashboard], ['offers', 'Offers', ListChecks], ['deliveries', 'Deliveries', Truck]]],
    ['Food', [['food', 'Available food', PackageSearch], ['requests', 'Our requests', ClipboardList], ['restaurants', 'Restaurants & marquees', Store]]],
    ['Organisation', [['riders', 'Food Riders', Bike], ['payouts', 'Rider pay', Wallet], ['impact', 'Impact and fairness', Activity], ['reports', 'Reports', Flag]]],
  ],
  admin: [
    ['Operations', [['', 'Overview', LayoutDashboard], ['approvals', 'Approvals', BadgeCheck], ['monitoring', 'Monitoring', Gauge], ['reports', 'Reports', Flag]]],
    ['Platform', [['users', 'Users', Users], ['categories', 'Categories and areas', Tags], ['matching', 'Matching', Shuffle]]],
    ['Insight', [['impact', 'Impact and fairness', Activity], ['reliability', 'Reliability', History]]],
    ['System', [['settings', 'Settings', Settings], ['demo', 'Demo tools', FlaskConical]]],
  ],
};

// Five tabs fit a phone's bottom bar; Profile sits in the top bar on phones
const RIDER_TABS = [
  ['', 'Home', House],
  ['available', 'Find tasks', PackageSearch],
  ['tasks', 'My tasks', ListChecks],
  ['organisations', 'My NGOs', Building2],
  ['record', 'My record', BadgeCheck],
  ['earnings', 'Earnings', Wallet],
  ['profile', 'Profile', UserRound],
];
// The phone bar has room for five: Earnings is reached from Home and My record there
const RIDER_BOTTOM = RIDER_TABS.filter(([path]) => path !== 'profile' && path !== 'earnings');

function Bell_({ base }) {
  const t = useT();
  const location = useLocation();
  const count = useApi(() => notificationApi.unreadCount(), [location.pathname], { poll: 30_000 });
  const n = count.data ?? 0;
  return (
    <Link to={`${base}/notifications`} className={cx('relative grid size-10 shrink-0 place-items-center rounded-md transition-colors hover:bg-[var(--color-sand)]')} aria-label={n ? `${t('Notifications')}, ${n}` : t('Notifications')}>
      <Bell size={18} strokeWidth={1.8} aria-hidden />
      {n > 0 && <span className="pop-in absolute top-1 right-1 grid min-w-5 place-items-center rounded-full bg-clay px-1 text-[0.7rem] leading-5 font-bold text-ink" aria-hidden>{n > 99 ? '99+' : n}</span>}
    </Link>
  );
}

function useRouteReset() {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);
  return pathname;
}

/** "Rescue / Surplus listings" for the top bar, worked out from the sidebar. */
function useCrumbs(area, base, pathname) {
  const rest = pathname.slice(base.length + 1);
  if (rest === 'profile') return ['Account', 'Profile'];
  if (rest === 'notifications') return ['Account', 'Notifications'];
  if (rest.startsWith('tasks/')) return ['Rescue', 'Task'];
  for (const [group, links] of NAV[area]) {
    const hit = links.find(([path]) => (path ? rest === path || rest.startsWith(`${path}/`) : rest === ''));
    if (hit) return [group, hit[1]];
  }
  const inner = { listings: 'Listing', requests: 'Request', offers: 'Offer' }[rest.split('/')[0]];
  return ['Dashboard', inner ?? 'Page'];
}

const todayLabel = () => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' }).format(new Date());

export default function DashboardLayout({ area }) {
  const { user, signOut } = useAuth();
  const t = useT();
  const base = basePath(user);
  const pathname = useRouteReset();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const who = user.organisation?.name ?? 'FoodRescue';
  const kind = user.role === 'ADMIN' ? 'Platform administrator' : user.role === 'NGO' ? 'NGO' : DONOR_TYPE_LABEL[user.donorType];
  const [group, page] = useCrumbs(area, base, pathname);

  return (
    <div className="app min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="btn btn-accent sr-only focus:not-sr-only focus:!fixed focus:top-2 focus:left-2 focus:z-[60]">{t('Skip to content')}</a>
      {open && <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside id="sidebar" className={cx('app-sidebar fixed inset-y-0 left-0 z-50 flex w-[16.5rem] flex-col border-r pt-[env(safe-area-inset-top,0px)] lg:sticky lg:top-0 lg:z-10 lg:h-dvh lg:w-auto', !open && 'max-lg:invisible max-lg:-translate-x-full', 'transition-[translate,visibility] duration-200')}>
        <div className="flex h-16 shrink-0 items-center justify-between px-5">
          <Brand to={base} size="sm" />
          <button type="button" className="hover:bg-[var(--color-sand)] grid size-10 cursor-pointer place-items-center rounded-md lg:hidden" onClick={() => setOpen(false)} aria-label={t('Close menu')}><X size={19} aria-hidden /></button>
        </div>
        <div className="side-card mx-3 mb-4 flex items-center gap-2.5 rounded-lg p-2.5">
          <Avatar square size="sm" name={user.organisation?.name ?? 'Food Rescue'} />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-[0.85rem] font-semibold" title={who}>{who}</p>
            <p className="text-ink-soft truncate text-[0.74rem]">{kind}</p>
          </div>
        </div>
        <nav aria-label={t('Dashboard')} className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-width:thin]">
          {NAV[area].map(([title, links]) => (
            <div key={title} className="mb-3.5">
              <p className="px-2.5 pb-1 text-[0.72rem] font-semibold text-[#5b7566]">{t(title)}</p>
              {links.map(([path, label, Icon]) => (
                <NavLink key={path} to={path ? `${base}/${path}` : base} end={!path} className={({ isActive }) => cx('side-link mb-px flex items-center gap-2.5 rounded-md px-2.5 py-[0.42rem] text-[0.875rem]', isActive ? 'side-active font-semibold' : 'text-[#3c473f] hover:bg-[var(--color-sand)] hover:text-ink')}>
                  {({ isActive }) => (<><Icon size={16} strokeWidth={isActive ? 2.1 : 1.7} className={isActive ? 'text-white' : 'text-[#5b7566]'} aria-hidden />{t(label)}</>)}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="flex items-center gap-1 border-t border-[#e1eae2] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
          <NavLink to={`${base}/profile`} className={({ isActive }) => cx('flex min-w-0 flex-1 items-center gap-2.5 rounded-md p-1.5', isActive ? 'bg-white' : 'hover:bg-[var(--color-sand)]')}>
            <Avatar size="sm" name={user.name} />
            <span className="min-w-0 leading-tight"><span className="block truncate text-[0.85rem] font-semibold">{user.name}</span><span className="text-ink-soft block text-[0.74rem]">{t('Profile and password')}</span></span>
          </NavLink>
          <button type="button" onClick={signOut} className="text-ink-soft hover:text-ink grid size-9 shrink-0 cursor-pointer place-items-center rounded-md hover:bg-[var(--color-sand)]" aria-label={t('Log out')} title={t('Log out')}><LogOut size={16} aria-hidden /></button>
        </div>
      </aside>

      <div className="app-workspace min-w-0">
        <div className="border-line sticky top-[env(safe-area-inset-top,0px)] z-30 flex h-16 items-center gap-2 border-b bg-[var(--color-surface)]/90 px-4 backdrop-blur sm:gap-3 sm:px-8">
          <button type="button" className="btn btn-quiet !px-2.5 lg:!hidden" onClick={() => setOpen(true)} aria-label={t('Open menu')} aria-expanded={open} aria-controls="sidebar"><Menu size={18} aria-hidden /></button>
          <p className="min-w-0 flex-1 truncate text-[0.85rem]">
            <span className="text-ink-soft max-sm:hidden">{t(group)} <span aria-hidden className="mx-1">/</span> </span><span className="font-semibold">{t(page)}</span>
          </p>
          <span className="text-ink-soft text-[0.83rem] max-md:hidden">{todayLabel()}</span>
          <span aria-hidden className="bg-line mx-1 h-5 w-px max-md:hidden" />
          <PreferenceSwitches />
          <Bell_ base={base} />
        </div>
        <main id="main" key={pathname} className="page-enter mx-auto w-full max-w-[78rem] px-4 py-6 sm:px-8"><Outlet /></main>
      </div>
    </div>
  );
}

export function RiderLayout() {
  const { user, signOut } = useAuth();
  const t = useT();
  const pathname = useRouteReset();
  return (
    <div className="app app-workspace min-h-dvh pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:pb-0">
      <a href="#main" className="btn btn-accent sr-only focus:not-sr-only focus:!fixed focus:top-2 focus:left-2 focus:z-[60]">{t('Skip to content')}</a>
      <header className="app-sidebar sticky top-[env(safe-area-inset-top,0px)] z-30 border-b">
        <div className="mx-auto flex h-16 max-w-5xl items-center gap-3 px-4">
          {/* on small phones only the mark, so the top bar fits 360px */}
          <span className="max-sm:hidden"><Brand to="/rider" size="sm" /></span>
          <span className="sm:hidden"><Brand to="/rider" size="sm" markOnly /></span>
          <nav aria-label="Rider" className="ml-4 hidden gap-1 md:flex">
            {RIDER_TABS.map(([path, label]) => (
              <NavLink key={path} to={path ? `/rider/${path}` : '/rider'} end={!path} className={({ isActive }) => cx('side-link rounded-md px-3 py-2 text-sm font-semibold', isActive ? 'side-active' : 'text-[#3c473f] hover:bg-[var(--color-sand)]')}>{t(label)}</NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center">
            <PreferenceSwitches />
            <Bell_ base="/rider" />
            <NavLink to="/rider/profile" className="text-ink-soft grid size-10 place-items-center rounded-md hover:bg-[var(--color-sand)] md:hidden" aria-label={t('Profile')}><UserRound size={19} aria-hidden /></NavLink>
            <button type="button" onClick={signOut} className="text-ink-soft grid size-10 cursor-pointer place-items-center rounded-md hover:bg-[var(--color-sand)]" aria-label={`${t('Log out')} ${user.name}`}><LogOut size={19} aria-hidden /></button>
          </div>
        </div>
      </header>
      <main id="main" key={pathname} className="page-enter mx-auto w-full max-w-3xl px-4 py-5"><Outlet /></main>
      <nav aria-label="Rider" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-[var(--color-surface)]/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur md:hidden">
        {RIDER_BOTTOM.map(([path, label, Icon]) => (
          <NavLink key={path} to={path ? `/rider/${path}` : '/rider'} end={!path} className={({ isActive }) => cx('flex min-h-[4.25rem] flex-col items-center justify-center gap-1 text-[0.72rem] font-semibold', isActive ? 'text-green' : 'text-ink-soft')}>
            {({ isActive }) => (<><span className={cx('rounded-full px-3 py-0.5 transition-colors duration-200', isActive && 'bg-green-soft')}><Icon size={21} aria-hidden /></span>{t(label)}</>)}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
