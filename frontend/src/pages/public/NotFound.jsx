import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { useTitle } from '../../hooks/useApi.js';
import { useT } from '../../context/PreferencesContext.jsx';

export default function NotFound({ home = '/' }) {
  const t = useT();
  useTitle(t('Page not found'));
  return (
    <div className="relative isolate overflow-hidden px-4 py-20 sm:py-28">
      <span className="glow glow-green -top-24 left-[10%] size-[26rem]" aria-hidden />
      <span className="glow glow-clay right-[8%] -bottom-24 size-[22rem]" aria-hidden />
      <div className="panel pop-in relative mx-auto max-w-xl overflow-hidden px-6 py-12 text-center sm:px-10">
        {/* a big, faint 404 behind the message */}
        <p className="font-display ink-gradient pointer-events-none absolute inset-x-0 -top-4 text-[9rem] leading-none font-extrabold tracking-[-0.06em] opacity-[0.12] select-none sm:text-[11rem]" aria-hidden>404</p>
        <span className="icon-chip relative mx-auto !size-16 !rounded-2xl" data-tone="clay" aria-hidden><Compass size={30} /></span>
        <h1 className="relative mt-6 text-[clamp(1.9rem,4vw,2.6rem)] font-extrabold">{t('We couldn’t find that page')}</h1>
        <p className="text-ink-soft relative mt-3">{t('The address may be wrong, or the page belongs to a different kind of account.')}</p>
        <div className="relative mt-8 flex flex-wrap justify-center gap-3">
          <Link to={home} className="btn btn-primary"><ArrowLeft size={17} aria-hidden />{t('Go back home')}</Link>
          {home === '/' && <Link to="/ngos" className="btn btn-quiet">{t('Find an NGO')}</Link>}
        </div>
      </div>
    </div>
  );
}
