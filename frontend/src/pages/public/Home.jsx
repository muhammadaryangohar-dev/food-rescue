// Public landing page. No statistics, testimonials or achievements are shown: the only
// live data is the public NGO directory.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, Bike, CalendarDays, CircleCheckBig, HandHeart, ListPlus,
  MapPin, ShieldCheck, Shuffle, Soup, Trash2, TrendingDown, Truck, UtensilsCrossed,
} from 'lucide-react';
import { useApi, useTitle } from '../../hooks/useApi.js';
import { publicApi } from '../../api/index.js';
import { NGO_TYPE_LABEL } from '../../lib/constants.js';
import { AreaInput, useAreas } from '../../components/domain/LocationFields.jsx';
import { Mark } from '../../components/Brand.jsx';
import { cx } from '../../components/ui/index.jsx';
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

function Hero() {
  return (
    <section className="relative isolate overflow-hidden" aria-labelledby="hero-title">
      <svg className="absolute inset-0 -z-10 size-full" viewBox="0 0 1821 780" preserveAspectRatio="none" aria-hidden>
        <path d="M1821 4C1668 205 1520 222 1345 288C1150 378 1090 640 905 780H1500C1558 630 1660 530 1821 488Z" fill="#eef4e8" />
        <path d="M0 418C132 478 205 625 238 780H0Z" fill="#eef4e8" />
      </svg>

      <div className={`${WRAP} grid items-center gap-y-12 pt-14 pb-16 lg:min-h-[min(46rem,calc(100svh-4.5rem))] lg:grid-cols-[1.18fr_0.82fr] lg:gap-x-6 lg:py-10`}>
        <div className="lg:pl-6">
          <h1 id="hero-title" className="relative text-[clamp(2.7rem,min(5.9vw,11.5vh),6rem)] font-extrabold leading-[1.04] !tracking-[-0.04em] max-sm:text-[clamp(2.45rem,11.4vw,3.4rem)]">
            <svg className="text-leaf absolute -top-8 -left-1 size-11 lg:-top-7 lg:-left-11 lg:size-12" viewBox="0 0 56 56" aria-hidden>
              <g stroke="currentColor" strokeWidth="6" strokeLinecap="round"><path d="M36 6l6 16" /><path d="M10 22l21 12" /><path d="M8 47l19-1" /></g>
            </svg>
            <span className="block lg:whitespace-nowrap">Food should</span>{' '}
            <span className="block lg:whitespace-nowrap">
              feed <span className="text-green relative inline-block">people<Scribble className="text-leaf -bottom-[0.02em] h-[0.17em]" /></span>,
            </span>{' '}
            <span className="block lg:whitespace-nowrap">not go to waste.</span>
          </h1>
          <p className="text-ink-soft mt-7 max-w-[47ch] text-lg sm:text-xl">We bring restaurants, caterers, NGOs and volunteers together to get surplus food where it belongs: on people's tables.</p>
          <div className="mt-8 flex flex-col gap-3 min-[460px]:flex-row">
            <Link to="/register" className="btn btn-primary btn-lg">Join the movement <ArrowRight size={19} aria-hidden /></Link>
            <Link to="/ngos" className="btn btn-quiet btn-lg !border-ink/60">Find an NGO</Link>
          </div>
          <p className="text-green mt-5 font-semibold">Every meal matters. Every contribution counts.</p>
        </div>

        <div className="relative mx-auto aspect-[559/672] w-full max-w-md lg:mr-0 lg:max-w-[min(34rem,calc((100svh-10rem)*0.83))]">
          <figure className="settle crop-arch absolute right-0 bottom-0 h-[63%] w-[80%]">
            <img src={girl} alt="A smiling girl receiving a plate of food from a volunteer at a community meal" className="!object-[66%_50%]" />
          </figure>
          <figure className="settle crop-plate absolute top-0 left-0 aspect-square w-[58%] ring-[10px] ring-white" style={{ animationDelay: '130ms' }}>
            <img src={boy} alt="A boy enjoying a spoonful of food" className="!object-[50%_30%]" />
          </figure>
        </div>
      </div>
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
      <circle cx="60" cy="60" r="50" fill="none" stroke="rgb(31 35 32 / 0.16)" strokeWidth="11" />
      <circle className="clock-ring" cx="60" cy="60" r="50" fill="none" stroke="#1c322d" strokeWidth="11" strokeLinecap="round" strokeDasharray="314" strokeDashoffset="95" transform="rotate(-90 60 60)" />
      <path className="clock-hand" d="M60 60V28" stroke="#1c322d" strokeWidth="6" strokeLinecap="round" />
      <circle cx="60" cy="60" r="6" fill="#1c322d" />
    </svg>
  );
}

function Key({ swatch, children }) {
  return <span className="inline-flex items-center gap-1.5"><span className={cx('size-2.5 rounded-full', swatch)} aria-hidden />{children}</span>;
}

function Problem() {
  const causes = [
    {
      title: 'Cooking for a guess',
      body: 'A restaurant decides each morning how much to cook, before a single customer walks in.',
      card: 'bg-white text-ink', heading: 'text-green',
      picture: <GuessPicture />,
      legend: <><Key swatch="bg-sand-deep">Cooked</Key><Key swatch="bg-green">Eaten</Key></>,
    },
    {
      title: 'Guests who never arrive',
      body: 'A wedding is catered per head. When fewer people come, whole trays are left.',
      card: 'bg-green text-white', heading: 'text-white',
      picture: <GuestsPicture />,
      legend: <><Key swatch="bg-leaf">Came</Key><Key swatch="border border-dashed border-white">Stayed away</Key></>,
    },
    {
      title: 'A clock that keeps running',
      body: 'Cooked food is safe for hours, not days. Finding someone who can use it, and a way to carry it, has to happen fast.',
      card: 'bg-clay text-ink', heading: 'text-ink',
      picture: <ClockPicture />,
      legend: <span>Safe time running out</span>,
    },
  ];
  return (
    <section className="px-2 sm:px-4" aria-labelledby="problem-title">
      <div className="bg-green-deep rounded-[2rem] text-white sm:rounded-[2.5rem]">
        <div className="mx-auto max-w-[74rem] px-4 py-12 sm:px-8 lg:py-14">
          <div className="mx-auto max-w-3xl text-center">
            <h2 id="problem-title" className="text-[clamp(2rem,3.6vw,3rem)] font-extrabold leading-[1.18]">
              Good food is <span className="text-clay relative inline-block whitespace-nowrap">thrown away<Scribble className="text-leaf -bottom-1.5 h-3" /></span> while people nearby go without.
            </h2>
            <p className="mx-auto mt-5 max-w-[58ch] text-lg text-[#d3e0d9]">It is rarely carelessness. Surplus happens for ordinary reasons, and the time to do something about it is short.</p>
          </div>

          <ul className="mt-9 grid gap-4 lg:grid-cols-3">
            {causes.map((c) => (
              <li key={c.title} className={cx('lift flex flex-col rounded-3xl p-6', c.card)}>
                {c.picture}
                <p className="mt-2.5 flex min-h-4 flex-wrap justify-center gap-x-4 text-xs font-semibold">{c.legend}</p>
                <h3 className={cx('mt-4 text-xl font-extrabold', c.heading)}>{c.title}</h3>
                <p className="mt-1.5 text-[0.98rem]">{c.body}</p>
              </li>
            ))}
          </ul>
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
    card: 'bg-green-soft text-ink', who_: 'text-green', title: 'text-green-deep', badge: 'bg-green-deep text-white', rule: 'divide-green/15 border-green/15', tick: 'text-green', button: 'btn-primary',
  },
  {
    name: 'Rescue', who: 'For every licensed donor', line: 'Move what is left over while it is still safe.', icon: Truck,
    points: ['Surplus is listed with its safe-until time', 'Matching weighs freshness, distance, need and fairness', 'A code confirms every pickup and every delivery'],
    cta: 'Join as a donor', to: '/register',
    card: 'bg-green text-white', who_: 'text-[#cbe5aa]', title: 'text-white', badge: 'bg-clay text-ink', rule: 'divide-white/15 border-white/15', tick: 'text-leaf', button: 'btn-accent',
  },
];

function Ecosystem() {
  return (
    <section aria-labelledby="eco-title">
      <div className={`${WRAP} py-20 lg:py-24`}>
        <h2 id="eco-title" className={`${H2} mx-auto max-w-[20ch] text-center`}>One platform, two ways to keep food out of the bin.</h2>
        <div className="mt-12 grid gap-6 lg:grid-cols-2">
          {TRACKS.map((t) => (
            <article key={t.name} className={cx('lift flex flex-col rounded-[2.25rem] p-6 sm:p-10', t.card)}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className={cx('font-bold', t.who_)}>{t.who}</p>
                  <h3 className={cx('mt-1 text-5xl font-extrabold sm:text-6xl', t.title)}>{t.name}</h3>
                </div>
                <span className={cx('grid size-14 shrink-0 place-items-center rounded-full sm:size-20', t.badge)} aria-hidden><t.icon className="size-7 sm:size-9" /></span>
              </div>
              <p className="font-display mt-3 text-2xl font-bold">{t.line}</p>
              <ul className={cx('mt-7 divide-y border-y', t.rule)}>
                {t.points.map((p) => (
                  <li key={p} className="flex gap-3 py-3.5"><CircleCheckBig size={20} className={cx('mt-0.5 shrink-0', t.tick)} aria-hidden />{p}</li>
                ))}
              </ul>
              <div className="mt-auto pt-7">
                <Link to={t.to} className={cx('btn', t.button)}>{t.cta} <ArrowRight size={17} aria-hidden /></Link>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- how it works

const STEPS = [
  [ListPlus, 'A kitchen lists surplus', 'What it is, how many servings, when it was cooked and until when it is safe.', 'bg-white text-ink border border-line'],
  [HandHeart, 'An NGO says what it needs', 'Food type, servings and the time it is needed by, within its daily capacity.', 'bg-[#e1ecd8] text-ink'],
  [Shuffle, 'Matching makes an offer', 'The NGO has a short window to accept. If it does not, the food goes to someone else.', 'bg-clay-soft text-ink'],
  [Bike, 'A Food Rider collects', 'The donor tells the rider a pickup code in person. An NGO can also collect for itself.', 'bg-clay text-ink'],
  [CircleCheckBig, 'The food arrives', 'The NGO gives a delivery code. Only then is the food counted as rescued.', 'bg-green-deep text-white'],
];

/** Each step is a card that stays put while the next one slides over it. */
function HowItWorks() {
  return (
    <section id="how-it-works" className="bg-sand scroll-mt-16" aria-labelledby="how-title">
      <div className={`${WRAP} grid gap-10 py-20 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:py-28`}>
        <div className="lg:sticky lg:top-32 lg:self-start">
          <h2 id="how-title" className="text-[clamp(2.6rem,6vw,5rem)] font-extrabold leading-[1.05]">How it <span className="text-green relative inline-block">works<Scribble className="text-leaf -bottom-2 h-4" /></span></h2>
          <p className="text-ink-soft mt-7 max-w-[34ch] text-xl">Every batch of food follows the same trail, and each step is recorded.</p>
          <Link to="/register" className="btn btn-primary btn-lg mt-8">Take part <ArrowRight size={18} aria-hidden /></Link>
        </div>
        <ol>
          {STEPS.map(([Icon, title, body, colour], i) => (
            <li key={title} className={cx('sticky mb-6 flex min-h-[15rem] flex-col justify-between gap-6 rounded-[2rem] p-7 shadow-[0_-12px_32px_-26px_rgb(16_28_24/0.5)] last:mb-0 sm:p-9', colour)} style={{ top: `calc(6rem + ${i * 1.1}rem)` }}>
              <div className="flex items-start justify-between gap-4">
                <span className="grid size-14 place-items-center rounded-2xl bg-white text-[#1c322d] shadow-sm" aria-hidden><Icon size={27} /></span>
                <span className="font-display text-6xl leading-none font-extrabold opacity-25" aria-hidden>{i + 1}</span>
              </div>
              <div>
                <h3 className="text-2xl font-extrabold sm:text-3xl">{title}</h3>
                <p className="mt-2 max-w-[48ch] text-lg">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- community

const PEOPLE = [
  { id: 'RESTAURANT', icon: UtensilsCrossed, title: 'Restaurants', photo: handover, alt: 'A plate of rice being passed from one pair of hands to another', body: 'Licensed desi restaurants and bakeries plan with a demand forecast, then list whatever is still left at the end of the day.', cta: 'Register a restaurant', colour: 'bg-green-soft text-ink', position: '55% 50%' },
  { id: 'MARQUEE_CATERER', icon: CalendarDays, title: 'Marquees and caterers', photo: packing, alt: 'People labelling a box of packed food for donation', body: 'Plan each event, then confirm what was left. Each leftover dish becomes a listing for NGOs nearby.', cta: 'Register your venue', colour: 'bg-green-deep text-white', position: '42% 50%' },
  { id: 'NGO', icon: HandHeart, title: 'NGOs', photo: community, alt: 'A volunteer handing a food parcel to an older woman while others stand beside her', body: 'Food kitchens, shelters, orphanages and old-age homes ask for what they can serve, accept offers and approve their own riders.', cta: 'Register an NGO', colour: 'bg-green text-white', position: '50% 35%' },
  { id: 'RIDER', icon: Bike, title: 'Food Riders', photo: tins, alt: 'Volunteers packing food into a cardboard box', body: 'Bring a bicycle, motorbike, rickshaw or car. Organisations check your CNIC card in person before you ride for them, and you choose when you are on duty.', cta: 'Become a Food Rider', colour: 'bg-clay text-ink', position: '50% 50%' },
];

/** Four panels; the one you point at, focus or tap opens up. All are open on small screens. */
function Community() {
  const [active, setActive] = useState(2);
  return (
    <section id="community" className="scroll-mt-16" aria-labelledby="community-title">
      <div className={`${WRAP} py-20 lg:py-28`}>
        <h2 id="community-title" className={`${H2} max-w-[17ch]`}>Our community runs on four kinds of people.</h2>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:flex lg:h-[37rem]">
          {PEOPLE.map((p, i) => {
            const open = active === i;
            const Icon = p.icon;
            return (
              <li key={p.id} onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} className={cx('panel-grow group flex min-w-0 flex-col overflow-hidden rounded-[2rem]', p.colour)} style={{ '--grow': open ? 2.7 : 1 }}>
                <div className="relative h-56 lg:h-auto lg:min-h-0 lg:flex-1">
                  <img src={p.photo} alt={p.alt} loading="lazy" className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-[1.04]" style={{ objectPosition: p.position }} />
                </div>
                <div className="p-5 sm:p-6">
                  <h3 className="text-xl font-extrabold">
                    <button type="button" className={cx('flex w-full cursor-pointer items-center gap-3 text-left', !open && 'lg:flex-col lg:items-start lg:text-lg')} aria-expanded={open} onClick={() => setActive(i)}>
                      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-white text-[#1c322d]" aria-hidden><Icon size={22} /></span>
                      <span className="min-w-0 leading-tight">{p.title}</span>
                    </button>
                  </h3>
                  <div className={cx('panel-body', open && 'is-open')}>
                    <div>
                      <p className="mt-4 max-w-[48ch]">{p.body}</p>
                      <Link to={`/register?as=${p.id}`} className="mt-4 mb-1 inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#1c322d] hover:bg-[#eef4e8]">{p.cta} <ArrowUpRight size={17} aria-hidden /></Link>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- outcomes

function Outcomes() {
  const measures = [
    [CircleCheckBig, 'Rescued', 'Servings delivered and confirmed with the NGO’s code. Nothing else counts.', 'bg-[#14724f] text-white'],
    [ShieldCheck, 'Prevented', 'Food a restaurant chose not to over-cook after a forecast warning. It is self-reported, and shown as an indicator.', 'bg-clay text-ink lg:mt-14'],
    [Trash2, 'Lost', 'Food that expired unclaimed or never arrived. We show it too, so the picture stays honest.', 'bg-[#8e3b6e] text-white lg:mt-28'],
  ];
  return (
    <section className="border-line border-t" aria-labelledby="impact-title">
      <div className={`${WRAP} py-20 lg:py-28`}>
        <div className="max-w-2xl">
          <h2 id="impact-title" className={H2}>Outcomes we can stand behind.</h2>
          <p className="text-ink-soft mt-5 text-lg">Donors, NGOs and administrators see three numbers, worked out from the record of what actually happened.</p>
        </div>
        <dl className="mt-12 grid items-start gap-5 lg:grid-cols-3">
          {measures.map(([Icon, name, body, colour]) => (
            <div key={name} className={cx('lift flex min-h-[19rem] flex-col justify-between gap-8 rounded-[2.25rem] p-8', colour)}>
              <dt className="font-display flex flex-1 flex-col justify-between gap-10 text-[clamp(2.4rem,4vw,3.4rem)] leading-none font-extrabold tracking-[-0.04em]">
                <Icon size={46} strokeWidth={1.6} aria-hidden />
                {name}
              </dt>
              <dd className="-mt-5 max-w-[38ch] text-lg">{body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- enlisted restaurants (item 49)

/** "Leftover food going to people in need": the verified restaurants and marquees on FoodRescue. */
function Enlisted() {
  const query = useApi(() => publicApi.restaurants(), []);
  const data = query.data;
  if (!data || data.count === 0) return null;
  const top = [...data.restaurants].sort((a, b) => b.servingsRescued - a.servingsRescued).slice(0, 24);
  return (
    <section className="border-line border-t" aria-labelledby="enlisted-title">
      <div className={`${WRAP} py-16 lg:py-24`}>
        <div className="max-w-2xl">
          <h2 id="enlisted-title" className={H2}>Their leftover food is going to people in need.</h2>
          <p className="text-ink-soft mt-5 text-lg">{data.count} licensed restaurants and marquees in Islamabad and Rawalpindi give their surplus through FoodRescue{data.totalServingsRescued ? `: ${data.totalServingsRescued.toLocaleString('en-GB')} servings delivered so far` : ''}.</p>
        </div>
        <ul className="mt-10 flex flex-wrap gap-2">
          {top.map((r) => (
            <li key={r.id} className="bg-sand rounded-full px-4 py-2 text-[0.93rem]">
              <span className="font-semibold">{r.name}</span> <span className="text-ink-soft">· {r.area}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- directory

function Discovery() {
  const areas = useAreas();
  const [area, setArea] = useState('');
  const navigate = useNavigate();
  const ngos = useApi(() => publicApi.ngos(), []);
  return (
    <section className="px-2 sm:px-4" aria-labelledby="discover-title">
      <div className="bg-sand rounded-[2rem] sm:rounded-[2.75rem]">
        <div className={`${WRAP} grid gap-10 py-16 lg:grid-cols-2 lg:gap-20 lg:py-24`}>
          <div className="self-center">
            <span className="bg-clay mb-6 grid size-16 place-items-center rounded-2xl" aria-hidden><MapPin size={30} /></span>
            <h2 id="discover-title" className={H2}>Have food at home? Go straight to an NGO.</h2>
            <p className="text-ink-soft mt-5 max-w-[50ch] text-lg">Only licensed food businesses donate through FoodRescue. Households can use the public directory to find a nearby NGO and contact it directly.</p>
            <form className="mt-8 flex max-w-lg flex-col gap-3 sm:flex-row" onSubmit={(e) => { e.preventDefault(); navigate(area ? `/ngos?area=${encodeURIComponent(area)}` : '/ngos'); }}>
              <div className="flex-1 [&_.input]:!min-h-[3rem] [&_.input]:!rounded-full [&_.input]:!px-5"><AreaInput areas={areas} value={area} onChange={setArea} aria-label="Your area" /></div>
              <button type="submit" className="btn btn-primary">Find an NGO</button>
            </form>
          </div>
          <div className="self-center">
            {ngos.data?.ngos.length > 0 ? (
              <>
                <ul className="space-y-3">
                  {ngos.data.ngos.slice(0, 4).map((n, i) => (
                    <li key={n.id}>
                      <Link to={`/ngos?area=${encodeURIComponent(n.area)}`} className={cx('lift group flex items-center gap-4 rounded-2xl bg-white px-5 py-4', i % 2 === 1 && 'lg:ml-8')}>
                        <span className="bg-green-soft text-green grid size-12 shrink-0 place-items-center rounded-full" aria-hidden><Soup size={21} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-bold">{n.name}</span>
                          <span className="text-ink-soft text-sm">{NGO_TYPE_LABEL[n.ngoType] ?? 'NGO'} · {n.area}</span>
                        </span>
                        <ArrowUpRight size={19} className="text-ink-soft group-hover:text-clay-ink" aria-hidden />
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link to="/ngos" className="link mt-5 inline-block">See all {ngos.data.count} listed NGOs</Link>
              </>
            ) : (
              <div className="rounded-3xl bg-white p-8">
                <p className="font-display text-xl font-bold">{ngos.loading ? 'Loading the directory…' : ngos.error ? 'The directory is not reachable right now.' : 'No NGOs are listed yet.'}</p>
                <p className="text-ink-soft mt-2">NGOs appear here once they are verified and choose to be listed.</p>
                {ngos.error && <button type="button" className="btn btn-quiet btn-sm mt-4" onClick={ngos.reload}>Try again</button>}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- closing

function Closing() {
  return (
    <section className="px-2 py-16 sm:px-4 lg:py-24" aria-labelledby="closing-title">
      <div className="bg-green-deep relative isolate overflow-hidden rounded-[2rem] px-5 py-16 text-center text-white sm:rounded-[2.75rem] sm:px-12 lg:py-24">
        <Mark light height={360} className="pointer-events-none absolute -right-28 -bottom-24 -z-10 opacity-[0.08]" />
        <Mark light height={260} className="pointer-events-none absolute -top-14 -left-24 -z-10 -rotate-12 opacity-[0.06]" />
        <h2 id="closing-title" className="mx-auto max-w-[17ch] text-[clamp(2.4rem,5.8vw,4.8rem)] font-extrabold leading-[1.1]">There's a place for <span className="text-clay relative inline-block">everyone<Scribble className="text-leaf -bottom-2 h-4" /></span> in this effort.</h2>
        <ul className="mx-auto mt-12 grid max-w-3xl grid-cols-2 gap-3 md:grid-cols-4">
          {PEOPLE.map(({ id, icon: Icon, title }) => (
            <li key={id}>
              <Link to={`/register?as=${id}`} className="lift flex h-full flex-col items-center gap-3 rounded-3xl bg-white/[0.08] px-3 py-5 font-semibold hover:bg-white/[0.15]">
                <span className="grid size-13 place-items-center rounded-full bg-white text-[#1c322d]" aria-hidden><Icon size={23} /></span>
                {title}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link to="/register" className="btn btn-accent btn-lg">Join the movement <ArrowRight size={18} aria-hidden /></Link>
          <Link to="/login" className="btn btn-lg !border-white/50 !text-white hover:!bg-white/10">Log in</Link>
        </div>
      </div>
    </section>
  );
}

export default function Home() {
  useTitle('');
  return (
    <>
      <Hero />
      <Problem />
      <Ecosystem />
      <HowItWorks />
      <Community />
      <Outcomes />
      <Enlisted />
      <Discovery />
      <Closing />
    </>
  );
}
