// Public landing page. The only numbers shown are live ones from the public API (meals
// delivered, partner kitchens, listed NGOs); nothing is invented for show.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, Bike, Building2, CalendarDays, CircleCheckBig, HandHeart, KeyRound, LayoutGrid,
  ListPlus, Map as MapIcon, MapPin, ShieldCheck, Soup, Trash2, TrendingDown, Truck, UtensilsCrossed,
} from 'lucide-react';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { publicApi } from '../../api/index.js';
import { get } from '../../api/client.js';
import { NGO_TYPE_LABEL } from '../../lib/constants.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { AreaInput, useAreas } from '../../components/domain/LocationFields.jsx';
import LeafletMap from '../../components/domain/Map.jsx';
import { Mark } from '../../components/Brand.jsx';
import { Skeleton, Tabs, cx } from '../../components/ui/index.jsx';
import LiveTicker from '../../components/domain/LiveTicker.jsx';
import Reveal from './Reveal.jsx';
import SeenCount from './SeenCount.jsx';
import { PartnerBadge } from './Partners.jsx';
import './home.css';
import girl from '../../assets/photos/girl-receiving-plate.jpg';
import boy from '../../assets/photos/boy-eating.jpg';
import handover from '../../assets/photos/plate-handover.jpg';
import packing from '../../assets/photos/packing-donation.jpg';
import tins from '../../assets/photos/packing-tins.jpg';
import community from '../../assets/photos/community-handover.jpg';

const WRAP = 'mx-auto max-w-[82rem] px-4 sm:px-8';
const H2 = 'text-[clamp(2.1rem,4.4vw,3.6rem)] font-extrabold leading-[1.06]';

/** A hand-drawn stroke under a word. */
function Scribble({ className }) {
  return (
    <svg className={cx('pointer-events-none absolute left-0 w-full', className)} viewBox="0 0 300 18" preserveAspectRatio="none" aria-hidden>
      <path d="M5 12C62 6 168 3 295 11" fill="none" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}

// ---------------------------------------------------------------- hero

// What the platform promises, in three words each (true by design, not numbers)
const TRUST = [
  [ShieldCheck, 'Licensed kitchens only'],
  [HandHeart, 'Verified NGOs'],
];

function Hero() {
  const t = useT();
  return (
    <section className="relative isolate overflow-hidden" aria-labelledby="hero-title">
      <svg className="fill-green-soft absolute inset-0 -z-10 size-full" viewBox="0 0 1821 780" preserveAspectRatio="none" aria-hidden>
        <path d="M1821 4C1668 205 1520 222 1345 288C1150 378 1090 640 905 780H1500C1558 630 1660 530 1821 488Z" />
        <path d="M0 418C132 478 205 625 238 780H0Z" />
      </svg>
      {/* slow drifting light behind the hero (still when motion is reduced) */}
      <span className="glow glow-green -top-40 -left-32 size-[34rem]" aria-hidden />
      <span className="glow glow-clay top-24 right-[8%] size-[26rem]" aria-hidden />
      <span className="glow glow-leaf -bottom-40 left-[38%] size-[24rem]" aria-hidden />
      <span className="dot-grid" aria-hidden />

      <div className={`${WRAP} grid items-center gap-y-12 pt-10 pb-16 lg:min-h-[min(44rem,calc(100svh-4.5rem))] lg:grid-cols-[1.18fr_0.82fr] lg:gap-x-6 lg:py-10`}>
        <div className="page-enter min-w-0 lg:pl-6">
          <p className="eyebrow mb-9"><span className="live-dot" aria-hidden />{t('Live in Islamabad and Rawalpindi')}</p>
          <h1 id="hero-title" className="relative text-[clamp(2.7rem,min(5.9vw,11.5vh),6rem)] font-extrabold leading-[1.04] !tracking-[-0.04em] max-sm:text-[clamp(2.45rem,11.4vw,3.4rem)]">
            <svg className="text-leaf absolute -top-8 -left-1 size-11 lg:-top-7 lg:-left-11 lg:size-12" viewBox="0 0 56 56" aria-hidden>
              <g stroke="currentColor" strokeWidth="6" strokeLinecap="round"><path d="M36 6l6 16" /><path d="M10 22l21 12" /><path d="M8 47l19-1" /></g>
            </svg>
            <span className="block lg:whitespace-nowrap">{t('Food should')}</span>{' '}
            <span className="block lg:whitespace-nowrap">
              {t('feed')} <span className="text-green relative inline-block">{t('people')}<Scribble className="text-leaf -bottom-[0.02em] h-[0.17em]" /></span>,
            </span>{' '}
            <span className="block lg:whitespace-nowrap">{t('not go to waste.')}</span>
          </h1>
          <p className="text-ink-soft mt-7 max-w-[47ch] text-lg sm:text-xl">{t('We bring restaurants, caterers, NGOs and Food Riders together to get surplus food where it belongs: on people’s tables.')}</p>
          <div className="mt-8 flex flex-col gap-3 min-[460px]:flex-row">
            <Link to="/register" className="btn btn-primary btn-lg">{t('Join the movement')} <ArrowRight size={19} aria-hidden /></Link>
            <Link to="/partners" className="btn btn-quiet btn-lg">{t('Meet our partners')}</Link>
          </div>
          <p className="text-green mt-5 font-semibold">{t('Every meal matters. Every contribution counts.')}</p>
          <ul className="border-line text-ink-soft mt-7 flex border-t pt-6 flex-wrap gap-x-6 gap-y-3 text-[0.93rem] font-medium">
            {TRUST.map(([Icon, label]) => (
              <li key={label} className="inline-flex items-center gap-2"><span className="icon-chip sm" data-tone="green" aria-hidden><Icon size={16} /></span>{t(label)}</li>
            ))}
          </ul>
        </div>

        <div className="relative mx-auto aspect-[559/672] w-full max-w-md lg:mr-0 lg:max-w-[min(34rem,calc((100svh-10rem)*0.83))]">
          <figure className="settle crop-arch absolute right-0 bottom-0 h-[63%] w-[80%] shadow-[var(--shadow-lift)]">
            <img src={girl} alt={t('A smiling girl receiving a plate of food from a volunteer at a community meal')} className="!object-[66%_50%]" />
          </figure>
          <figure className="settle crop-plate absolute top-0 left-0 aspect-square w-[58%] ring-[10px] ring-[var(--color-cream)]" style={{ animationDelay: '130ms' }}>
            <img src={boy} alt={t('A boy enjoying a spoonful of food')} className="!object-[50%_30%]" />
          </figure>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- live counters

/** Three live numbers under the hero. Hidden if the server cannot be reached. */
function Counters({ restaurants, ngos }) {
  const t = useT();
  if (restaurants.error && ngos.error) return null;
  const loading = restaurants.loading || ngos.loading;
  const items = [
    [Soup, 'Meals delivered to NGOs', restaurants.data?.totalServingsRescued, 'green'],
    [UtensilsCrossed, 'Partner restaurants and marquees', restaurants.data?.count, 'clay'],
    [HandHeart, 'NGOs you can contact', ngos.data?.count, 'green'],
  ];
  return (
    <section className={`${WRAP} pt-10 pb-8 lg:pt-12`} aria-label={t('FoodRescue in numbers')}>
      <dl className="stagger grid gap-4 sm:grid-cols-3">
        {items.map(([Icon, label, value, tone]) => (
          <div key={label} className="panel stat-tile lift flex items-center gap-4 px-6 py-6" data-tone={tone}>
            <span className="icon-chip !size-13 !rounded-2xl" data-tone={tone} aria-hidden><Icon size={24} /></span>
            {/* the number reads first on screen, the label first for screen readers */}
            <div className="flex min-w-0 flex-col-reverse">
              <dt className="text-ink-soft mt-1.5 text-sm font-medium">{t(label)}</dt>
              <dd className="font-display text-[2.2rem] leading-none font-extrabold tracking-[-0.03em] tabular-nums">
                {loading ? <Skeleton className="h-8 w-24" /> : <SeenCount value={value ?? '–'} duration={1400} />}
              </dd>
            </div>
          </div>
        ))}
      </dl>
    </section>
  );
}

// ---------------------------------------------------------------- the problem

function GuessPicture() {
  const days = [[78, 62], [92, 55], [70, 66], [88, 49]];
  return (
    <div className="flex h-24 items-end gap-2.5" aria-hidden>
      {days.map(([cooked, eaten], i) => (
        <div key={i} className="flex h-full flex-1 items-end gap-1">
          <span className="grow-bar bg-sand-deep flex-1 rounded-t-md" style={{ height: `${cooked}%` }} />
          <span className="grow-bar bg-green flex-1 rounded-t-md" style={{ height: `${eaten}%`, animationDelay: `${i * 90}ms` }} />
        </div>
      ))}
      <div className="border-clay text-clay-ink font-display grid h-[84%] flex-1 place-items-center rounded-md border-2 border-dashed text-2xl font-extrabold">?</div>
    </div>
  );
}

function GuestsPicture() {
  return (
    <div className="mx-auto grid h-24 w-full max-w-[12.5rem] grid-cols-8 content-center gap-2" aria-hidden>
      {Array.from({ length: 32 }, (_, i) => (
        <span key={i} className={cx('aspect-square rounded-full', i < 19 ? 'bg-leaf' : 'guest-empty border-2 border-dashed border-white/55')} style={i < 19 ? undefined : { animationDelay: `${(i - 19) * 120}ms` }} />
      ))}
    </div>
  );
}

function ClockPicture() {
  return (
    <svg className="mx-auto h-24" viewBox="0 0 120 120" aria-hidden>
      <circle cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeOpacity="0.16" strokeWidth="11" />
      <circle className="clock-ring" cx="60" cy="60" r="50" fill="none" stroke="currentColor" strokeWidth="11" strokeLinecap="round" strokeDasharray="314" strokeDashoffset="95" transform="rotate(-90 60 60)" />
      <path className="clock-hand" d="M60 60V28" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
      <circle cx="60" cy="60" r="6" fill="currentColor" />
    </svg>
  );
}

function Key({ swatch, children }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cx('size-2.5 rounded-full', swatch)} aria-hidden />{children}</span>;
}

function Problem() {
  const t = useT();
  const causes = [
    {
      title: 'Cooking for a guess',
      body: 'A restaurant decides each morning how much to cook, before a single customer walks in.',
      card: 'bg-[var(--color-surface)] text-ink', heading: 'text-green',
      picture: <GuessPicture />,
      legend: <><Key swatch="bg-sand-deep">{t('Cooked')}</Key><Key swatch="bg-green">{t('Eaten')}</Key></>,
    },
    {
      title: 'Guests who never arrive',
      body: 'A wedding is catered per head. When fewer people come, whole trays are left.',
      card: 'bg-white/[0.08] text-white ring-1 ring-white/15', heading: 'text-white',
      picture: <GuestsPicture />,
      legend: <><Key swatch="bg-leaf">{t('Came')}</Key><Key swatch="border border-dashed border-white">{t('Stayed away')}</Key></>,
    },
    {
      title: 'A clock that keeps running',
      body: 'Cooked food is safe for hours, not days. Finding someone who can use it, and a way to carry it, has to happen fast.',
      card: 'on-clay', heading: '',
      picture: <ClockPicture />,
      legend: <span>{t('Safe time running out')}</span>,
    },
  ];
  return (
    <section className="px-2 sm:px-4" aria-labelledby="problem-title">
      <Reveal className="band rounded-[2rem] sm:rounded-[2.5rem]">
        <div className="mx-auto max-w-[74rem] px-4 py-12 sm:px-8 lg:py-14">
          <div className="mx-auto max-w-3xl text-center">
            <h2 id="problem-title" className="text-[clamp(2rem,3.6vw,3rem)] font-extrabold leading-[1.18]">
              {t('Good food is')} <span className="text-clay relative inline-block whitespace-nowrap">{t('thrown away')}<Scribble className="text-leaf -bottom-1.5 h-3" /></span> {t('while people nearby go without.')}
            </h2>
            <p className="band-soft-text mx-auto mt-5 max-w-[58ch] text-lg">{t('It is rarely carelessness. Surplus happens for ordinary reasons, and the time to do something about it is short.')}</p>
          </div>

          <ul className="mt-9 grid gap-4 lg:grid-cols-3">
            {causes.map((c) => (
              <li key={c.title} className={cx('lift flex flex-col rounded-[var(--radius-xl)] p-6', c.card)}>
                {c.picture}
                <p className="mt-2.5 flex min-h-4 flex-wrap justify-center gap-x-4 text-xs font-semibold">{c.legend}</p>
                <h3 className={cx('mt-4 text-xl font-extrabold', c.heading)}>{t(c.title)}</h3>
                <p className="mt-1.5 text-[0.98rem]">{t(c.body)}</p>
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </section>
  );
}

// ---------------------------------------------------------------- how it works: 3 steps

const STEPS = [
  [ListPlus, 'A restaurant lists its extra food', 'What it is, how many servings, and until when it is safe to eat. It takes a minute.'],
  [HandHeart, 'A nearby NGO accepts it', 'Matching offers the food to an NGO that needs it, close enough to reach it while it is fresh.'],
  [Bike, 'A Food Rider delivers it', 'The rider shows a pickup code at the kitchen and receives a delivery code at the NGO. Both sides confirm the count.'],
];

function HowItWorks() {
  const t = useT();
  return (
    <section id="how-it-works" className="bg-sand scroll-mt-16" aria-labelledby="how-title">
      <div className={`${WRAP} section-y`}>
        <Reveal className="mx-auto max-w-2xl text-center">
          <p className="kicker center">{t('Three steps')}</p>
          <h2 id="how-title" className={`${H2} mt-2`}>{t('How it')} <span className="text-green relative inline-block">{t('works')}<Scribble className="text-leaf -bottom-2 h-4" /></span></h2>
          <p className="text-ink-soft mt-5 text-lg">{t('Every batch of food follows the same trail, and each step is recorded.')}</p>
        </Reveal>
        <div className="relative mt-14">
        {/* the dashed trail that links the three steps on wide screens */}
        <span className="border-green/30 pointer-events-none absolute top-[1.2rem] right-[16.5%] left-[16.5%] hidden border-t-2 border-dashed lg:block" aria-hidden />
        <Reveal as="ol" stagger className="relative grid gap-5 lg:grid-cols-3">
          {STEPS.map(([Icon, title, body], i) => (
            <li key={title} className="relative flex flex-col lg:items-stretch">
              {/* the numbered dot sits on the dashed trail on wide screens */}
              <span className="step-dot mb-4 hidden self-center lg:grid" data-step={i + 1} aria-hidden>{i + 1}</span>
              <div className="panel panel-link relative flex flex-1 flex-col p-7 sm:p-8">
              <div className="flex items-center justify-between">
                <span className={cx('grid size-14 place-items-center rounded-2xl', i === 2 ? 'on-clay' : i === 1 ? 'bg-green-soft text-green' : 'band')} aria-hidden><Icon size={26} /></span>
                <span className="font-display text-ink-soft text-5xl leading-none font-extrabold opacity-30 lg:hidden" aria-hidden>{i + 1}</span>
              </div>
              <h3 className="mt-7 text-2xl font-extrabold">{t(title)}</h3>
              <p className="text-ink-soft mt-2">{t(body)}</p>
              {i === 2 && (
                <p className="bg-green-soft text-green-deep mt-5 inline-flex items-center gap-2 self-start rounded-full px-3 py-1.5 text-sm font-semibold">
                  <KeyRound size={15} aria-hidden />{t('Only coded deliveries count as rescued')}
                </p>
              )}
              </div>
            </li>
          ))}
        </Reveal>
        </div>
        <div className="mt-10 text-center">
          <Link to="/register" className="btn btn-primary btn-lg">{t('Take part')} <ArrowRight size={18} aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- two tracks

const TRACKS = [
  {
    name: 'Prevent', who: 'For restaurants', line: 'Cook closer to what people will eat.', icon: TrendingDown,
    points: ['A forecast for each dish, from sales on the same weekday', 'A warning when the day’s plan is well above it', 'A record of food that was never over-cooked'],
    cta: 'Register a restaurant', to: '/register?as=RESTAURANT',
    card: 'bg-green-soft text-ink', who_: 'text-green', title: 'text-green-deep', badge: 'band', rule: 'divide-green/15 border-green/15', tick: 'text-green', button: 'btn-primary',
  },
  {
    name: 'Rescue', who: 'For every licensed donor', line: 'Move extra food while it is still safe.', icon: Truck,
    points: ['Food is listed with its safe-until time', 'Matching weighs freshness, distance, need and fairness', 'A code confirms every pickup and every delivery'],
    cta: 'Join as a donor', to: '/register',
    card: 'band', who_: 'band-soft-text', title: 'text-white', badge: 'on-clay', rule: 'divide-white/15 border-white/15', tick: 'text-leaf', button: 'btn-accent',
  },
];

function Ecosystem() {
  const t = useT();
  return (
    <section aria-labelledby="eco-title">
      <div className={`${WRAP} section-y`}>
        <Reveal as="h2" id="eco-title" className={`${H2} mx-auto max-w-[20ch] text-center`}>{t('One platform, two ways to keep food out of the bin.')}</Reveal>
        <Reveal stagger className="mt-12 grid gap-6 lg:grid-cols-2">
          {TRACKS.map((tr) => (
            <article key={tr.name} className={cx('lift flex flex-col rounded-[2.25rem] p-6 sm:p-10', tr.card)}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className={cx('font-bold', tr.who_)}>{t(tr.who)}</p>
                  <h3 className={cx('mt-1 text-5xl font-extrabold sm:text-6xl', tr.title)}>{t(tr.name)}</h3>
                </div>
                <span className={cx('grid size-14 shrink-0 place-items-center rounded-full sm:size-20', tr.badge)} aria-hidden><tr.icon className="size-7 sm:size-9" /></span>
              </div>
              <p className="font-display mt-3 text-2xl font-bold">{t(tr.line)}</p>
              <ul className={cx('mt-7 divide-y border-y', tr.rule)}>
                {tr.points.map((p) => (
                  <li key={p} className="flex gap-3 py-3.5"><CircleCheckBig size={20} className={cx('mt-0.5 shrink-0', tr.tick)} aria-hidden />{t(p)}</li>
                ))}
              </ul>
              <div className="mt-auto pt-7">
                <Link to={tr.to} className={cx('btn', tr.button)}>{t(tr.cta)} <ArrowRight size={17} aria-hidden /></Link>
              </div>
            </article>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- partner kitchens: grid or map

/**
 * Proud partners. The grid shows businesses that chose to be listed on the Partners page;
 * the map shows every verified kitchen at area level (about 1 km), as the NGO directory does.
 */
function PartnerKitchens({ restaurants }) {
  const t = useT();
  const [view, setView] = useState('grid');
  const partners = useApi(() => get('/public/partners'), []);
  const listed = partners.data?.partners ?? [];
  const kitchens = restaurants.data?.restaurants ?? [];
  if (!listed.length && !kitchens.length) return null;

  const markers = kitchens
    .filter((r) => r.latitude != null && r.longitude != null)
    .map((r) => ({ lat: r.latitude, lng: r.longitude, label: `${r.name} · ${r.area}`, kind: 'pickup' }));

  return (
    <section aria-labelledby="partners-title">
      <div className={`${WRAP} section-y`}>
        <Reveal className="flex flex-wrap items-end justify-between gap-6">
          <div className="max-w-2xl">
            <p className="kicker">{t('Proud food rescue partners')}</p>
            <h2 id="partners-title" className={`${H2} mt-2`}>{t('These kitchens share their extra meals with people in need.')}</h2>
          </div>
          <Tabs label={t('Show partners as')} value={view} onChange={setView} options={[['grid', <><LayoutGrid size={15} aria-hidden />{t('Cards')}</>], ['map', <><MapIcon size={15} aria-hidden />{t('Map')}</>]]} />
        </Reveal>

        {view === 'map' ? (
          <div className="panel fade-in mt-10 overflow-hidden p-0">
            <LeafletMap markers={markers} height={460} label={t('Map of partner restaurants and marquees')} />
            <p className="text-ink-soft border-line border-t px-5 py-3 text-sm">{t('Pins show the area of each kitchen, not its exact address.')}</p>
          </div>
        ) : listed.length > 0 ? (
          <Reveal as="ul" stagger className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {listed.slice(0, 8).map((p) => (
              <li key={p.id}>
                <Link to="/partners" className="panel panel-pad ribbon flex h-full flex-col" data-badge={p.badge || undefined}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="icon-chip !size-11" data-tone={p.type === 'MARQUEE_CATERER' ? 'clay' : 'green'} aria-hidden>{p.type === 'MARQUEE_CATERER' ? <CalendarDays size={20} /> : <UtensilsCrossed size={20} />}</span>
                    {p.badge && <PartnerBadge badge={p.badge} small />}
                  </div>
                  <p className="font-display mt-4 text-lg leading-snug font-bold">{p.name}</p>
                  <p className="text-ink-soft text-sm">{p.area}, {t(p.city)}</p>
                  <p className="mt-auto pt-4 text-sm"><span className="font-display text-green text-xl font-extrabold tabular-nums"><SeenCount value={p.servingsDonated} /></span> {t('meals given')}</p>
                </Link>
              </li>
            ))}
          </Reveal>
        ) : (
          // Nobody has opted in to the Partners page yet: show the names of verified kitchens
          <Reveal as="ul" className="mt-10 flex flex-wrap gap-2">
            {kitchens.slice(0, 24).map((r) => (
              <li key={r.id} className="bg-sand rounded-full px-4 py-2 text-[0.93rem]">
                <span className="font-semibold">{r.name}</span> <span className="text-ink-soft">· {r.area}</span>
              </li>
            ))}
          </Reveal>
        )}

        <div className="mt-8 flex flex-wrap items-center gap-4">
          <Link to="/partners" className="btn btn-quiet">{t('See all partners')} <ArrowRight size={17} aria-hidden /></Link>
          <Link to="/register?as=RESTAURANT" className="link">{t('Your restaurant could be here')}</Link>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- community: join as…

const PEOPLE = [
  { id: 'RESTAURANT', icon: UtensilsCrossed, title: 'Restaurants', photo: handover, alt: 'A plate of rice being passed from one pair of hands to another', body: 'Licensed desi restaurants and bakeries plan with a demand forecast, then list whatever is still left at the end of the day.', cta: 'Register a restaurant', colour: 'bg-green-soft text-ink', position: '55% 50%' },
  { id: 'MARQUEE_CATERER', icon: CalendarDays, title: 'Marquees and caterers', photo: packing, alt: 'People labelling a box of packed food for donation', body: 'Plan each event, then confirm what was left. Each extra dish becomes a listing for NGOs nearby.', cta: 'Register your venue', colour: 'band', position: '42% 50%' },
  { id: 'NGO', icon: HandHeart, title: 'NGOs', photo: community, alt: 'A volunteer handing a food parcel to an older woman while others stand beside her', body: 'Food kitchens, shelters, orphanages and old-age homes ask for what they can serve, accept offers and approve the Food Riders who work for them.', cta: 'Register an NGO', colour: 'bg-clay-soft text-ink', position: '50% 35%' },
  { id: 'RIDER', icon: Bike, title: 'Food Riders', photo: tins, alt: 'Volunteers packing food into a cardboard box', body: 'Ride a motorbike, car or pickup. Once our team has checked your documents, apply to up to three NGOs; they pay you per ride.', cta: 'Become a Food Rider', colour: 'on-clay', position: '50% 50%' },
];

/** Four panels; the one you point at, focus or tap opens up. All are open on small screens. */
function Community() {
  const t = useT();
  const [active, setActive] = useState(2);
  return (
    <section id="community" className="scroll-mt-16" aria-labelledby="community-title">
      <div className={`${WRAP} section-y`}>
        <Reveal as="h2" id="community-title" className={`${H2} max-w-[17ch]`}>{t('Our community runs on four kinds of people.')}</Reveal>
        <Reveal as="ul" className="mt-12 grid gap-4 sm:grid-cols-2 lg:flex lg:h-[37rem]">
          {PEOPLE.map((p, i) => {
            const open = active === i;
            const Icon = p.icon;
            return (
              <li key={p.id} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} className={cx('panel-grow group flex min-w-0 flex-col overflow-hidden rounded-[2rem]', p.colour)} style={{ '--grow': open ? 2.7 : 1 }}>
                <div className="relative h-56 lg:h-auto lg:min-h-0 lg:flex-1">
                  <img src={p.photo} alt={t(p.alt)} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-[1.04]" style={{ objectPosition: p.position }} />
                </div>
                <div className="p-5 sm:p-6">
                  <h3 className="text-xl font-extrabold">
                    <button type="button" className={cx('flex w-full cursor-pointer items-center gap-3 text-start', !open && 'lg:flex-col lg:items-start lg:text-lg')} aria-expanded={open} onClick={() => setActive(i)}>
                      <span className="chip-icon size-12 shrink-0" aria-hidden><Icon size={22} /></span>
                      <span className="min-w-0 leading-tight">{t(p.title)}</span>
                    </button>
                  </h3>
                  <div className={cx('panel-body', open && 'is-open')}>
                    <div>
                      <p className="mt-4 max-w-[48ch]">{t(p.body)}</p>
                      <Link to={`/register?as=${p.id}`} className="text-green-deep mt-4 mb-1 inline-flex items-center gap-2 rounded-full bg-[var(--color-surface)] px-5 py-2.5 text-sm font-bold transition-transform hover:-translate-y-0.5">{t(p.cta)} <ArrowUpRight size={17} aria-hidden /></Link>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- outcomes

function Outcomes() {
  const t = useT();
  const measures = [
    [CircleCheckBig, 'Rescued', 'Servings delivered and confirmed with the NGO’s code. Nothing else counts.', 'band'],
    [ShieldCheck, 'Prevented', 'Food a restaurant chose not to over-cook after a forecast warning. It is self-reported, and shown as an indicator.', 'on-clay lg:mt-14'],
    [Trash2, 'Lost', 'Food that expired unclaimed or never arrived. We show it too, so the picture stays honest.', 'bg-sand-deep text-ink lg:mt-28'],
  ];
  return (
    <section aria-labelledby="impact-title">
      <div className={`${WRAP} section-y`}>
        <Reveal className="max-w-2xl">
          <h2 id="impact-title" className={H2}>{t('Outcomes we can stand behind.')}</h2>
          <p className="text-ink-soft mt-5 text-lg">{t('Donors, NGOs and administrators see three numbers, worked out from the record of what actually happened.')}</p>
        </Reveal>
        <Reveal as="dl" stagger className="mt-12 grid items-start gap-5 lg:grid-cols-3">
          {measures.map(([Icon, name, body, colour]) => (
            <div key={name} className={cx('lift flex min-h-[19rem] flex-col justify-between gap-8 rounded-[2.25rem] p-8', colour)}>
              <dt className="font-display flex flex-1 flex-col justify-between gap-10 text-[clamp(2.4rem,4vw,3.4rem)] leading-none font-extrabold tracking-[-0.04em]">
                <Icon size={46} strokeWidth={1.6} aria-hidden />
                {t(name)}
              </dt>
              <dd className="-mt-5 max-w-[38ch] text-lg">{t(body)}</dd>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- directory

function Discovery({ ngos }) {
  const t = useT();
  const areas = useAreas();
  const [area, setArea] = useState('');
  const navigate = useNavigate();
  return (
    <section className="px-2 sm:px-4" aria-labelledby="discover-title">
      <Reveal className="bg-sand rounded-[2rem] sm:rounded-[2.75rem]">
        <div className={`${WRAP} section-y grid gap-10 lg:grid-cols-2 lg:gap-20`}>
          <div className="self-center">
            <span className="on-clay mb-6 grid size-16 place-items-center rounded-2xl" aria-hidden><MapPin size={30} /></span>
            <h2 id="discover-title" className={H2}>{t('Have food at home? Go straight to an NGO.')}</h2>
            <p className="text-ink-soft mt-5 max-w-[50ch] text-lg">{t('Only licensed food businesses donate through FoodRescue. Households can use the public directory to find a nearby NGO and contact it directly.')}</p>
            <form className="mt-8 flex max-w-lg flex-col gap-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); navigate(area ? `/ngos?area=${encodeURIComponent(area)}` : '/ngos'); }}>
              <div className="flex-1 [&_.input]:!min-h-[3rem] [&_.input]:!rounded-full [&_.input]:!px-5"><AreaInput areas={areas} value={area} onChange={setArea} aria-label={t('Your area')} /></div>
              <button type="submit" className="btn btn-primary">{t('Find an NGO')}</button>
            </form>
          </div>
          <div className="self-center">
            {ngos.data?.ngos.length > 0 ? (
              <>
                <ul className="stagger space-y-3">
                  {ngos.data.ngos.slice(0, 4).map((n, i) => (
                    <li key={n.id}>
                      <Link to={`/ngos?area=${encodeURIComponent(n.area)}`} className={cx('panel group flex items-center gap-4 px-5 py-4', i % 2 === 1 && 'lg:ml-8')}>
                        <span className="bg-green-soft text-green grid size-12 shrink-0 place-items-center rounded-full" aria-hidden><Soup size={21} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{n.name}</span>
                          <span className="text-ink-soft text-sm">{t(NGO_TYPE_LABEL[n.ngoType] ?? 'NGO')} · {n.area}</span>
                        </span>
                        <ArrowUpRight size={19} className="text-ink-soft transition-colors group-hover:text-clay-ink" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link to="/ngos" className="link mt-5 inline-block">{t('See all {n} listed NGOs', { n: ngos.data.count })}</Link>
              </>
            ) : (
              <div className="panel p-8">
                <p className="font-display text-xl font-bold">{ngos.loading ? t('Loading the directory…') : ngos.error ? t('The directory is not reachable right now.') : t('No NGOs are listed yet.')}</p>
                <p className="text-ink-soft mt-2">{t('NGOs appear here once they are verified and choose to be listed.')}</p>
                {ngos.error && <button type="button" className="btn btn-quiet btn-sm mt-4" onClick={ngos.reload}>{t('Try again')}</button>}
              </div>
            )}
          </div>
        </div>
      </Reveal>
    </section>
  );
}

// ---------------------------------------------------------------- closing: one door per role

const ROLES = [
  ['RESTAURANT', UtensilsCrossed, 'Restaurant'],
  ['MARQUEE_CATERER', Building2, 'Marquee or caterer'],
  ['NGO', HandHeart, 'NGO'],
  ['RIDER', Bike, 'Food Rider'],
];

function Closing() {
  const t = useT();
  return (
    <section className="section-y px-2 sm:px-4" aria-labelledby="closing-title">
      <Reveal className="hero-banner relative isolate overflow-hidden !rounded-[2rem] px-5 py-16 text-center sm:!rounded-[2.75rem] sm:px-12 lg:py-24">
        <span className="hero-dots" aria-hidden />
        <Mark light height={360} className="pointer-events-none absolute -right-28 -bottom-24 -z-10 opacity-[0.08]" />
        <Mark light height={260} className="pointer-events-none absolute -top-14 -left-24 -z-10 -rotate-12 opacity-[0.06]" />
        <h2 id="closing-title" className="mx-auto max-w-[17ch] text-[clamp(2.4rem,5.8vw,4.8rem)] font-extrabold leading-[1.1]">{t('There’s a place for')} <span className="text-clay relative inline-block">{t('everyone')}<Scribble className="text-leaf -bottom-2 h-4" /></span> {t('in this effort.')}</h2>
        <p className="band-soft-text mx-auto mt-5 max-w-[46ch] text-lg">{t('Choose how you want to help. Sign-up takes a few minutes, and our team checks every account.')}</p>
        <ul className="mx-auto mt-12 grid max-w-3xl grid-cols-2 gap-3 md:grid-cols-4">
          {ROLES.map(([id, Icon, title]) => (
            <li key={id}>
              <Link to={`/register?as=${id}`} className="join-tile relative flex h-full flex-col items-center gap-3 rounded-3xl bg-white/[0.08] px-3 py-6 font-semibold ring-1 ring-white/15 backdrop-blur-sm">
                <ArrowUpRight size={16} className="join-arrow absolute top-3 right-3 opacity-60" aria-hidden />
                <span className="chip-icon size-13" aria-hidden><Icon size={23} /></span>
                <span>{t('Join as')}<br />{t(title)}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link to="/register" className="btn btn-accent btn-lg">{t('Join the movement')} <ArrowRight size={18} aria-hidden /></Link>
          <Link to="/login" className="btn btn-lg !border-white/50 !text-white hover:!bg-white/10">{t('Log in')}</Link>
        </div>
      </Reveal>
    </section>
  );
}

export default function Home() {
  useTitle('');
  // Loaded once here: the counters, the partner map and the NGO preview share them
  const restaurants = useApi(() => publicApi.restaurants(), []);
  const ngos = useApi(() => publicApi.ngos(), []);
  return (
    <>
      <Hero />
      <Counters restaurants={restaurants} ngos={ngos} />
      {/* Recent rescues in their own band under the numbers (hidden when nothing is recent) */}
      <div className={`${WRAP} pb-6`}><LiveTicker title="Recent rescues" /></div>
      <Problem />
      <HowItWorks />
      <Ecosystem />
      <PartnerKitchens restaurants={restaurants} />
      <Community />
      <Outcomes />
      <Discovery ngos={ngos} />
      <Closing />
    </>
  );
}
