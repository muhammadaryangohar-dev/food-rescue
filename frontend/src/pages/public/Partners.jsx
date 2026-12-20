// Food Rescue Partners (GET /api/public/partners): restaurants and marquees that give their
// extra meals to NGOs, so people can choose to eat where food is shared. Businesses appear
// only if they turned on "Show us on the Partners page" in their Profile. The wording stays
// positive on purpose (meals given, NGOs helped): a partner should feel proud, never exposed.
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, Award, CalendarDays, Crown, HandHeart, MapPin, Medal, Sparkles, Star, Truck, UtensilsCrossed } from 'lucide-react';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { get } from '../../api/client.js';
import { usePreferences } from '../../context/PreferencesContext.jsx';
import { CountUp, EmptyState, Loading, Notice, Tabs, cx } from '../../components/ui/index.jsx';
import Reveal from './Reveal.jsx';
import SeenCount from './SeenCount.jsx';

const BADGE = {
  GOLD: { label: 'Gold partner', icon: Crown },
  SILVER: { label: 'Silver partner', icon: Medal },
  BRONZE: { label: 'Bronze partner', icon: Award },
};
// Shown when the server has not sent its own thresholds
const DEFAULT_BADGES = { GOLD: 1000, SILVER: 250, BRONZE: 50 };
const TYPE_LABEL = { RESTAURANT: 'Restaurant', MARQUEE_CATERER: 'Marquee or caterer' };

/** A small coloured badge: Gold, Silver or Bronze partner. Also used on the home page. */
export function PartnerBadge({ badge, small }) {
  const { t } = usePreferences();
  const b = BADGE[badge];
  if (!b) return null;
  const Icon = b.icon;
  return (
    <span className={cx(`badge-${badge} inline-flex shrink-0 items-center gap-1.5 rounded-full font-bold`, small ? 'px-2.5 py-1 text-xs' : 'px-3 py-1.5 text-sm')}>
      <Icon size={small ? 13 : 15} aria-hidden />{t(b.label)}
    </span>
  );
}

function useSince() {
  const { t } = usePreferences();
  return (date) => {
    if (!date) return t('New partner');
    const when = new Date(date).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
    return t('Partner since {date}', { date: when });
  };
}

function Stat({ value, label }) {
  return (
    <div className="bg-sand rounded-[var(--radius-md)] px-2.5 py-2.5 text-center">
      <dt className="sr-only">{label}</dt>
      <dd className="font-display text-xl leading-none font-extrabold tabular-nums"><SeenCount value={value ?? 0} /></dd>
      <dd className="text-ink-soft mt-1 text-xs font-medium" aria-hidden>{label}</dd>
    </div>
  );
}

function PartnerCard({ p }) {
  const { t } = usePreferences();
  const since = useSince();
  const TypeIcon = p.type === 'MARQUEE_CATERER' ? CalendarDays : UtensilsCrossed;
  return (
    <article className="panel panel-link ribbon flex h-full flex-col p-5 sm:p-6" data-badge={p.badge || undefined}>
      <div className="flex items-start justify-between gap-3">
        <span className="icon-chip !size-12 !rounded-2xl" data-tone={p.type === 'MARQUEE_CATERER' ? 'clay' : 'green'} aria-hidden><TypeIcon size={22} /></span>
        {p.badge && <PartnerBadge badge={p.badge} small />}
      </div>
      <h3 className="mt-4 text-xl leading-snug font-bold">{p.name}</h3>
      <p className="text-ink-soft mt-0.5 inline-flex items-center gap-1.5 text-sm"><MapPin size={14} className="shrink-0" aria-hidden />{t(TYPE_LABEL[p.type] ?? 'Restaurant')} · {p.area}, {t(p.city)}</p>
      <p className="bg-green-soft text-green-deep mt-4 mb-5 inline-flex items-center gap-1.5 self-start rounded-full px-3 py-1 text-xs font-semibold"><HandHeart size={14} aria-hidden />{t('Proud food rescue partner')}</p>
      <dl className="mt-auto grid grid-cols-3 gap-2">
        <Stat value={p.servingsDonated} label={t('meals given')} />
        <Stat value={p.ngosHelped} label={t('NGOs helped')} />
        <Stat value={p.deliveries} label={t('deliveries')} />
      </dl>
      <p className="text-ink-soft border-line mt-4 border-t pt-3 text-xs">{since(p.partnerSince)}</p>
    </article>
  );
}

// ---------------------------------------------------------------- sections

function Hero({ totals, failed }) {
  const { t } = usePreferences();
  const figures = [
    [t('Meals given to people in need'), totals?.servingsDonated, HandHeart, 'green'],
    [t('Kitchens that donate'), totals?.donors, UtensilsCrossed, 'clay'],
    [t('Partners on this page'), totals?.listed, Award, 'green'],
  ];
  return (
    <section className="relative isolate overflow-hidden" aria-labelledby="partners-title">
      <svg className="fill-green-soft absolute inset-0 -z-10 size-full" viewBox="0 0 1821 600" preserveAspectRatio="none" aria-hidden>
        <path d="M1821 0C1650 160 1500 200 1320 250C1130 320 1080 500 920 600H1821Z" />
      </svg>
      <span className="glow glow-clay -top-32 right-[12%] size-[28rem]" aria-hidden />
      <span className="glow glow-green -bottom-48 -left-24 size-[30rem]" aria-hidden />
      <span className="dot-grid" aria-hidden />
      <div className="page-enter mx-auto max-w-[82rem] px-4 pt-12 pb-10 sm:px-8 lg:pt-20">
        <p className="eyebrow"><Sparkles size={16} aria-hidden />{t('Food Rescue Partners')}</p>
        <h1 id="partners-title" className="mt-6 max-w-[18ch] text-[clamp(2.5rem,5.6vw,4.6rem)] leading-[1.05] font-extrabold !tracking-[-0.04em]">{t('Eat where good food is shared.')}</h1>
        <p className="text-ink-soft mt-6 max-w-[56ch] text-lg sm:text-xl">{t('These restaurants and marquees give their extra meals to NGOs in Islamabad and Rawalpindi. Every meal counted here reached people in need, confirmed with a delivery code.')}</p>
        <dl className="stagger mt-10 grid max-w-5xl gap-4 sm:grid-cols-3">
          {figures.map(([label, value, Icon, tone]) => (
            <div key={label} className="panel stat-tile lift flex items-center gap-4 px-5 py-5" data-tone={tone}>
              <span className="icon-chip !size-12 !rounded-2xl" data-tone={tone} aria-hidden><Icon size={22} /></span>
              <div className="flex min-w-0 flex-col-reverse">
                <dt className="text-ink-soft mt-1.5 text-sm font-medium">{label}</dt>
                <dd className="font-display text-[2rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
                  {totals ? <CountUp value={value ?? 0} duration={1300} /> : failed ? '–' : <span className="skeleton inline-block h-8 w-20" aria-hidden />}
                </dd>
              </div>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

const PLACE = ['1st', '2nd', '3rd'];
const PLACE_ICON = [Crown, Medal, Award];

function Heroes({ top }) {
  const { t } = usePreferences();
  if (!top?.length) return null;
  return (
    <section className="section-y mx-auto max-w-[82rem] px-4 sm:px-8" aria-labelledby="heroes-title">
      <Reveal className="flex items-center gap-3">
        <span className="on-clay grid size-12 place-items-center rounded-2xl" aria-hidden><Star size={21} /></span>
        <div>
          <h2 id="heroes-title" className="text-2xl font-extrabold sm:text-3xl">{t('This month’s heroes')}</h2>
          <p className="text-ink-soft text-sm">{t('The partners who gave the most meals in the last 30 days.')}</p>
        </div>
      </Reveal>
      <Reveal as="ol" stagger className="mt-7 grid gap-4 md:grid-cols-3 md:items-end">
        {top.map((p, i) => {
          const PlaceIcon = PLACE_ICON[i];
          return (
          <li key={p.id} className={cx('lift relative overflow-hidden rounded-[var(--radius-xl)] p-6', i === 0 ? 'hero-banner md:pb-10' : 'panel')}>
            {i === 0 && <span className="hero-dots" aria-hidden />}
            <span className={cx('font-display absolute -top-3 right-3 text-[5.5rem] leading-none font-extrabold opacity-15')} aria-hidden>{i + 1}</span>
            <p className={cx('inline-flex items-center gap-1.5 text-sm font-bold', i === 0 ? 'text-clay' : 'text-clay-ink')}><PlaceIcon size={16} aria-hidden />{t(PLACE[i])}</p>
            <h3 className="mt-1 text-xl font-bold">{p.name}</h3>
            <p className={cx('text-sm', i === 0 ? 'band-soft-text' : 'text-ink-soft')}>{p.area}, {t(p.city)}</p>
            <p className="mt-5">
              <span className="font-display text-4xl font-extrabold tabular-nums"><SeenCount value={p.servingsLast30Days} duration={1200} /></span>{' '}
              <span className={cx('text-sm', i === 0 ? 'band-soft-text' : 'text-ink-soft')}>{t('meals this month')}</span>
            </p>
          </li>
          );
        })}
      </Reveal>
    </section>
  );
}

function BadgeGuide({ badges }) {
  const { t } = usePreferences();
  const levels = badges ?? DEFAULT_BADGES;
  return (
    <section className="bg-sand" aria-labelledby="badges-title">
      <div className="section-y mx-auto max-w-[82rem] px-4 sm:px-8">
        <Reveal className="max-w-2xl">
          <h2 id="badges-title" className="text-[clamp(1.9rem,3.6vw,2.8rem)] leading-[1.1] font-extrabold">{t('How partners earn a badge')}</h2>
          <p className="text-ink-soft mt-4 text-lg">{t('Badges grow with the meals a partner has given. Only deliveries the NGO confirmed with its code are counted.')}</p>
        </Reveal>
        <Reveal as="ul" stagger className="mt-9 grid gap-4 md:grid-cols-3">
          {['BRONZE', 'SILVER', 'GOLD'].map((b, i) => {
            const Icon = BADGE[b].icon;
            return (
              <li key={b} className="panel ribbon lift flex flex-col p-6" data-badge={b}>
                <div className="flex items-center justify-between gap-3">
                  <PartnerBadge badge={b} />
                  <span className={cx(`badge-${b} grid size-11 place-items-center rounded-2xl`)} aria-hidden><Icon size={20} /></span>
                </div>
                <p className="font-display mt-6 text-[2.4rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">{Number(levels[b] ?? DEFAULT_BADGES[b]).toLocaleString('en-PK')}+</p>
                <p className="text-ink-soft mt-2">{t('meals given to people in need')}</p>
                {/* the ladder: a third, two thirds, all of the way */}
                <span className="ladder mt-6" aria-hidden><span style={{ width: `${((i + 1) / 3) * 100}%`, animationDelay: `${i * 150}ms` }} /></span>
              </li>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}

function JoinCall() {
  const { t } = usePreferences();
  return (
    <section className="section-y px-2 sm:px-4" aria-labelledby="become-title">
      <Reveal className="hero-banner mx-auto grid max-w-[80rem] gap-8 !rounded-[2rem] px-6 py-12 sm:!rounded-[2.5rem] sm:px-12 lg:grid-cols-[1.3fr_1fr] lg:items-center lg:py-16">
        <span className="hero-dots" aria-hidden />
        <div>
          <h2 id="become-title" className="text-[clamp(1.9rem,3.8vw,3rem)] leading-[1.1] font-extrabold">{t('Run a restaurant or marquee? Become a partner.')}</h2>
          <p className="band-soft-text mt-4 max-w-[52ch] text-lg">{t('Register your licensed kitchen, list the food you have left at the end of the day, and our Food Riders take it to NGOs nearby. People in your area will see that you share.')}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link to="/register?as=RESTAURANT" className="btn btn-accent btn-lg">{t('Register a restaurant')} <ArrowRight size={18} aria-hidden /></Link>
            <Link to="/register?as=MARQUEE_CATERER" className="btn btn-lg !border-white/50 !text-white hover:!bg-white/10">{t('Register a marquee or caterer')}</Link>
          </div>
        </div>
        <div className="rounded-[var(--radius-lg)] bg-white/[0.08] p-6 ring-1 ring-white/15">
          <p className="inline-flex items-center gap-2 font-bold"><Truck size={18} aria-hidden />{t('Already a partner?')}</p>
          <p className="band-soft-text mt-2">{t('Partners choose to be listed. To appear here, open your Profile and turn on “Show us on the Partners page”.')}</p>
          <Link to="/login" className="mt-4 inline-flex items-center gap-1.5 font-semibold underline underline-offset-4">{t('Log in to your Profile')} <ArrowRight size={15} aria-hidden /></Link>
        </div>
      </Reveal>
    </section>
  );
}

// ---------------------------------------------------------------- page

const CITIES = [['', 'All cities'], ['Islamabad', 'Islamabad'], ['Rawalpindi', 'Rawalpindi']];
const TYPES = [['', 'All partners'], ['RESTAURANT', 'Restaurants'], ['MARQUEE_CATERER', 'Marquees and caterers']];

export default function Partners() {
  const { t } = usePreferences();
  useTitle(t('Food Rescue Partners'));
  const [params, setParams] = useSearchParams();
  const city = CITIES.some(([c]) => c === params.get('city')) ? params.get('city') : '';
  const type = TYPES.some(([c]) => c === params.get('type')) ? params.get('type') : '';
  const query = useApi(() => get('/public/partners', { city, type }), [city, type]);
  const data = query.data;

  const update = (key, value) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };
  const filtered = Boolean(city || type);

  return (
    <>
      <Hero totals={data?.totals} failed={!!query?.error} />
      {/* recent delivered rescues, so visitors see partners giving right now */}
      {!filtered && <Heroes top={data?.topThisMonth} />}

      <section className="section-y mx-auto max-w-[82rem] px-4 sm:px-8" aria-labelledby="all-title">
        <div className="panel flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-5">
          <h2 id="all-title" className="inline-flex items-center gap-3 text-2xl font-extrabold sm:text-[1.7rem]">
            <span className="icon-chip" data-tone="green" aria-hidden><HandHeart size={20} /></span>{t('All partners')}
          </h2>
          <div className="flex max-w-full flex-wrap gap-2">
            <Tabs label={t('City')} value={city} onChange={(v) => update('city', v)} options={CITIES.map(([v, l]) => [v, t(l)])} />
            <Tabs label={t('Type of partner')} value={type} onChange={(v) => update('type', v)} options={TYPES.map(([v, l]) => [v, t(l)])} />
          </div>
        </div>

        <div className="mt-7">
          {query.loading ? (
            <Loading label={t('Loading partners')} lines={3} />
          ) : query.error && !data ? (
            <Notice tone="warn" role="alert" action={<button type="button" className="btn btn-quiet btn-sm" onClick={query.reload}>{t('Try again')}</button>}>
              {t('The partners list is not reachable right now.')}
            </Notice>
          ) : data.partners.length === 0 ? (
            <EmptyState
              icon={HandHeart}
              title={filtered ? t('No partners match these filters yet') : t('No partners are listed yet')}
              tips={[
                t('Partners appear here once they have given meals and choose to be listed.'),
                t('Restaurants turn it on in their Profile with “Show us on the Partners page”.'),
                ...(filtered ? [t('Try another city or type.')] : []),
              ]}
              action={filtered
                ? <button type="button" className="btn btn-quiet" onClick={() => setParams({}, { replace: true })}>{t('Show all partners')}</button>
                : <Link to="/register?as=RESTAURANT" className="btn btn-primary">{t('Register a restaurant')}</Link>}
            />
          ) : (
            <>
              <p className="text-ink-soft mb-4 text-sm" role="status">{data.partners.length === 1 ? t('1 partner') : t('{n} partners', { n: data.partners.length })}</p>
              <ul className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {data.partners.map((p) => <li key={p.id}><PartnerCard p={p} /></li>)}
              </ul>
            </>
          )}
        </div>
      </section>

      <BadgeGuide badges={data?.badges} />
      <JoinCall />
    </>
  );
}
