import { AirVent, Armchair, BellRing, Cctv, Check, Clock, Droplets, Fan, Flame, Flower2, Headphones, MapPin, MessageCircle, Phone, Play, Printer, Scissors, ShieldCheck, Shirt, ShoppingBasket, Siren, Sparkles, UtensilsCrossed, WashingMachine, Wifi, Zap, Music } from "lucide-react";
import { useState } from "react";
import { Link, useOutletContext, useParams } from "react-router-dom";
import { Availability } from "@/components/availability";
import { ContactForm } from "@/components/contact-form";
import { capacity, HallRow, HallTile, PriceLines } from "@/components/hall-bits";
import { PageHead, usePage } from "@/components/layout";
import { Lightbox } from "@/components/lightbox";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { CATEGORY, type Site } from "@/lib/api";
import { cn, ghs, localPhone, longDate, waLink } from "@/lib/utils";
import { EVENTS, IMG } from "./content";

const useCtx = () => useOutletContext<Site>();

export function Halls() {
  usePage("Our event spaces");
  const { halls } = useCtx();
  const [guests, setGuests] = useState(0);
  const fits = halls.filter((h) => h.capacityMax >= guests);
  return (
    <>
      <PageHead eyebrow="Our halls" title="Our event spaces" image="halls/prophet-tb-joshua-aisle.jpg"><p>Five halls for 100 to 500 guests. The total you see includes the cleaning fee.</p></PageHead>
      <div className="border-b bg-paper">
        <div className="wrap flex flex-wrap items-center gap-3 py-5" role="group" aria-label="Filter by guests">
          <span className="font-semibold">How many guests?</span>
          {[[0, "Any number"], [100, "100 or more"], [150, "150"], [300, "300"], [500, "500"]].map(([n, label]) => (
            <button key={n} aria-pressed={guests === n} onClick={() => setGuests(Number(n))} className={cn("h-10 rounded-sm border px-4 text-[0.95rem] font-medium", guests === n ? "border-charcoal bg-charcoal text-ivory" : "border-line hover:border-charcoal")}>{label}</button>
          ))}
          <span className="text-taupe" aria-live="polite">{fits.length === 1 ? "1 hall fits" : `${fits.length} halls fit`}</span>
        </div>
      </div>
      <div className="wrap section space-y-20 lg:space-y-28">{fits.map((h, i) => <HallRow key={h.id} hall={h} flip={i % 2 === 1} />)}</div>
    </>
  );
}

const ICONS: [RegExp, any][] = [[/air con/i, AirVent], [/projector|tv/i, Play], [/fan/i, Fan], [/washroom/i, Droplets], [/dj|music/i, Music]];
const iconFor = (f: string) => ICONS.find(([r]) => r.test(f))?.[1] ?? Check;

export function HallDetail() {
  const { slug } = useParams();
  const { halls, gallery, business } = useCtx();
  const hall = halls.find((h) => h.slug === slug);
  usePage(hall?.name ?? "Hall not found");
  const [shot, setShot] = useState<number | null>(null);
  const [date, setDate] = useState<string>();
  if (!hall) return <NotFound />;
  const own = hall.photos.map((p) => ({ url: p.url, caption: p.alt }));
  const around = own.length < 5 ? ["hero/courtyard", "gallery/striped-block", "gallery/turf-staircase"].flatMap((k) => gallery.find((g) => g.url.includes(k)) ?? []).slice(0, 5 - own.length).map((g) => ({ url: g.url, caption: g.caption })) : [];
  const shots = [...own, ...around];
  return (
    <>
      <div className="wrap pt-8 lg:pt-10">
        <p className="text-sm text-taupe"><Link to="/halls" className="hover:text-charcoal hover:underline">Halls</Link> / {hall.name}</p>
        <button className="group mt-5 block w-full overflow-hidden" onClick={() => setShot(0)} aria-label="Open photos"><Photo eager src={own[0]?.url} alt={own[0]?.caption ?? hall.name} className="aspect-[4/3] w-full sm:aspect-[2/1] lg:aspect-[21/9]" /></button>
      </div>
      {shots.length > 1 && (
        <div className="wrap grid grid-cols-2 gap-3 pt-3 sm:grid-cols-[repeat(var(--n),1fr)] sm:gap-4 sm:pt-4" style={{ "--n": Math.min(4, shots.length - 1) } as any}>
          {shots.slice(1).map((s, i) => <figure key={s.url}><button className="block w-full overflow-hidden" onClick={() => setShot(i + 1)} aria-label={`Open photo: ${s.caption}`}><Photo src={s.url} alt={s.caption} className="aspect-[3/2] w-full" /></button>{i + 1 >= own.length && <figcaption className="mt-1.5 text-sm text-taupe">{s.caption}</figcaption>}</figure>)}
        </div>
      )}
      <Lightbox shots={shots} index={shot} onChange={setShot} />
      <div className="wrap section grid gap-14 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <p className="eyebrow">{capacity(hall)}</p>
          <h1 className="display mt-4 text-4xl sm:text-5xl">{hall.name}</h1>
          <p className="tnum mt-4 text-xl text-bronze">{ghs(hall.venuePrice + hall.cleaningFee)} <span className="text-sm text-taupe">with cleaning</span></p>
          <p className="mt-6 text-lg">{hall.description}</p>
          <div className="mt-7 flex flex-wrap gap-3"><Button asChild variant="gold" size="lg"><Link to={`/book?hall=${hall.slug}`}>Book this hall</Link></Button><Button asChild variant="outline" size="lg"><a href="#availability">Check availability</a></Button></div>
          <h3 className="eyebrow mt-10">In this hall</h3>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2">{hall.facilities.map((f) => { const I = iconFor(f); return <li key={f} className="flex items-center gap-3"><I className="size-5 text-bronze" strokeWidth={1.6} aria-hidden /> {f}</li>; })}</ul>
          <h3 className="eyebrow mt-10">Across the centre</h3>
          <p className="mt-2 text-taupe">24/7 security personnel, CCTV, standby generators, a changing room and high-speed Wi-Fi.</p>
          <h3 className="eyebrow mt-10">Price</h3>
          <PriceLines hall={hall} className="mt-2 max-w-sm" />
        </div>
        <div id="availability" className="self-start bg-paper p-5 shadow-lift sm:p-8 lg:col-span-6">
          <h2 className="display text-3xl text-charcoal">Check availability</h2>
          <p className="mt-1.5 mb-6 text-taupe">Pick a green date to start your booking.</p>
          <Availability hall={hall.slug} value={date} onChange={setDate} maxMonths={business.maxAdvanceMonths} />
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t pt-5">
            <p aria-live="polite">{date ? <><strong>{longDate(date)}</strong> is available.</> : "No date chosen yet."}</p>
            {date ? <Button asChild><Link to={`/book?hall=${hall.slug}&date=${date}`}>Book this date</Link></Button> : <Button disabled>Book this date</Button>}
          </div>
        </div>
      </div>
      <div className="bg-cream"><div className="wrap py-14 lg:py-20"><p className="eyebrow">Our halls</p><h2 className="display mt-3 text-3xl">Other halls</h2><div className="mt-10 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">{halls.filter((h) => h !== hall).slice(0, 4).map((h) => <HallTile key={h.id} hall={h} ratio="aspect-[4/3]" />)}</div></div></div>
    </>
  );
}

export function Gallery() {
  usePage("Gallery");
  const { gallery } = useCtx();
  const [cat, setCat] = useState<string>("ALL");
  const [shot, setShot] = useState<number | null>(null);
  const shown = gallery.filter((g) => cat === "ALL" || g.category === cat);
  const tabs = [["ALL", "All"], ...Object.entries(CATEGORY).filter(([k]) => gallery.some((g) => g.category === k))];
  return (
    <>
      <PageHead eyebrow="Gallery" title="A look around the centre" image="gallery/courtyard-simon-dorcas.jpg"><p>The halls, gardens and facilities as they really look.</p></PageHead>
      <div className="wrap py-10 lg:py-14">
        <div className="mb-8 flex flex-wrap gap-2" role="group" aria-label="Filter photos">
          {tabs.map(([k, label]) => <button key={k} aria-pressed={cat === k} onClick={() => setCat(k!)} className={cn("h-11 rounded-sm border px-4 font-medium", cat === k ? "border-charcoal bg-charcoal text-ivory" : "border-line bg-paper hover:border-charcoal")}>{label}</button>)}
        </div>
        <div key={cat} className="animate-fade columns-1 gap-4 sm:columns-2 lg:columns-3">
          {shown.map((g, i) => (
            <button key={g.id} onClick={() => setShot(i)} className="group mb-4 block w-full break-inside-avoid text-left">
              <span className="block overflow-hidden"><Photo src={g.url} alt={g.caption} className={cn("w-full", i % 5 === 1 ? "aspect-[4/5]" : i % 5 === 3 ? "aspect-square" : "aspect-[3/2]")} /></span>
              <span className="mt-1.5 block text-[0.95rem] text-taupe group-hover:text-ink">{g.caption}</span>
            </button>
          ))}
        </div>
      </div>
      <Lightbox shots={shown} index={shot} onChange={setShot} />
      <VideoTour />
    </>
  );
}

function VideoTour() {
  const [play, setPlay] = useState(false);
  return (
    <section className="on-dark bg-charcoal-deep text-ivory">
      <div className="wrap grid items-center gap-8 py-14 lg:grid-cols-12 lg:py-20">
        <div className="lg:col-span-4"><p className="eyebrow">Video</p><h2 className="display mt-3 text-3xl sm:text-4xl">Walk through the premises</h2><p className="mt-3 text-ivory/80">The centre's own video tour. It plays from YouTube.</p></div>
        <div className="relative aspect-video lg:col-span-8">
          {play ? <iframe className="size-full" src="https://www.youtube-nocookie.com/embed/NkyIyiQgKmE?autoplay=1&rel=0" title="Video tour of The Word Events Centre" allow="autoplay; encrypted-media; fullscreen" allowFullScreen />
            : <button onClick={() => setPlay(true)} className="group size-full" aria-label="Play the video tour"><Photo src={`${IMG}/gallery/striped-block.jpg`} alt="" className="size-full" /><span className="absolute inset-0 m-auto grid size-20 place-items-center rounded-full bg-champagne text-charcoal-deep transition-transform group-hover:scale-105"><Play className="size-8 fill-current" /></span></button>}
        </div>
      </div>
    </section>
  );
}

export function Events() {
  usePage("Events we host");
  const { halls } = useCtx();
  return (
    <>
      <PageHead eyebrow="Celebrations" title="Events we host" image="interiors/gold-chairs.jpg"><p>Tell us the occasion. We will point you to the halls that suit it.</p></PageHead>
      <div className="wrap section space-y-16 lg:space-y-24">
        {EVENTS.map((e, i) => (
          <section key={e.id} id={e.id} className="grid grid-cols-1 items-center gap-x-14 gap-y-6 lg:grid-cols-12">
            <figure className={cn("lg:col-span-6", i % 2 === 1 && "lg:order-2 lg:col-start-7")}><Photo src={`${IMG}/${e.image}`} alt={e.caption} className={cn("w-full", i % 3 === 0 ? "aspect-[4/3]" : "aspect-[3/2]")} /><figcaption className="mt-2 text-sm text-taupe">{e.caption}</figcaption></figure>
            <div className={cn("reveal lg:col-span-5", i % 2 === 1 ? "lg:col-start-1 lg:row-start-1" : "lg:col-start-8")}>
              <h2 className="display text-3xl text-charcoal sm:text-4xl">{e.title}</h2>
              <p className="mt-4 text-lg">{e.text}</p>
              <p className="mt-5 font-semibold">Halls to look at</p>
              <ul className="mt-1.5 space-y-1">{e.halls.flatMap((s) => halls.find((h) => h.slug === s) ?? []).map((h) => <li key={h.id}><Link className="link" to={`/halls/${h.slug}`}>{h.name}</Link> <span className="text-taupe">for {capacity(h)}</span></li>)}</ul>
              <Button asChild variant="outline" className="mt-6 h-auto min-h-11 max-w-full py-2.5 text-center whitespace-normal"><Link to={`/book?event=${encodeURIComponent(e.type)}`}>Book {/^[aeiou]/i.test(e.type) ? "an" : "a"} {e.type.toLowerCase()}</Link></Button>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

export function Facilities() {
  usePage("Facilities");
  const groups: [string, string, string, string, [any, string, string][]][] = [
    ["For your event", "interiors/gold-chairs.jpg", "Gold banquet chairs", "lg:order-1", [[Armchair, "Tables and chairs", "Seating for your guests, set out for the occasion."], [Headphones, "DJ systems", "Installed in every hall. A professional DJ is available too."], [UtensilsCrossed, "Cutlery", "Available for sit-down meals and buffets."], [Flower2, "Flower decoration", "Dressed to match your day."], [Shirt, "Changing room", "Somewhere private to get ready."]]],
    ["Power, comfort and connection", "facilities/generators.jpg", "Standby generators", "", [[Zap, "Generators", "Backup power for the whole programme."], [Wifi, "High-speed Wi-Fi", "For presentations, streams and guests."], [Droplets, "Modern washrooms", "Tiled and fitted to a modern standard."], [AirVent, "Air conditioning", "Full air conditioning in the Prophet TB Joshua hall."]]],
    ["Safety", "gallery/striped-block.jpg", "The front block, inside the gate", "", [[ShieldCheck, "Security personnel", "On site 24 hours a day, 7 days a week."], [Cctv, "CCTV cameras", "Watching over the premises."], [Siren, "Security alarms", "Fitted across the centre."], [BellRing, "Smoke alarms", "Early warning, day and night."], [Flame, "Fire extinguishers", "Within reach around the halls."]]],
    ["Also at the centre", "facilities/nail-studio.jpg", "The nail studio", "", [[Sparkles, "Cosmetology", "Hair, nails and beauty."], [Scissors, "Barbering shop", "A sharp cut before the photographs."], [Printer, "Printing shop", "Programmes, invitations and handouts."], [WashingMachine, "Laundry", "Clothes and linen cleaned on site."], [ShoppingBasket, "Supermarket", "For anything you forgot."]]],
  ];
  return (
    <>
      <PageHead eyebrow="Facilities" title="Everything on one site" image="gallery/courtyard-conference-room.jpg"><p>Everything here is on the premises, so your suppliers list gets shorter.</p></PageHead>
      <div className="wrap section space-y-20 lg:space-y-28">
        {groups.map(([title, img, cap, , items], i) => (
          <section key={title} className="grid gap-x-14 gap-y-8 lg:grid-cols-12">
            <figure className={cn("lg:col-span-6", i % 2 === 1 && "lg:order-2")}><Photo src={`${IMG}/${img}`} alt={cap} className="aspect-[4/3] w-full" /><figcaption className="mt-2 text-sm text-taupe">{cap}</figcaption></figure>
            <div className="reveal self-center lg:col-span-6">
              <h2 className="display text-3xl text-charcoal sm:text-4xl">{title}</h2>
              <dl className="mt-6 divide-y border-y">{items.map(([I, name, text]) => <div key={name} className="grid grid-cols-[1.75rem_1fr] gap-x-4 py-3.5 sm:grid-cols-[1.75rem_12rem_1fr]"><I className="mt-0.5 size-5 text-bronze" strokeWidth={1.6} aria-hidden /><dt className="font-semibold">{name}</dt><dd className="col-start-2 text-taupe sm:col-start-3">{text}</dd></div>)}</dl>
            </div>
          </section>
        ))}
        <section>
          <h2 className="display text-3xl text-charcoal sm:text-4xl">Before and after the event</h2>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[["facilities/salon.jpg", "Salon and barbering"], ["facilities/treatment-room.jpg", "Beauty treatment room"], ["facilities/printing-shop.jpg", "Printing shop"], ["facilities/washroom.jpg", "Washroom"]].map(([src, cap]) => <figure key={src}><Photo src={`${IMG}/${src}`} alt={cap} className="aspect-[4/5] w-full" /><figcaption className="mt-2">{cap}</figcaption></figure>)}
          </div>
        </section>
      </div>
    </>
  );
}

export function About() {
  usePage("About us");
  const { business, halls } = useCtx();
  return (
    <>
      <PageHead eyebrow="About us" title={business.tagline} image="gallery/striped-block.jpg"><p>The Word Events Centre is an event venue in Achiaman, near Amasaman in Greater Accra.</p></PageHead>
      <Photo eager src={`${IMG}/gallery/courtyard-simon-dorcas.jpg`} alt="Two floors of halls facing the garden courtyard" className="aspect-[4/3] w-full sm:aspect-[21/9]" />
      <div className="wrap section grid gap-12 lg:grid-cols-12">
        <h2 className="display text-3xl text-charcoal sm:text-4xl lg:col-span-5">One address for the whole occasion</h2>
        <div className="space-y-5 text-lg lg:col-span-6 lg:col-start-7">
          <p>We host weddings, conferences, church programmes and family celebrations in five halls: {halls.map((h) => h.name).join(", ").replace(/, ([^,]*)$/, " and $1")}. The smallest suits 100 guests. The largest seats 500.</p>
          <p>The halls look onto a planted courtyard, and much of what an event needs is already here: seating, sound, decoration, security, backup power, a salon, a barbering shop and a printing shop.</p>
          <p>We welcome you with the words that greet every visitor to our site: God first.</p>
          <div className="flex flex-wrap gap-3 pt-3"><Button asChild><Link to="/halls">Explore our halls</Link></Button><Button asChild variant="outline"><Link to="/contact">Arrange a visit</Link></Button></div>
        </div>
      </div>
      <VideoTour />
    </>
  );
}

export function Contact() {
  usePage("Contact");
  const { business: b } = useCtx();
  return (
    <>
      <PageHead eyebrow="Contact" title="Come and see the halls" image="hero/street-front.jpg" position="50% 70%"><p>Call, send a WhatsApp or visit us in person.</p></PageHead>
      <div className="wrap section grid gap-14 lg:grid-cols-12">
        <div className="space-y-8 lg:col-span-5">
          {[
            [Phone, "Phone", <a className="link text-xl font-semibold" href={`tel:${b.phone}`}>{localPhone(b.phone)}</a>],
            [MessageCircle, "WhatsApp", <a className="link text-xl font-semibold" href={waLink(b.whatsapp, "Hello, I would like to ask about booking a hall at The Word Events Centre.")} target="_blank" rel="noreferrer">{localPhone(b.whatsapp)}</a>],
            [MapPin, "Location", <><p>{b.address}</p><p className="text-taupe">Google Maps code {b.plusCode}</p></>],
            [Clock, "Hours", <><p>{b.openingInfo}</p><p className="text-taupe">Call ahead if you would like to view a hall.</p></>],
          ].map(([I, label, body]: any) => <div key={label} className="grid grid-cols-[2rem_1fr] gap-3"><I className="mt-1 size-5 text-bronze" strokeWidth={1.6} aria-hidden /><div><h2 className="font-semibold">{label}</h2>{body}</div></div>)}
        </div>
        <div className="lg:col-span-6 lg:col-start-7"><h2 className="display mb-6 text-3xl text-charcoal">Send a message</h2><ContactForm /></div>
      </div>
      <div className="relative bg-cream">
        <iframe title="Map showing The Word Events Centre" className="h-[28rem] w-full" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://www.google.com/maps?q=${encodeURIComponent(b.plusCode)}&z=16&output=embed`} />
        <div className="wrap py-5 lg:absolute lg:inset-x-0 lg:bottom-6 lg:py-0"><Button asChild size="lg"><a href={b.directionsUrl} target="_blank" rel="noreferrer"><MapPin /> Get directions</a></Button></div>
      </div>
    </>
  );
}

export function NotFound() {
  usePage("Page not found");
  return <div className="wrap section text-center"><h1 className="display text-4xl text-charcoal">We could not find that page</h1><p className="mt-3 text-taupe">It may have moved. Try the halls or go back to the start.</p><div className="mt-7 flex justify-center gap-3"><Button asChild><Link to="/halls">See the halls</Link></Button><Button asChild variant="outline"><Link to="/">Home</Link></Button></div></div>;
}
