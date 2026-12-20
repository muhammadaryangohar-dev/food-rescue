// One card for /login and /register. Both forms stay mounted, so moving between the
// two routes can animate: a green panel slides across the card and the forms trade
// places behind it. On small screens a sliding switch does the same job.
import { useEffect, useRef } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bike, CalendarDays, HandHeart, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { PreferenceSwitches } from '../../components/ui/Preferences.jsx';
import { useTitle } from '../../hooks/useApi.js';
import { basePath } from '../../lib/routes.js';
import Brand, { Mark } from '../../components/Brand.jsx';
import { cx } from '../../components/ui/index.jsx';
import LoginForm from './Login.jsx';
import RegisterForm from './Register.jsx';
import './auth.css';

const ICONS = [UtensilsCrossed, CalendarDays, HandHeart, Bike];

function Pane({ side, active, children, paneRef }) {
  return (
    <section ref={paneRef} className={cx('auth-pane', `auth-pane-${side}`, active && 'is-active')} data-active={active || undefined} inert={!active} aria-hidden={!active || undefined}>
      <div className="auth-pane-body">{children}</div>
    </section>
  );
}

function SlideText({ show, title, body, action, to }) {
  const t = useT();
  return (
    <div className={cx('auth-slide-text', show && 'is-shown')} inert={!show} aria-hidden={!show || undefined}>
      <span className="grid size-24 place-items-center rounded-[1.75rem] bg-white/10 ring-1 ring-white/15 backdrop-blur-sm" aria-hidden><Mark light height={42} /></span>
      <p className="font-display mt-8 text-[2.4rem] leading-[1.12] font-extrabold tracking-[-0.035em]">{t(title)}</p>
      <p className="mt-4 max-w-[30ch] text-lg text-white/80">{t(body)}</p>
      <Link to={to} className="btn btn-lg mt-8 !border-white/70 !px-10 !text-white hover:!bg-white/15">{t(action)}</Link>
      <ul className="mt-12 flex gap-3" aria-hidden>
        {ICONS.map((Icon, i) => <li key={i} className="grid size-12 place-items-center rounded-2xl bg-white/12 text-white ring-1 ring-white/20 backdrop-blur-sm transition-transform hover:-translate-y-1"><Icon size={21} /></li>)}
      </ul>
      <p className="mt-5 inline-flex items-center gap-2 text-sm text-white/70"><ShieldCheck size={15} aria-hidden />{t('Every account is checked by our team')}</p>
    </div>
  );
}

export default function AuthStage() {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const t = useT();
  const joining = location.pathname === '/register';
  useTitle(joining ? t('Join us') : t('Log in'));
  const loginPane = useRef(null);
  const joinPane = useRef(null);
  const previous = useRef(joining);

  // After a switch, move keyboard focus to the form that is now on show
  useEffect(() => {
    if (previous.current === joining) return;
    previous.current = joining;
    (joining ? joinPane : loginPane).current?.querySelector('h1')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [joining]);

  if (user) {
    // Return to the page that asked for a login, if it belongs to this role
    const from = location.state?.from;
    const base = basePath(user);
    return <Navigate to={from && (from === base || from.startsWith(`${base}/`)) ? from : base} replace />;
  }

  const go = (to) => navigate(to, { state: location.state });

  return (
    <div className="auth-page">
      <header className="mx-auto flex w-full max-w-[74rem] items-center justify-between gap-4 px-4 py-5">
        <Brand />
        <div className="flex items-center gap-1">
          <PreferenceSwitches />
          <Link to="/" className="btn btn-quiet btn-sm whitespace-nowrap" aria-label={t('Home')}><ArrowLeft size={15} aria-hidden /><span className="max-sm:hidden">{t('Home')}</span></Link>
        </div>
      </header>

      <main className="page-enter mx-auto w-full max-w-[74rem] px-3 pb-10 sm:px-4">
        <div className={cx('auth-switch', joining && 'is-joining')} role="group" aria-label={t('Log in or join')}>
          <button type="button" aria-pressed={!joining} onClick={() => go('/login')}>{t('Log in')}</button>
          <button type="button" aria-pressed={joining} onClick={() => go('/register')}>{t('Join us')}</button>
        </div>

        <div className={cx('auth-card', joining && 'is-joining')}>
          <Pane side="login" active={!joining} paneRef={loginPane}><LoginForm active={!joining} /></Pane>
          <Pane side="join" active={joining} paneRef={joinPane}><RegisterForm active={joining} /></Pane>

          <aside className="auth-slider">
            <div className="auth-slider-inner">
              <Mark light height={330} className="auth-watermark" />
              <SlideText show={!joining} title="New around here?" body="Join the kitchens, NGOs and riders who get good food to people while it is still good." action="Create an account" to="/register" />
              <SlideText show={joining} title="Welcome back!" body="Your listings, requests and rides are right where you left them." action="Log in" to="/login" />
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
