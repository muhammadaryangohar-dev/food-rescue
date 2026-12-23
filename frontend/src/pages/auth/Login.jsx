// The "Log in" side of the sign-in card.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Bike, CalendarDays, HandHeart, ShieldCheck, UtensilsCrossed } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useT } from '../../context/PreferencesContext.jsx';
import { Button, Field, FormError, Input, Notice, PasswordInput } from '../../components/ui/index.jsx';

// One login page per role (change list item 5): the API refuses an account on the wrong page
const PORTALS = [['RESTAURANT', 'Restaurant'], ['MARQUEE_CATERER', 'Marquee'], ['NGO', 'NGO'], ['VOLUNTEER', 'Food Rider'], ['ADMIN', 'Admin']];
const PORTAL_ICON = { RESTAURANT: UtensilsCrossed, MARQUEE_CATERER: CalendarDays, NGO: HandHeart, VOLUNTEER: Bike, ADMIN: ShieldCheck };

export default function LoginForm({ active }) {
  const { login, notice } = useAuth();
  const t = useT();
  const [params, setParams] = useSearchParams();
  const portal = PORTALS.some(([p]) => p === params.get('portal')) ? params.get('portal') : 'RESTAURANT';
  const setPortal = (p) => setParams((prev) => { const next = new URLSearchParams(prev); next.set('portal', p); return next; }, { replace: true });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [pending, setPending] = useState(false);
  const Heading = active ? 'h1' : 'h2';

  const submit = async (e) => {
    e.preventDefault();
    const next = {};
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = t('Enter a valid email address');
    if (!password) next.password = t('Password is required');
    setErrors(next);
    if (Object.keys(next).length) return;
    setPending(true);
    setError(null);
    try {
      await login(email.trim(), password, portal); // the card redirects once the user is known
    } catch (err) {
      // Keep what was typed (item 4): only the server's message is shown
      setError(err);
      setPending(false);
    }
  };

  const idx = Math.max(0, PORTALS.findIndex(([p]) => p === portal));
  return (
    <div className="login mx-auto w-full max-w-md">
      <Heading tabIndex={-1} className="auth-title">{t('Log in')}</Heading>
      <p className="text-ink-soft mt-2">{t('Good to see you again. Your next rescue could be waiting.')}</p>
      {notice && <Notice tone="warn" className="mt-5" role="status">{notice}</Notice>}
      <form onSubmit={submit} noValidate className="login-form mt-8 grid gap-5">
        <div>
          <p className="login-label" aria-hidden>{t('Log in as')}</p>
          {/* one login page per role: a segmented switch with a sliding marker */}
          <div role="group" aria-label={t('Log in as')} className="portal-seg" style={{ '--n': PORTALS.length, '--i': idx }}>
            <span className="portal-thumb" aria-hidden />
            {PORTALS.map(([p, l]) => {
              const Icon = PORTAL_ICON[p];
              return (
                <button key={p} type="button" aria-pressed={portal === p} onClick={() => setPortal(p)}>
                  <Icon size={19} aria-hidden /><span>{t(l)}</span>
                </button>
              );
            })}
          </div>
        </div>
        <FormError error={error} />
        <Field label={t('Email')} error={errors.email}><Input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} /></Field>
        <Field label={t('Password')} error={errors.password}><PasswordInput autoComplete="current-password" placeholder={t('Your password')} value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button type="submit" size="lg" loading={pending} className="login-submit mt-1">{t('Log in')} {!pending && <ArrowRight size={18} aria-hidden />}</Button>
      </form>
      <div className="login-or" aria-hidden><span /></div>
      <div className="text-ink-soft space-y-1.5 text-[0.95rem]">
        <p>{t('New to FoodRescue?')} <Link to="/register" className="link font-semibold">{t('Create an account')}</Link></p>
        <p>{t('Giving food from home?')} <Link to="/ngos" className="link font-semibold">{t('Find an NGO')}</Link>{t(', no account needed.')}</p>
      </div>
    </div>
  );
}
