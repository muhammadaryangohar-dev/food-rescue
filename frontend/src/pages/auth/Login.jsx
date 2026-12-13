// The "Log in" side of the sign-in card.
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';
import { Button, Field, FormError, Input, Notice, PasswordInput, Tabs } from '../../components/ui/index.jsx';

// One login page per role (change list item 5): the API refuses an account on the wrong page
const PORTALS = [['RESTAURANT', 'Restaurant'], ['MARQUEE_CATERER', 'Marquee'], ['NGO', 'NGO'], ['VOLUNTEER', 'Food Rider'], ['ADMIN', 'Admin']];

export default function LoginForm({ active }) {
  const { login, notice } = useAuth();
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
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) next.email = 'Enter a valid email address';
    if (!password) next.password = 'Password is required';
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

  return (
    <div className="mx-auto w-full max-w-sm">
      <Heading tabIndex={-1} className="auth-title">Log in</Heading>
      <p className="text-ink-soft mt-2">Good to see you again. Your next rescue could be waiting.</p>
      {notice && <Notice tone="warn" className="mt-5" role="status">{notice}</Notice>}
      <form onSubmit={submit} noValidate className="mt-7 grid gap-4">
        <Tabs label="Log in as" value={portal} onChange={setPortal} options={PORTALS} />
        <FormError error={error} />
        <Field label="Email" error={errors.email}><Input type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password" error={errors.password}><PasswordInput autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button type="submit" size="lg" loading={pending} className="mt-2">Log in {!pending && <ArrowRight size={18} aria-hidden />}</Button>
      </form>
      <div className="border-line text-ink-soft mt-8 space-y-2 border-t pt-5 text-[0.95rem]">
        <p>New to FoodRescue? <Link to="/register" className="link">Create an account</Link></p>
        <p>Giving food from home? <Link to="/ngos" className="link">Find an NGO</Link>, no account needed.</p>
      </div>
    </div>
  );
}
