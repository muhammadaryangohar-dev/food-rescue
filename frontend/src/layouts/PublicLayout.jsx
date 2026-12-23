import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ArrowRight, ArrowUp, MapPin, Menu, X } from 'lucide-react';
import Brand from '../components/Brand.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useT } from '../context/PreferencesContext.jsx';
import { basePath } from '../lib/routes.js';
import { cx } from '../components/ui/index.jsx';
import { PreferenceSwitches } from '../components/ui/Preferences.jsx';
import '../pages/public/public.css';

const LINKS = [
  ['/#how-it-works', 'How it works'],
  ['/partners', 'Partners'],
  ['/#community', 'Our community'],
  ['/ngos', 'Find an NGO'],
];

const JOIN = [['RESTAURANT', 'Register a restaurant'], ['MARQUEE_CATERER', 'Register a marquee or caterer'], ['NGO', 'Register an NGO'], ['RIDER', 'Become a Food Rider']];

export default function PublicLayout() {
  const { user } = useAuth();
  const t = useT();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const location = useLocation();
  const onHome = location.pathname === '/';

  useEffect(() => {
    setOpen(false);
    if (location.hash) {
      // the section may render after the route changes
      requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    } else window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  // The header gets a shadow only once content slides under it
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const account = user ? (
    <Link to={basePath(user)} className="btn btn-primary">{t('Open dashboard')}</Link>
  ) : (
    <>
      <Link to="/login" className="btn btn-pill btn-quiet !border-transparent !bg-transparent">{t('Log in')}</Link>
      <Link to="/register" className="btn btn-pill btn-primary">{t('Join us')}</Link>
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="btn btn-primary sr-only focus:not-sr-only focus:!absolute focus:top-2 focus:left-2 focus:z-50">{t('Skip to content')}</a>
      <header className={cx('site-header sticky top-[env(safe-area-inset-top,0px)] z-40 border-b border-line', scrolled && 'is-scrolled', onHome && '-mb-[4.5rem]', onHome && !scrolled && !open && 'is-clear')}>
        <div className="mx-auto flex h-[4.5rem] max-w-[82rem] items-center justify-between gap-4 px-4 sm:px-8">
          <Brand />
          <nav aria-label={t('Main')} className="hidden items-center gap-1 lg:flex">
            {LINKS.map(([to, label]) => (
              <NavLink key={to} to={to} className={({ isActive }) => cx('nav-link', isActive && !to.includes('#') && 'is-current')}>{t(label)}</NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-1 lg:flex">
            <PreferenceSwitches className="mr-1" />
            {account}
          </div>
          <div className="flex items-center gap-1 lg:hidden">
            <PreferenceSwitches />
            <button type="button" className="btn btn-quiet !px-3" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? t('Close menu') : t('Open menu')}>
              {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
            </button>
          </div>
        </div>
        {open && (
          <div id="mobile-menu" className="fade-in border-t border-line bg-[var(--color-cream)] px-4 pt-2 pb-5 lg:hidden">
            <nav aria-label={t('Main')} className="stagger flex flex-col">
              {LINKS.map(([to, label]) => (
                <Link key={to} to={to} className="flex items-center justify-between border-b border-line py-3.5 text-lg font-semibold transition-colors hover:text-green">
                  {t(label)}<ArrowRight size={18} className="text-ink-soft" aria-hidden />
                </Link>
              ))}
            </nav>
            <div className="mt-4 grid grid-cols-2 gap-2 [&>*:only-child]:col-span-2">{account}</div>
          </div>
        )}
      </header>

      <main id="main" className="flex-1"><Outlet /></main>

      <footer className="relative isolate overflow-hidden border-line border-t bg-[var(--color-sand)]">
        <span className="dot-grid" aria-hidden />
        <div className="mx-auto grid max-w-[82rem] gap-10 px-4 py-14 sm:px-8 md:grid-cols-[1.6fr_1fr_1fr] lg:py-16">
          <div className="min-w-0">
            <Brand />
            <p className="text-ink-soft mt-4 max-w-[38ch]">{t('Surplus food prevention and redistribution for licensed kitchens, NGOs and Food Riders in Islamabad and Rawalpindi.')}</p>
            <p className="eyebrow mt-6"><MapPin size={15} aria-hidden />{t('Islamabad and Rawalpindi')}</p>
          </div>
          <div>
            <h2 className="mb-4 text-sm font-bold tracking-[0.08em] uppercase">{t('Explore')}</h2>
            <ul className="text-ink-soft space-y-2.5">{LINKS.map(([to, label]) => <li key={to}><Link to={to} className="footer-link">{t(label)}</Link></li>)}</ul>
          </div>
          <div>
            <h2 className="mb-4 text-sm font-bold tracking-[0.08em] uppercase">{t('Take part')}</h2>
            <ul className="text-ink-soft space-y-2.5">
              {JOIN.map(([as, label]) => (
                <li key={as}><Link to={`/register?as=${as}`} className="footer-link">{t(label)}</Link></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="border-line border-t">
          <div className="text-ink-soft mx-auto flex max-w-[82rem] flex-wrap items-center justify-between gap-3 px-4 py-5 text-sm sm:px-8">
            <p>&copy; {new Date().getFullYear()} FoodRescue. {t('All rights reserved.')}</p>
            <button type="button" className="footer-link cursor-pointer font-semibold" onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>{t('Back to top')} <ArrowUp size={15} aria-hidden /></button>
          </div>
        </div>
      </footer>
    </div>
  );
}
