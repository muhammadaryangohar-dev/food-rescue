// The signed-in shell: a pale sage sidebar with an emerald accent, and a white workspace. Food Riders get a
// mobile-first shell with a bottom tab bar instead of a drawer.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Activity, BadgeCheck, Bell, Bike, CalendarDays, ChartNoAxesColumn, ClipboardList, Flag, FlaskConical, Gauge, History, House, KeyRound, LayoutDashboard, ListChecks, LogOut, Menu, PackageSearch, Search, Settings, Shuffle, Soup, Tags, TrendingDown, Truck, UserRound, Users, X, Store, Wallet, Building2,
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
  rider: [
    ['Rescue', [['', 'Home', House], ['available', 'Find tasks', PackageSearch], ['tasks', 'My tasks', ListChecks]]],
    ['Work', [['organisations', 'My NGOs', Building2], ['record', 'My record', BadgeCheck], ['earnings', 'Earnings', Wallet]]],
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
  // One tab slides from item to item (instead of each item switching on and off), so changing page is a single smooth move
  const railRef = useRef(null);
  // Find a page: type to narrow the menu, Enter opens the first match, Escape clears. "/" or Ctrl/Cmd+K jumps to the box.
  const navigate = useNavigate();
  const searchRef = useRef(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const onKey = (e) => {
      const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable;
      if ((e.key === '/' && !typing) || (e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); setOpen(true); searchRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  useEffect(() => setQ(''), [pathname]);
  const [tab, setTab] = useState({ y: 0, h: 0, on: false, ready: false });
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return undefined;
    const measure = () => {
      const el = rail.querySelector('a.side-link[aria-current="page"]');
      setTab((prev) => (el ? { y: el.offsetTop, h: el.offsetHeight, on: true, ready: prev.ready } : { ...prev, on: false }));
    };
    measure();
    const frame = requestAnimationFrame(() => setTab((prev) => ({ ...prev, ready: true })));
    const watch = new ResizeObserver(measure);
    watch.observe(rail);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); };
  }, [pathname, area, q]);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const who = user.organisation?.name ?? 'FoodRescue';
  const kind = user.role === 'ADMIN' ? 'Platform administrator' : user.role === 'NGO' ? 'NGO' : DONOR_TYPE_LABEL[user.donorType];
  const [group, page] = useCrumbs(area, base, pathname);
  const needle = q.trim().toLowerCase();
  const groups = needle
    ? NAV[area].map(([title, links]) => [title, links.filter(([, label]) => t(label).toLowerCase().includes(needle) || label.toLowerCase().includes(needle))]).filter(([, links]) => links.length)
    : NAV[area];

  return (
    <div className={cx('app min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]', area === 'rider' && 'max-lg:pb-[calc(4.75rem+env(safe-area-inset-bottom,0px))]')}>
      <a href="#main" className="btn btn-accent sr-only focus:not-sr-only focus:!fixed focus:top-2 focus:left-2 focus:z-[60]">{t('Skip to content')}</a>
      {open && <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setOpen(false)} aria-hidden />}
      <aside id="sidebar" className={cx('side-rail fixed inset-y-0 left-0 z-50 flex w-[16.5rem] flex-col pt-[env(safe-area-inset-top,0px)] lg:sticky lg:top-0 lg:z-10 lg:h-dvh lg:w-auto', !open && 'max-lg:invisible max-lg:-translate-x-full', 'transition-[translate,visibility] duration-200')}>
        <div className="flex h-16 shrink-0 items-center justify-between px-5">
          <Brand to={base} size="sm" light />
          <button type="button" className="grid size-10 cursor-pointer place-items-center rounded-md text-white hover:bg-white/10 lg:hidden" onClick={() => setOpen(false)} aria-label={t('Close menu')}><X size={19} aria-hidden /></button>
        </div>
        <div className="px-4 pt-1">
          <label className="side-search flex h-10 items-center gap-2.5 rounded-xl pr-2 pl-3">
            <Search size={16} strokeWidth={1.8} aria-hidden />
            <input ref={searchRef} type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search')} aria-label={t('Search pages')} autoComplete="off"
              onKeyDown={(e) => {
                if (e.key === 'Escape') { setQ(''); e.currentTarget.blur(); }
                if (e.key === 'Enter' && groups.length) { const [path] = groups[0][1][0]; navigate(path ? `${base}/${path}` : base); }
              }}
              className="min-w-0 flex-1 bg-transparent text-[0.875rem] outline-none" />
            {q && <button type="button" onClick={() => { setQ(''); searchRef.current?.focus(); }} className="side-clear grid size-6 shrink-0 cursor-pointer place-items-center rounded-full" aria-label={t('Clear search')}><X size={14} aria-hidden /></button>}
          </label>
        </div>
        <nav aria-label={t('Dashboard')} className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pt-3 pb-3 pl-3 [scrollbar-width:none]">
          <div ref={railRef} className="relative">
          <span className={cx('side-tab', tab.on && 'is-on', tab.ready && 'is-ready')} style={{ transform: `translateY(${tab.y}px)`, height: tab.h }} aria-hidden />
          {groups.map(([title, links]) => (
            <div key={title} className="mb-3.5">
              <p className="side-group px-2.5 pb-1.5 text-[0.72rem] font-semibold">{t(title)}</p>
              {links.map(([path, label, Icon]) => (
                <NavLink key={path} to={path ? `${base}/${path}` : base} end={!path} className={({ isActive }) => cx('side-link mb-1 flex items-center gap-3 py-[0.7rem] pr-3 pl-4 text-[0.9rem]', isActive ? 'side-active font-semibold' : 'side-idle')}>
                  {({ isActive }) => (<><Icon size={17} strokeWidth={isActive ? 2.1 : 1.7} aria-hidden />{t(label)}</>)}
                </NavLink>
              ))}
            </div>
          ))}
          {!groups.length && <p className="text-ink-soft px-4 py-3 text-[0.85rem]">{t('No page matches "{q}"', { q: q.trim() })}</p>}
          </div>
        </nav>
        <div className="side-foot border-t px-4 py-3">
          <div className="flex items-center gap-1">
            <NavLink to={`${base}/profile`} title={t('Profile and password')} className={({ isActive }) => cx('side-profile -ml-2 flex min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1.5', isActive && 'is-on')}>
              <span className="side-me grid size-8 shrink-0 place-items-center rounded-full text-[0.72rem] font-semibold" aria-hidden>{user.name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span>
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[0.86rem] font-medium">{user.name}</span>
                {user.role !== 'ADMIN' && <span className="text-ink-soft block truncate text-[0.72rem]">{who}</span>}
              </span>
            </NavLink>
            <button type="button" onClick={signOut} className="side-out grid size-9 shrink-0 cursor-pointer place-items-center rounded-full" aria-label={t('Log out')} title={t('Log out')}><LogOut size={16} aria-hidden /></button>
          </div>
        </div>
      </aside>

      <div className="app-workspace min-w-0">
        <div className="border-line sticky top-[env(safe-area-inset-top,0px)] z-30 flex h-16 items-center gap-2 border-b bg-[var(--color-surface)]/90 px-4 backdrop-blur sm:gap-3 sm:px-8 lg:rounded-tl-[1.5rem]">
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
      {area === 'rider' && (
        <nav aria-label="Rider" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-[var(--color-surface)]/95 pb-[env(safe-area-inset-bottom,0px)] backdrop-blur lg:hidden">
          {RIDER_BOTTOM.map(([path, label, Icon]) => (
            <NavLink key={path} to={path ? `/rider/${path}` : '/rider'} end={!path} className={({ isActive }) => cx('flex min-h-[4.25rem] flex-col items-center justify-center gap-1 text-[0.72rem] font-semibold', isActive ? 'text-green' : 'text-ink-soft')}>
              {({ isActive }) => (<><span className={cx('rounded-full px-3 py-0.5 transition-colors duration-200', isActive && 'bg-green-soft')}><Icon size={21} aria-hidden /></span>{t(label)}</>)}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Food Riders use the same sidebar shell as everyone else; on a phone a bottom tab bar replaces the drawer for the main pages. */
export function RiderLayout() {
  return <DashboardLayout area="rider" />;
}
