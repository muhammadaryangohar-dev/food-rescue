// Public landing page. The only numbers shown are live ones from the public API (meals
// delivered, partner kitchens, listed NGOs); nothing is invented for show.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, Bike, Building2, CalendarDays, CircleCheckBig, Clock3, HandHeart, Heart, KeyRound, Leaf,
  ListPlus, MapPin, MousePointerClick, ShieldCheck, Soup, Trash2, TrendingDown, Truck, UtensilsCrossed, Users,
} from 'lucide-react';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { publicApi } from '../../api/index.js';
import { get } from '../../api/client.js';
import { NGO_TYPE_LABEL } from '../../lib/constants.js';
import { useT } from '../../context/PreferencesContext.jsx';
import { AreaInput, useAreas } from '../../components/domain/LocationFields.jsx';
import { Skeleton, cx } from '../../components/ui/index.jsx';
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
    <section className="relative isolate flex flex-col overflow-hidden bg-[var(--color-surface)] pt-[4.5rem] lg:h-svh" aria-labelledby="hero-title">
      <svg className="fill-green-soft absolute inset-0 -z-10 size-full" viewBox="0 0 1821 780" preserveAspectRatio="none" aria-hidden>
        <path d="M1821 4C1668 205 1520 222 1345 288C1150 378 1090 640 905 780H1500C1558 630 1660 530 1821 488Z" />
        <path d="M0 418C132 478 205 625 238 780H0Z" />
      </svg>

      <div className={`${WRAP} grid min-h-0 w-full flex-1 gap-y-10 pt-10 lg:grid-cols-[1fr_auto] lg:gap-x-10 lg:pt-8`}>
        <div className="page-enter flex min-w-0 flex-col lg:pb-9">
          <div className="my-auto">
          <p className="text-clay-ink mb-4 text-[1.1rem] leading-none font-semibold lg:mb-[clamp(0.9rem,2.6vh,1.4rem)]">{t('Live in Islamabad and Rawalpindi')}</p>
          <h1 id="hero-title" className="relative text-[clamp(2.7rem,min(5.9vw,10.5vh),6rem)] font-extrabold leading-[1.04] !tracking-[-0.04em] max-sm:text-[clamp(2.45rem,11.4vw,3.4rem)]">
            <span className="block lg:whitespace-nowrap">
              <span className="relative inline-block">{t('Food should')}
                <svg className="text-leaf absolute -top-5 -right-11 size-9 -scale-x-100 lg:-top-6 lg:-right-14 lg:size-11" viewBox="0 0 56 56" aria-hidden>
                  <g stroke="currentColor" strokeWidth="6" strokeLinecap="round"><path d="M36 6l6 16" /><path d="M10 22l21 12" /><path d="M8 47l19-1" /></g>
                </svg>
              </span>
            </span>{' '}
            <span className="block lg:whitespace-nowrap">
              {t('feed')} <span className="text-green relative inline-block">{t('people')}<Scribble className="text-leaf -bottom-[0.02em] h-[0.17em]" /></span>,
            </span>{' '}
            <span className="block lg:whitespace-nowrap">{t('not go to waste.')}</span>
          </h1>
          <p className="text-ink-soft mt-[clamp(1rem,3vh,1.75rem)] max-w-[47ch] text-lg sm:text-xl">{t('We bring restaurants, caterers, NGOs and Food Riders together to get surplus food where it belongs: on people’s tables.')}</p>
          <div className="hero-actions mt-[clamp(1.25rem,3.6vh,2rem)] flex flex-col gap-3 min-[460px]:flex-row">
            <Link to="/register" className="btn btn-pill btn-primary btn-lg">{t('Join the movement')} <ArrowRight size={19} aria-hidden /></Link>
            <Link to="/partners" className="btn btn-pill btn-quiet btn-lg">{t('Meet our partners')}</Link>
          </div>
          </div>
          <ul className="border-line text-ink-soft mt-8 flex flex-wrap gap-x-8 gap-y-2 border-t pt-5 text-[0.95rem] font-medium lg:mt-4 lg:max-w-[40rem]">
            {TRUST.map(([Icon, label]) => (
              <li key={label} className="inline-flex items-center gap-2"><Icon size={18} className="text-green" aria-hidden />{t(label)}</li>
            ))}
          </ul>
        </div>

        {/* the photos sit on the bottom edge of the hero; same shapes and proportions as before */}
        <div className="mx-auto w-full max-w-md self-end lg:mx-0 lg:max-w-none lg:w-[min(calc((100svh-7rem)*0.83),40vw)]">
          <div className="relative aspect-[559/672] w-full">
            <figure className="settle crop-arch absolute right-0 bottom-0 h-[63%] w-[80%] !rounded-b-none shadow-[var(--shadow-lift)]">
              <img src={girl} alt={t('A smiling girl receiving a plate of food from a volunteer at a community meal')} className="!object-[66%_50%]" />
            </figure>
            <figure className="plate-float crop-plate absolute top-0 left-0 aspect-square w-[58%] ring-[10px] ring-[var(--color-cream)]">
              <img src={boy} alt={t('A boy enjoying a spoonful of food')} className="!object-[50%_30%]" />
            </figure>
          </div>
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
    ['Meals delivered to NGOs', restaurants.data?.totalServingsRescued],
    ['Partner restaurants and marquees', restaurants.data?.count],
    ['NGOs you can contact', ngos.data?.count],
  ];
  const colour = ['cn-yellow', 'cn-white', 'cn-lime'];
  return (
    <section aria-label={t('FoodRescue in numbers')} className="count-band">
      <div className={`${WRAP} py-6 lg:py-7`}>
        <h2 className="mb-5 text-center text-[clamp(1.05rem,2.6vw,1.9rem)] leading-tight font-bold sm:whitespace-nowrap">{t('Every meal matters. Every contribution counts.')}</h2>
        {/* one open line of figures: big coloured numbers split by thin lines */}
        <Reveal as="dl" stagger className="count-line">
          {items.map(([label, value], i) => (
            <div key={label} className="contents">
              {i > 0 && <span className="count-rule" aria-hidden />}
              <div className="count-item">
                {/* the number reads first on screen, the label first for screen readers */}
                <div className="flex flex-col-reverse">
                  <dt className="count-label">{t(label)}</dt>
                  <dd className={cx('count-num', colour[i])}>
                    {loading ? <Skeleton className="h-10 w-28" /> : <SeenCount value={value ?? '–'} duration={1600} />}
                  </dd>
                </div>
              </div>
            </div>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- the problem

function GuessPicture() {
  const days = [['M', 78, 62], ['T', 92, 55], ['W', 70, 66], ['T', 88, 49], ['F', 96, 58]];
  return (
    <div className="flex h-full w-full items-end justify-between gap-2.5 border-b border-current/25" aria-hidden>
      {days.map(([d, cooked, eaten], i) => (
        <div key={i} className="flex h-full flex-1 flex-col items-center justify-end">
          <div className="flex h-[calc(100%-1.1rem)] w-full items-end justify-center gap-[3px]">
            <span className="grow-bar ps-a w-full max-w-3 rounded-t-full" style={{ height: `${cooked}%`, animationDelay: `${i * 140}ms` }} />
            <span className="grow-bar ps-b w-full max-w-3 rounded-t-full" style={{ height: `${eaten}%`, animationDelay: `${i * 140 + 300}ms` }} />
          </div>
          <span className="mt-1 h-[0.9rem] text-[0.62rem] leading-[0.9rem] font-bold opacity-60">{d}</span>
        </div>
      ))}
    </div>
  );
}

function GuestsPicture() {
  return (
    <div className="mx-auto grid w-full max-w-[13.5rem] grid-cols-8 content-center gap-2" aria-hidden>
      {Array.from({ length: 32 }, (_, i) => (
        <span key={i} className={cx('aspect-square rounded-full', i < 19 ? 'ps-on guest-on' : 'guest-empty ps-off border-2 border-dashed')} style={{ animationDelay: `${(i % 8) * 110 + Math.floor(i / 8) * 160}ms` }} />
      ))}
    </div>
  );
}

function ClockPicture() {
  return (
    <svg className="mx-auto h-full" viewBox="0 0 120 120" aria-hidden>
      <circle className="ps-track" cx="60" cy="60" r="50" fill="none" strokeWidth="8" />
      <circle className="clock-ring ps-ring" cx="60" cy="60" r="50" fill="none" strokeWidth="8" strokeLinecap="round" strokeDasharray="314" strokeDashoffset="95" transform="rotate(-90 60 60)" />
      {Array.from({ length: 12 }, (_, i) => (
        <line key={i} className="ps-tick" x1="60" y1="17" x2="60" y2={i % 3 === 0 ? 24 : 21} strokeWidth={i % 3 === 0 ? 3 : 2} strokeLinecap="round" transform={`rotate(${i * 30} 60 60)`} />
      ))}
      <path className="clock-hand ps-hand" d="M60 60V30" strokeWidth="4.5" strokeLinecap="round" />
      <circle className="ps-dot" cx="60" cy="60" r="5.5" />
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
      tone: 'green',
      title: 'Cooking for a guess',
      body: 'A restaurant decides each morning how much to cook, before a single customer walks in.',
      picture: <GuessPicture />,
      legend: <><Key swatch="ps-a">{t('Cooked')}</Key><Key swatch="ps-b">{t('Eaten')}</Key></>,
    },
    {
      tone: 'clay',
      title: 'Guests who never arrive',
      body: 'A wedding is catered per head. When fewer people come, whole trays are left.',
      picture: <GuestsPicture />,
      legend: <><Key swatch="ps-on">{t('Came')}</Key><Key swatch="ps-off border border-dashed">{t('Stayed away')}</Key></>,
    },
    {
      tone: 'sun',
      title: 'A clock that keeps running',
      body: 'Cooked food is safe for hours, not days. Finding someone who can use it, and a way to carry it, has to happen fast.',
      picture: <ClockPicture />,
      legend: <Key swatch="ps-ring-key">{t('Safe time running out')}</Key>,
    },
  ];
  return (
    <section className="problem-band" aria-labelledby="problem-title">
      <Reveal>
        <div className="mx-auto max-w-[74rem] px-5 py-10 sm:px-10 lg:py-12">
          <div className="mx-auto max-w-3xl text-center">
            <h2 id="problem-title" className="text-[clamp(1.9rem,3.2vw,2.6rem)] font-extrabold leading-[1.15]">
              {t('Good food is')} <span className="text-clay relative inline-block whitespace-nowrap">{t('thrown away')}<Scribble className="text-leaf -bottom-1.5 h-3" /></span> {t('while people nearby go without.')}
            </h2>
            <p className="text-ink-soft mx-auto mt-4 max-w-[58ch] text-lg">{t('It is rarely carelessness. Surplus happens for ordinary reasons, and the time to do something about it is short.')}</p>
          </div>

          <ol className="problem-cols mt-8 grid gap-8 lg:grid-cols-[repeat(3,minmax(0,1fr))] lg:gap-6">
            {causes.map((c, i) => (
              <li key={c.title} className="problem-col" data-tone={c.tone}>
                <div className="problem-stage">
                  <div className="problem-pic">{c.picture}</div>
                  <p className="problem-legend">{c.legend}</p>
                </div>
                <h3 className="mt-4 text-[1.3rem] leading-snug font-extrabold">{t(c.title)}</h3>
                <p className="text-ink-soft mx-auto mt-1.5 max-w-[36ch] text-[0.95rem]">{t(c.body)}</p>
              </li>
            ))}
          </ol>
        </div>
      </Reveal>
    </section>
  );
}

// ---------------------------------------------------------------- how it works: 3 steps

// Each step: icon, title, text, and a few small "what you would see" chips
const STEPS = [
  [ListPlus, 'A restaurant lists its extra food', 'What it is, how many servings, and until when it is safe to eat. It takes a minute.', [[UtensilsCrossed, 'The dish'], [Soup, 'Servings'], [Clock3, 'Safe until']]],
  [HandHeart, 'A nearby NGO accepts it', 'Matching offers the food to an NGO that needs it, close enough to reach it while it is fresh.', [[MapPin, 'Closest NGO first'], [Leaf, 'Arrives fresh']]],
  [Bike, 'A Food Rider delivers it', 'The rider shows a pickup code at the kitchen and receives a delivery code at the NGO. Both sides confirm the count.', null],
];
const TRAIL = 'M165 30 C 300 30, 360 98, 500 98 C 640 98, 700 30, 835 30';

function Code({ label, digits }) {
  return (
    <div className="how-code">
      <span>{label}</span>
      <b>{digits.map((d, i) => <i key={i}>{d}</i>)}</b>
    </div>
  );
}

/** The orange parcel travels along the dotted route and the line turns solid behind it. When the whole route is solid it holds for a moment, then starts again. */
function useRouteTrail(ref) {
  useEffect(() => {
    const svg = ref.current;
    if (!svg) return undefined;
    const draw = svg.querySelector('.how-route-draw');
    const parcel = svg.querySelector('.how-parcel');
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof IntersectionObserver === 'undefined') { draw.style.strokeDashoffset = 0; return undefined; }
    let raf;
    let visible = false;
    const DURATION = 4200, HOLD = 2000;
    let cycleStart = performance.now() + 200;
    const len = () => draw.getTotalLength();
    const tick = (now) => {
      if (!visible) return;
      const total = DURATION + HOLD;
      const local = (now - cycleStart) % total;
      const k = Math.min(1, Math.max(0, local / DURATION));
      const e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2; // ease in and out
      const pt = draw.getPointAtLength(len() * e);
      draw.style.strokeDashoffset = 1 - e;
      parcel.setAttribute('cx', pt.x);
      parcel.setAttribute('cy', pt.y);
      parcel.style.opacity = local > 0 && local < DURATION ? 1 : 0;
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) { cycleStart = performance.now(); raf = requestAnimationFrame(tick); }
    }, { threshold: 0.35 });
    io.observe(svg);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [ref]);
}

function HowItWorks() {
  const t = useT();
  const route = useRef(null);
  useRouteTrail(route);
  return (
    <section id="how-it-works" className="how-section scroll-mt-16" aria-labelledby="how-title">
      <div className={`${WRAP} section-y`}>
        <Reveal className="mx-auto max-w-2xl text-center">
          <h2 id="how-title" className={`${H2} mt-2`}>{t('How it')} <span className="text-green relative inline-block">{t('works')}<Scribble className="text-leaf -bottom-2 h-4" /></span></h2>
          <p className="text-ink-soft mt-5 text-lg">{t('Every batch of food follows the same trail, and each step is recorded.')}</p>
        </Reveal>

        <Reveal className="how-trail mt-14">
          {/* the route the food takes: drawn once when it scrolls into view, with a small parcel travelling along it */}
          <svg ref={route} className="how-route" viewBox="0 0 1000 128" preserveAspectRatio="none" aria-hidden>
            <path d={TRAIL} className="how-route-base" vectorEffect="non-scaling-stroke" />
            <path d={TRAIL} className="how-route-draw" pathLength="1" />
            <circle r="7" className="how-parcel" cx="165" cy="30" />
          </svg>
          <ol className="how-steps">
            {STEPS.map(([Icon, title, body, chips], i) => (
              <li key={title} className="how-step" style={{ '--i': i }}>
                <span className="how-node" aria-hidden>
                  <Icon size={26} strokeWidth={1.9} />
                  <em>{String(i + 1).padStart(2, '0')}</em>
                </span>
                <div className="how-body">
                  <h3 className="text-[1.45rem] leading-tight font-extrabold">{t(title)}</h3>
                  <p className="text-ink-soft mt-2.5 max-w-[34ch]">{t(body)}</p>
                  {chips && (
                    <ul className="how-chips">
                      {chips.map(([C, label]) => <li key={label}><C size={14} aria-hidden />{t(label)}</li>)}
                    </ul>
                  )}
                  {i === 2 && (
                    <>
                      <div className="how-codes" aria-hidden>
                        <Code label={t('Pickup code')} digits={['4', '8', '2', '1']} />
                        <ArrowRight size={16} className="text-ink-soft shrink-0" />
                        <Code label={t('Delivery code')} digits={['7', '3', '9', '0']} />
                      </div>
                      <p className="how-seal"><KeyRound size={15} aria-hidden />{t('Only coded deliveries count as rescued')}</p>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Reveal>

        <div className="mt-12 text-center">
          <Link to="/register" className="btn btn-primary btn-lg">{t('Take part')} <ArrowRight size={18} aria-hidden /></Link>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- two tracks

// One story in three beats: cook less, move what is left, count whatever remains
const STAGES = [
  { name: 'Prevent', who: 'For restaurants', icon: TrendingDown, line: 'Cook closer to what people will eat.',
    body: 'A forecast for each dish, and a warning when the day’s plan runs high.', counted: 'Prevented' },
  { name: 'Rescue', who: 'For every licensed donor', icon: Truck, line: 'Move extra food while it is still safe.',
    body: 'Matched by freshness, distance, need and fairness, with a code at every pickup and delivery.', counted: 'Rescued' },
  { name: 'Lost', who: 'For everyone', icon: CircleCheckBig, line: 'Count what is left, too.',
    body: 'Food that expires unclaimed or never arrives is shown as it is, so the picture stays honest.', counted: 'Lost' },
];


function Ecosystem() {
  const t = useT();
  const [on, setOn] = useState(null);
  const tones = ['leaf', 'clay', 'sand'];
  return (
    <section aria-labelledby="eco-title">
      <div className={`${WRAP} section-y !pt-8 lg:!pt-9`}>
        <Reveal className="mx-auto max-w-3xl text-center">
          <h2 id="eco-title" className={H2}>{t('Keep food out of the bin.')}</h2>
          <p className="text-ink-soft mt-4 text-lg">{t('Every number below is worked out from the record of what actually happened.')}</p>
        </Reveal>
        {/* one panel, one story: point at or tap a step and it lights up in its own colour */}
        <Reveal className="band mt-10 overflow-hidden">
          <ol className="eco-cols grid divide-y divide-white/15 lg:grid-cols-3 lg:divide-x lg:divide-y-0" onMouseLeave={() => setOn(null)}>
            {STAGES.map((st, i) => (
              <li key={st.name} className="eco-col flex flex-col p-7 sm:p-9" data-tone={tones[i]} data-on={on === i ? '' : undefined}
                tabIndex={0} onMouseEnter={() => setOn(i)} onFocus={() => setOn(i)} onBlur={() => setOn(null)} onClick={() => setOn(on === i ? null : i)}>
                <div className="flex items-center justify-between gap-4">
                  <span className="eco-soft text-sm font-bold">{String(i + 1).padStart(2, '0')} · {t(st.who)}</span>
                  <span className="eco-ico grid size-11 shrink-0 place-items-center rounded-full" aria-hidden><st.icon size={22} /></span>
                </div>
                <h3 className="eco-name mt-3 text-[clamp(2.2rem,3.6vw,3.2rem)] leading-none font-extrabold">{t(st.name)}</h3>
                <p className="eco-name font-display mt-4 text-xl font-bold">{t(st.line)}</p>
                <p className="eco-soft mt-2">{t(st.body)}</p>
                <p className="eco-counted mt-auto pt-6 font-bold">{t('Counted as')} {t(st.counted)}</p>
              </li>
            ))}
          </ol>
        </Reveal>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- partner kitchens: grid or map

/** A picture of how a partner restaurant is shown to diners (no real names: just the idea). */
function PartnerIllustration() {
  const t = useT();
  return (
    <div className="pa" aria-hidden>
      <div className="pa-card pa-main">
        <div className="flex items-center gap-3">
          <span className="pc-avatar is-live"><UtensilsCrossed size={22} strokeWidth={2} /></span>
          <div className="min-w-0">
            <p className="pa-name">{t('Your restaurant')}</p>
            <p className="pa-sub"><MapPin size={12} />{t('Islamabad · 1.2 km away')}</p>
          </div>
        </div>
        <div className="pc-badges">
          <span className="pc-tag"><ShieldCheck size={13} />{t('Verified by our team')}</span>
          <span className="pc-tag is-clay"><HandHeart size={13} />{t('Shares extra meals')}</span>
        </div>
        <div><p className="pa-sub">{t('Extra meals shared with NGOs')}</p><div className="pc-meter mt-2"><i /></div></div>
      </div>
      <div className="pa-card pa-note pa-note-a">
        <span className="pa-dot is-green"><Users size={16} /></span>
        <div><p className="pa-name">{t('New diner found you')}</p><p className="pa-sub">{t('From the Partners page')}</p></div>
      </div>
      <div className="pa-card pa-note pa-note-b">
        <span className="pa-dot is-clay"><Heart size={16} /></span>
        <div><p className="pa-name">{t('Trusted by your community')}</p><p className="pa-sub">{t('Good food, not wasted')}</p></div>
      </div>
    </div>
  );
}

/** Tells customers that the restaurants on the Partners page are checked and give their surplus away. */
function PartnerKitchens({ restaurants }) {
  const t = useT();
  const partners = useApi(() => get('/public/partners'), []);
  const total = partners.data?.partners?.length || restaurants.data?.restaurants?.length || 0;
  if (partners.loading && restaurants.loading) return null;

  return (
    <section className="partners-hot" aria-labelledby="partners-title">
      <div className={`${WRAP} partners-inner partners-grid`}>
        <Reveal className="partners-copy">
          <p className="partners-kicker">{t('Eat where food is rescued')}</p>
          <h2 id="partners-title" className="partners-h2 font-extrabold text-white">{t('Choose a kitchen that')} <span className="partners-hl">{t('gives food a second life.')}</span></h2>
          <p className="partners-p max-w-[48ch] text-white/90">{t('Every restaurant on our Partners page is licensed, checked by our team and shares its extra meals with people in need. When you eat at one, you back a kitchen that keeps good food out of the bin.')}</p>
          <div className="partners-actions flex flex-wrap items-center gap-x-6 gap-y-3">
            <Link to="/partners" className="btn btn-lg partners-pill"><MapPin size={16} aria-hidden />{total ? t('{n} kitchens and counting', { n: total }) : t('Kitchens near you')} <ArrowRight size={18} aria-hidden /></Link>
            <Link to="/register?as=RESTAURANT" className="partners-link">{t('Your restaurant could be here')}</Link>
          </div>
        </Reveal>
        <Reveal className="partners-art"><PartnerIllustration /></Reveal>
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
    <section id="community" className="scroll-mt-16 pt-4 lg:h-[max(32rem,calc(100svh-4.5rem))] lg:pt-14" aria-labelledby="community-title">
      {/* on wide screens the whole section is exactly one screen tall: the panels take whatever the heading leaves */}
      <div className={`${WRAP} section-y lg:flex lg:h-full lg:flex-col lg:!py-[clamp(1rem,3.2vh,2.25rem)]`}>
        <div className="flex justify-center">
          <Reveal as="h2" id="community-title" className={`${H2} max-w-[22ch] text-center lg:!text-[clamp(1.9rem,min(3.4vw,5.6vh),3.2rem)]`}>{t('Our community runs on four kinds of people.')}</Reveal>
        </div>
        <Reveal as="ul" className="mt-12 grid gap-4 sm:grid-cols-2 lg:mt-[clamp(1.5rem,4.5vh,2.75rem)] lg:flex lg:min-h-0 lg:flex-1">
          {PEOPLE.map((p, i) => {
            const open = active === i;
            const Icon = p.icon;
            return (
              <li key={p.id} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} className="panel-grow group relative flex min-h-[22rem] min-w-0 flex-col justify-end overflow-hidden rounded-[2rem] text-white lg:min-h-0" style={{ '--grow': open ? 2.7 : 1 }}>
                <img src={p.photo} alt={t(p.alt)} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-[1.04]" style={{ objectPosition: p.position }} />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0b2a1e]/90 via-[#0b2a1e]/35 to-transparent" aria-hidden />
                <div className="relative p-5 sm:p-6">
                  <h3 className="text-xl font-extrabold">
                    <button type="button" className={cx('flex w-full cursor-pointer items-center gap-3 text-start', !open && 'lg:flex-col lg:items-start lg:text-lg')} aria-expanded={open} onClick={() => setActive(i)}>
                      <span className="chip-icon cm-chip size-12 shrink-0" aria-hidden><Icon size={22} /></span>
                      <span className="min-w-0 leading-tight">{t(p.title)}</span>
                    </button>
                  </h3>
                  <div className={cx('panel-body', open && 'is-open')}>
                    <div>
                      <p className="mt-3 max-w-[48ch] text-white/90">{t(p.body)}</p>
                      <Link to={`/register?as=${p.id}`} className="cm-btn mt-4 mb-1 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold transition-transform hover:-translate-y-0.5">{t(p.cta)} <ArrowUpRight size={17} aria-hidden /></Link>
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

// ---------------------------------------------------------------- directory

function Discovery({ ngos }) {
  const t = useT();
  const areas = useAreas();
  const [area, setArea] = useState('');
  const navigate = useNavigate();
  return (
    <section className="px-2 sm:px-4" aria-labelledby="discover-title">
      <Reveal className="bg-sand rounded-[2rem] sm:rounded-[2.75rem]">
        <div className={`${WRAP} section-y grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-2 lg:gap-20`}>
          <div className="min-w-0 self-center">
            <span className="on-clay mb-6 grid size-16 place-items-center rounded-2xl" aria-hidden><MapPin size={30} /></span>
            <h2 id="discover-title" className={H2}>{t('Have food at home? Go straight to an NGO.')}</h2>
            <p className="text-ink-soft mt-5 max-w-[50ch] text-lg">{t('Only licensed food businesses donate through FoodRescue. Households can use the public directory to find a nearby NGO and contact it directly.')}</p>
            <form className="mt-8 flex max-w-lg flex-col gap-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); navigate(area ? `/ngos?area=${encodeURIComponent(area)}` : '/ngos'); }}>
              <div className="flex-1 [&_.input]:!min-h-[3rem] [&_.input]:!rounded-full [&_.input]:!px-5"><AreaInput areas={areas} value={area} onChange={setArea} aria-label={t('Your area')} /></div>
              <button type="submit" className="btn btn-primary">{t('Find an NGO')}</button>
            </form>
          </div>
          <div className="min-w-0 self-center">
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

function Closing() {
  const t = useT();
  return (
    <section className="section-y close-band" aria-labelledby="closing-title">
      <span className="close-orb close-orb-a" aria-hidden /><span className="close-orb close-orb-b" aria-hidden />
      <Reveal className={`${WRAP} relative text-center`}>
        <h2 id="closing-title" className="mx-auto max-w-[20ch] text-[clamp(2.3rem,5vw,4.2rem)] font-extrabold leading-[1.08]">{t('There’s a place for')} <span className="relative inline-block text-[#f7a15f]">{t('everyone')}<Scribble className="-bottom-2 h-4 text-[#e8803f]" /></span> {t('in this effort.')}</h2>
        <p className="mx-auto mt-6 max-w-[50ch] text-lg text-white/80">{t('Choose how you want to help. Sign-up takes a few minutes, and our team checks every account.')}</p>
        <div className="mt-9 flex justify-center">
          <Link to="/register" className="btn btn-accent btn-lg">{t('Join us')} <ArrowRight size={18} aria-hidden /></Link>
        </div>
      </Reveal>
    </section>
  );
}

/** 3D feel for landing buttons: tilt toward the pointer, dip when pressed, ripple on click. */
function useButtonMotion() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const BTN = '.land .btn, .land .cm-btn';
    const find = (e) => (e.target instanceof Element ? e.target.closest(BTN) : null);
    const tilt = (b, e) => {
      const r = b.getBoundingClientRect();
      b.style.setProperty('--ry', `${((e.clientX - r.left) / r.width - 0.5) * 16}deg`);
      b.style.setProperty('--rx', `${-((e.clientY - r.top) / r.height - 0.5) * 22}deg`);
    };
    const move = (e) => { const b = find(e); if (b && e.pointerType === 'mouse') tilt(b, e); };
    const leave = (e) => { const b = find(e); if (b && !b.contains(e.relatedTarget)) { b.style.removeProperty('--rx'); b.style.removeProperty('--ry'); b.classList.remove('is-down'); } };
    const down = (e) => { const b = find(e); if (b) { tilt(b, e); b.classList.add('is-down'); } };
    const up = () => document.querySelectorAll('.is-down').forEach((b) => b.classList.remove('is-down'));
    const click = (e) => {
      const b = find(e);
      if (!b) return;
      const r = b.getBoundingClientRect();
      const dot = document.createElement('span');
      dot.className = 'btn-ripple';
      dot.style.left = `${(e.clientX || r.left + r.width / 2) - r.left}px`;
      dot.style.top = `${(e.clientY || r.top + r.height / 2) - r.top}px`;
      b.appendChild(dot);
      setTimeout(() => dot.remove(), 750);
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerout', leave);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    document.addEventListener('click', click);
    return () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerout', leave);
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
      document.removeEventListener('click', click);
    };
  }, []);
}

export default function Home() {
  useTitle('');
  useButtonMotion();
  // Loaded once here: the counters, the partner map and the NGO preview share them
  const restaurants = useApi(() => publicApi.restaurants(), []);
  const ngos = useApi(() => publicApi.ngos(), []);
  return (
    <div className="land">
      <Hero />
      <Counters restaurants={restaurants} ngos={ngos} />
      <Problem />
      {/* Recent rescues, between the problem and how it works (hidden when nothing is recent) */}
      <div className={`${WRAP} py-6`}><LiveTicker title="Recent rescues" /></div>
      <HowItWorks />
      <Ecosystem />
      <PartnerKitchens restaurants={restaurants} />
      <Community />
      <Discovery ngos={ngos} />
      <Closing />
    </div>
  );
}
