import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import Brand from '../components/Brand.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { basePath } from '../lib/routes.js';
import { cx } from '../components/ui/index.jsx';

const LINKS = [
  ['/#how-it-works', 'How it works'],
  ['/#community', 'Our community'],
  ['/ngos', 'Find an NGO'],
];

export default function PublicLayout() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const location = useLocation();

  useEffect(() => {
    setOpen(false);
    if (location.hash) {
      // the section may render after the route changes
      requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    } else window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  const account = user ? (
    <Link to={basePath(user)} className="btn btn-primary">Open dashboard</Link>
  ) : (
    <>
      <Link to="/login" className="btn btn-quiet !border-transparent !bg-transparent">Log in</Link>
      <Link to="/register" className="btn btn-primary">Join us</Link>
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main" className="btn btn-primary sr-only focus:not-sr-only focus:!absolute focus:top-2 focus:left-2 focus:z-50">Skip to content</a>
      <header className="sticky top-[env(safe-area-inset-top,0px)] z-40 border-b border-line bg-cream">
        <div className="mx-auto flex h-[4.5rem] max-w-[82rem] items-center justify-between gap-4 px-4 sm:px-8">
          <Brand />
          <nav aria-label="Main" className="hidden items-center gap-8 lg:flex">
            {LINKS.map(([to, label]) => (
              <NavLink key={to} to={to} className={({ isActive }) => cx('font-medium hover:text-green', isActive && !to.includes('#') && 'text-green underline decoration-clay decoration-2')}>{label}</NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 lg:flex">{account}</div>
          <button type="button" className="btn btn-quiet !px-3 lg:!hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-menu" aria-label={open ? 'Close menu' : 'Open menu'}>
            {open ? <X size={20} aria-hidden /> : <Menu size={20} aria-hidden />}
          </button>
        </div>
        {open && (
          <div id="mobile-menu" className="border-t border-line bg-cream px-4 pt-2 pb-5 lg:hidden">
            <nav aria-label="Main" className="flex flex-col">
              {LINKS.map(([to, label]) => <Link key={to} to={to} className="border-b border-line py-3.5 text-lg font-semibold">{label}</Link>)}
            </nav>
            <div className="mt-4 grid grid-cols-2 gap-2 [&>*:only-child]:col-span-2">{account}</div>
          </div>
        )}
      </header>

      <main id="main" className="flex-1"><Outlet /></main>

      <footer className="border-line bg-cream border-t">
        <div className="mx-auto grid max-w-[82rem] gap-10 px-4 py-14 sm:px-8 md:grid-cols-[1.5fr_1fr_1fr]">
          <div>
            <Brand />
            <p className="text-ink-soft mt-4 max-w-[36ch]">Surplus food prevention and redistribution for licensed kitchens, NGOs and Food Riders in Islamabad and Rawalpindi.</p>
          </div>
          <div>
            <h2 className="mb-3 text-base font-bold">Explore</h2>
            <ul className="text-ink-soft space-y-2">{LINKS.map(([to, label]) => <li key={to}><Link to={to} className="hover:text-green hover:underline">{label}</Link></li>)}</ul>
          </div>
          <div>
            <h2 className="mb-3 text-base font-bold">Take part</h2>
            <ul className="text-ink-soft space-y-2">
              {[['RESTAURANT', 'Register a restaurant'], ['MARQUEE_CATERER', 'Register a marquee or caterer'], ['NGO', 'Register an NGO'], ['RIDER', 'Become a Food Rider']].map(([as, label]) => (
                <li key={as}><Link to={`/register?as=${as}`} className="hover:text-green hover:underline">{label}</Link></li>
              ))}
            </ul>
          </div>
        </div>
        <div className="border-line border-t">
          <p className="text-ink-soft mx-auto max-w-[82rem] px-4 py-5 text-sm sm:px-8">&copy; {new Date().getFullYear()} FoodRescue. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
