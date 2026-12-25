import { ArrowRight, ArrowUpRight, CalendarDays, Cctv, MapPin, PartyPopper, Search, Shirt, Users, Warehouse, Wifi, Zap } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useOutletContext } from "react-router-dom";
import { capacity, HallTile } from "@/components/hall-bits";
import { SectionHead, usePage } from "@/components/layout";
import { Lightbox } from "@/components/lightbox";
import { CountUp, RisingWords } from "@/components/motion";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { EVENT_TYPES, type Hall, type Site } from "@/lib/api";
import { addDays, cn, ghs, isoDay } from "@/lib/utils";
import { EVENTS, IMG } from "./content";

export default function Home() {
  usePage("Home");
  const { business, halls, gallery } = useOutletContext<Site>();
  const [shot, setShot] = useState<number | null>(null);
  const preview = ["aisle", "striped-block", "gold-chairs", "nail-studio", "turf-staircase", "simon-peters-pillar"].flatMap((k) => gallery.find((g) => g.url.includes(k)) ?? []);
  return (
    <>
      <section className="on-dark relative grid min-h-[36rem] place-items-center overflow-hidden bg-charcoal-deep text-center text-ivory lg:h-[calc(100dvh-5.5rem)]">
        <img src={`${IMG}/hero/courtyard.jpg`} alt="The courtyard at The Word Events Centre, with green-roofed halls on both sides" fetchPriority="high" className="absolute inset-0 size-full object-cover" />
        <div className="absolute inset-0 bg-linear-to-t from-charcoal-deep/80 via-charcoal-deep/50 to-charcoal-deep/60" />
        <div className="wrap relative flex flex-col items-center pt-40 pb-32 lg:pt-32">
          <h1 className="display text-[2.625rem] leading-[1.1] sm:text-5xl lg:text-6xl xl:text-7xl 2xl:text-[5rem]"><RisingWords text={business.tagline.replace(/\.$/, "")} /></h1>
          <p className="rise-in mt-5 text-balance font-label text-lg tracking-wide text-ivory [animation-delay:800ms] sm:text-xl lg:text-2xl">Five event halls in Achiaman, for 100 to 500 guests.</p>
          <div className="rise-in mt-9 flex flex-wrap justify-center gap-4 [animation-delay:950ms]">
            <Button asChild variant="gold" size="lg"><Link to="/book">Book your event</Link></Button>
            <Button asChild variant="light" size="lg"><Link to="/halls">Explore our halls</Link></Button>
          </div>
        </div>
      </section>

      <QuickCheck halls={halls} />

      <section className="wrap section grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
        <div className="reveal">
          <p className="eyebrow">Five halls, one courtyard</p>
          <h2 className="display mt-4 text-3xl sm:text-4xl lg:text-5xl">A setting made for gathering.</h2>
          <div className="mt-6 max-w-lg space-y-4 text-taupe">
            <p>Seat 100 people for an engagement or 500 for a conference, five minutes' drive from Three Junction, Amasaman. The halls look onto a planted courtyard, and each one has a DJ system already installed.</p>
            <p>Prices are published up front, with cleaning included in the total. {business.openingInfo}.</p>
          </div>
          <Link to="/about" className="textlink mt-8 inline-flex items-center gap-2">Discover more <ArrowRight className="size-3.5" aria-hidden /></Link>
        </div>
        <Photo src={`${IMG}/gallery/courtyard-conference-room.jpg`} alt="Halls overlooking the garden courtyard" className="aspect-[4/5] w-full max-lg:aspect-[4/3]" />
      </section>

      <section className="on-dark bg-charcoal-deep text-ivory" aria-label="The centre in numbers">
        <dl className="wrap grid grid-cols-2 gap-x-6 gap-y-10 py-14 text-center lg:grid-cols-4 lg:py-16">
          {([
            ["Event halls", <CountUp to={halls.length} />],
            ["Guests in our largest halls", <CountUp to={Math.max(0, ...halls.map((h) => h.capacityMax))} />],
            ["Open, including holidays", "24/7"],
            ["Halls from, cleaning included", <CountUp to={Math.min(...halls.map((h) => h.venuePrice + h.cleaningFee))} format={(n) => ghs(Math.round(n / 100) * 100)} />],
          ] as const).map(([label, value]) => <div key={label} className="reveal flex flex-col-reverse justify-end gap-2"><dt className="text-sm text-ivory/70">{label}</dt><dd className="display tnum text-3xl text-champagne sm:text-4xl lg:text-5xl">{value}</dd></div>)}
        </dl>
      </section>

      <section className="bg-cream">
        <div className="wrap section">
          <SectionHead eyebrow="Our halls" title="Choose the room that fits your day." action={<Button asChild variant="outline"><Link to="/halls">View all halls</Link></Button>} />
          <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-6">
            {halls.map((h, i) => <HallTile key={h.id} hall={h} className={cn(halls.length === 5 && i < 2 ? "lg:col-span-3" : "lg:col-span-2")} ratio={halls.length === 5 && i < 2 ? "aspect-[4/3] lg:aspect-[3/2]" : "aspect-[4/3]"} />)}
          </div>
        </div>
      </section>

      <section className="wrap section">
        <SectionHead center eyebrow="More than a hall" title="The whole occasion, in one place." />
        <div className="grid gap-6 md:grid-cols-3">
          {[
            ["/gallery", "gallery/striped-block.jpg", "The grounds", "A planted courtyard between the halls."],
            ["/facilities", "facilities/nail-studio.jpg", "Hair and beauty", "Salon, nails and barbering on site."],
            ["/events", "interiors/white-chairs.jpg", "Events", "Weddings, conferences and celebrations."],
          ].map(([to, img, title, text]) => (
            <Link key={title} to={to!} className="on-dark group relative block aspect-[3/4] overflow-hidden max-md:aspect-[4/3]">
              <Photo src={`${IMG}/${img}`} alt="" className="size-full" />
              <span className="absolute inset-0 bg-linear-to-t from-charcoal-deep/85 via-charcoal-deep/15 to-transparent" />
              <span className="absolute inset-x-0 bottom-0 p-7 text-ivory"><span className="display block text-2xl">{title}</span><span className="mt-1 block text-sm text-ivory/80">{text}</span></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="on-dark bg-charcoal-deep text-ivory">
        <div className="wrap section grid items-center gap-12 lg:grid-cols-2 lg:gap-20">
          <Photo src={`${IMG}/facilities/generators.jpg`} alt="Two standby generators under a canopy" className="aspect-[4/5] w-full max-lg:aspect-[4/3]" />
          <div className="reveal">
            <p className="eyebrow">Facilities</p>
            <h2 className="display mt-4 text-3xl sm:text-4xl lg:text-5xl">Looked after, start to finish.</h2>
            <dl className="mt-9 space-y-6">
              {[
                [Zap, "Generators on site", "Your programme keeps going if the lights go out."],
                [Cctv, "Security day and night", "Security personnel 24/7, with CCTV, alarms and fire extinguishers."],
                [Shirt, "A changing room", "Dress, freshen up and make an entrance."],
                [Wifi, "High-speed Wi-Fi", "For live streams, presentations and guests who share everything."],
              ].map(([Icon, title, text]: any) => <div key={title} className="grid grid-cols-[2rem_1fr] gap-x-4"><Icon className="mt-0.5 size-5 text-champagne" strokeWidth={1.5} aria-hidden /><div><dt className="font-medium">{title}</dt><dd className="mt-0.5 text-sm text-ivory/70">{text}</dd></div></div>)}
            </dl>
            <Link to="/facilities" className="textlink mt-10 inline-flex items-center gap-2 text-champagne">View all facilities <ArrowRight className="size-3.5" aria-hidden /></Link>
          </div>
        </div>
      </section>

      <Banner image="interiors/gold-chairs.jpg" eyebrow="Celebrations" title="What are you planning?">
        <ul className="mb-10 flex flex-wrap justify-center gap-3">{EVENTS.map((e) => <li key={e.id}><Link to={`/events#${e.id}`} className="block border border-ivory/35 px-4 py-2.5 text-xs tracking-[0.12em] uppercase transition-colors hover:border-champagne hover:text-champagne">{e.title}</Link></li>)}</ul>
        <Button asChild variant="gold" size="lg"><Link to="/book">Plan your event</Link></Button>
      </Banner>

      <CourtyardMap halls={halls} />

      <section className="bg-cream">
        <div className="wrap section">
          <SectionHead eyebrow="Gallery" title="A glimpse of the centre." action={<Button asChild variant="outline"><Link to="/gallery">View full gallery</Link></Button>} />
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {preview.map((g, i) => <button key={g.id} onClick={() => setShot(i)} className={cn("group overflow-hidden", i === 0 && "col-span-2 row-span-2")} aria-label={`Open photo: ${g.caption}`}><Photo src={g.url} alt={g.caption} className="aspect-[4/3] size-full" /></button>)}
          </div>
          <Lightbox shots={preview} index={shot} onChange={setShot} />
        </div>
      </section>

      <section className="wrap section">
        <SectionHead eyebrow="Location" title="Find us in Achiaman." />
        <a href={business.directionsUrl} target="_blank" rel="noreferrer" className="on-dark group relative block aspect-[4/3] overflow-hidden sm:aspect-[21/9]">
          <Photo src={`${IMG}/gallery/courtyard-simon-dorcas.jpg`} alt="Two floors of halls facing the courtyard" className="size-full" />
          <span className="absolute inset-0 bg-linear-to-t from-charcoal-deep/90 via-charcoal-deep/20 to-transparent" />
          <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-6 p-6 text-ivory sm:p-9"><span><span className="eyebrow flex items-center gap-2"><MapPin className="size-3.5" aria-hidden /> {business.plusCode}</span><span className="display mt-2 block text-2xl sm:text-3xl">{business.businessName}</span><span className="mt-1 block text-sm text-ivory/80">{business.address}</span></span><span className="flex shrink-0 items-center gap-2 text-xs tracking-[0.12em] uppercase max-sm:hidden">Directions <ArrowUpRight className="size-4" aria-hidden /></span></span>
        </a>
      </section>
    </>
  );
}

function Banner({ image, eyebrow, title, children }: { image: string; eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <section className="on-dark relative grid min-h-[34rem] place-items-center overflow-hidden bg-charcoal-deep py-24 text-center text-ivory lg:h-[74vh]">
      <Photo src={`${IMG}/${image}`} alt="" className="absolute inset-0 size-full" />
      <div className="absolute inset-0 bg-charcoal-deep/65" />
      <div className="wrap reveal relative flex flex-col items-center">
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="display mt-4 text-4xl sm:text-5xl lg:text-6xl">{title}</h2>
        <div className="mt-9">{children}</div>
      </div>
    </section>
  );
}

function QuickCheck({ halls }: { halls: Hall[] }) {
  const go = useNavigate();
  const [f, setF] = useState({ hall: halls[0]?.slug ?? "", date: "", guests: "", event: "" });
  const field = "h-10 w-full border-0 border-b border-charcoal/25 bg-transparent text-[0.95rem] focus:border-bronze focus:outline-none focus-visible:outline-none";
  const label = "mb-2 flex items-center gap-2 font-label text-[0.8125rem] tracking-[0.12em] text-taupe uppercase";
  const suited = halls.filter((h) => !f.guests || h.capacityMax >= Number(f.guests));
  return (
    <section className="wrap relative z-10 -mt-20 lg:-mt-16" aria-label="Check availability">
      <form className="grid items-end gap-x-6 gap-y-6 border border-charcoal/5 bg-ivory p-6 shadow-xl sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1.2fr_1.3fr_auto] lg:p-9" onSubmit={(e) => {
        e.preventDefault();
        const q = new URLSearchParams(Object.entries(f).filter(([, v]) => v));
        go(`/book?${q}`);
      }}>
        <label><span className={label}><CalendarDays className="size-4" aria-hidden /> Event date</span><input type="date" className={field} min={addDays(isoDay(), 1)} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></label>
        <label><span className={label}><Users className="size-4" aria-hidden /> Guests</span><select className={field} value={f.guests} onChange={(e) => { const guests = e.target.value; const fits = halls.filter((h) => !guests || h.capacityMax >= Number(guests)); setF({ ...f, guests, hall: fits.some((h) => h.slug === f.hall) ? f.hall : (fits[0]?.slug ?? "") }); }}><option value="">Any number</option>{[50, 100, 150, 200, 300, 400, 500].map((n) => <option key={n} value={n}>{n} guests</option>)}</select></label>
        <label><span className={label}><PartyPopper className="size-4" aria-hidden /> Event</span><select className={field} value={f.event} onChange={(e) => setF({ ...f, event: e.target.value })}><option value="">Any event</option>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
        <label><span className={label}><Warehouse className="size-4" aria-hidden /> Hall</span><select className={field} value={f.hall} onChange={(e) => setF({ ...f, hall: e.target.value })}>{suited.map((h) => <option key={h.id} value={h.slug}>{h.name}</option>)}</select></label>
        <Button type="submit" size="lg" className="sm:max-lg:col-span-2"><Search /> Check availability</Button>
      </form>
    </section>
  );
}

// Positions are measured on the photographs, where each hall's own sign hangs.
const SIGNS = [
  { photo: "gallery/courtyard-simon-dorcas.jpg", alt: "Two floors facing the courtyard: Simon Peter's Pillar above, Dorcas Reward below", pins: [{ slug: "simon-peters-pillar", x: 46.4, y: 23.6 }, { slug: "dorcas-reward", x: 47.2, y: 51.8 }] },
  { photo: "gallery/courtyard-conference-room.jpg", alt: "The upper walkway above the garden, with the Prophet TB Joshua sign", pins: [{ slug: "prophet-tb-joshua", x: 76.3, y: 29.4 }] },
];
function CourtyardMap({ halls }: { halls: Hall[] }) {
  const [open, setOpen] = useState("simon-peters-pillar");
  const hall = halls.find((h) => h.slug === open);
  return (
    <section>
      <div className="wrap section">
        <SectionHead eyebrow="Find your hall" title="Look for the name on the wall."><p>Tap a sign in the photographs to see who it seats and what it costs.</p></SectionHead>
        <div className="grid gap-4 lg:grid-cols-2">
          {SIGNS.map((s) => (
            <div key={s.photo} className="relative">
              <Photo src={`${IMG}/${s.photo}`} alt={s.alt} className="aspect-[3/2] w-full" />
              {s.pins.filter((p) => halls.some((h) => h.slug === p.slug)).map((p) => (
                <button key={p.slug} onClick={() => setOpen(p.slug)} aria-pressed={open === p.slug} aria-label={halls.find((h) => h.slug === p.slug)!.name} style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  className={cn("absolute grid size-11 -translate-x-1/2 translate-y-2 place-items-center rounded-full sm:translate-y-3", "before:size-5 before:rounded-full before:border-2 before:border-white before:shadow-lg", open === p.slug ? "before:bg-charcoal" : "before:animate-ring before:bg-champagne")} />
              ))}
            </div>
          ))}
        </div>
        {hall && (
          <div key={hall.id} className="animate-fade mt-4 flex flex-wrap items-center justify-between gap-x-10 gap-y-4 bg-paper p-5 sm:p-6" aria-live="polite">
            <span className="display text-2xl">{hall.name}</span>
            <p>{capacity(hall)}</p>
            <p className="max-w-md flex-1 basis-64 text-taupe">{hall.summary}</p>
            <p className="tnum font-semibold text-charcoal">{ghs(hall.venuePrice + hall.cleaningFee)} including cleaning</p>
            <Button asChild variant="outline"><Link to={`/halls/${hall.slug}`}>View this hall</Link></Button>
          </div>
        )}
      </div>
    </section>
  );
}
