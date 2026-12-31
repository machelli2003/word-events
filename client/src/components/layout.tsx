import * as D from "@radix-ui/react-dialog";
import { LoaderCircle, MapPin, Menu, MessageCircle, Phone, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { useReveal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { useSite, type Site } from "@/lib/api";
import { cn, localPhone, waLink } from "@/lib/utils";

const LOGO = "/images/word-events-centre/branding/logo.jpg";
const NAV = [["/halls", "Halls"], ["/events", "Events"], ["/facilities", "Facilities"], ["/gallery", "Gallery"], ["/about", "About"], ["/contact", "Contact"]] as const;

/** Sets the page's title and description for browsers, search engines and shared links. */
export function usePage(title: string, description?: string) {
  const seo = useSite().data?.business;
  useEffect(() => {
    document.title = title === "Home" ? (seo?.seoTitle ?? "The Word Events Centre") : `${title} | The Word Events Centre`;
    const text = description ?? seo?.seoDescription;
    const url = location.origin + location.pathname;
    for (const [selector, value] of [['meta[name="description"]', text], ['meta[property="og:description"]', text], ['meta[property="og:title"]', document.title], ['meta[property="og:url"]', url]]) if (value) document.querySelector(selector!)?.setAttribute("content", value);
    document.querySelector('link[rel="canonical"]')?.setAttribute("href", url);
  }, [title, description, seo]);
}

export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    // A booking link carries its private key after the #, which is not a place on the page.
    const target = hash && document.getElementById(hash.slice(1));
    if (target) target.scrollIntoView();
    else scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, hash]);
  return null;
}

export const Logo = ({ className }: { className?: string }) => <img src={LOGO} alt="The Word Events Centre" width={490} height={530} className={cn("h-16 w-auto bg-white", className)} />;

/** The centre's own logo beside its name, set the way the hotel site sets its name. */
export const Wordmark = ({ dark }: { dark?: boolean }) => (
  <span className="flex items-center gap-3">
    <img src={LOGO} alt="" width={490} height={530} className="h-11 w-auto bg-white p-0.5" />
    <span className={cn("font-serif text-[0.95rem] leading-tight tracking-[0.16em] uppercase transition-colors sm:text-[1.05rem]", dark ? "text-ivory" : "text-charcoal")}>The Word<span className={cn("block text-[0.72em] tracking-[0.2em]", dark ? "text-champagne" : "text-bronze")}>Events Centre</span></span>
  </span>
);

/** Pages that open on a full-width photograph, where the header starts clear. */
const PHOTO_PAGES = ["/", "/halls", "/events", "/facilities", "/gallery", "/about", "/contact", "/book", "/find-booking", "/packages", "/privacy", "/terms"];

function Header({ phone }: { phone: string }) {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const check = () => setScrolled(scrollY > 40);
    check();
    addEventListener("scroll", check, { passive: true });
    return () => removeEventListener("scroll", check);
  }, []);
  const photo = PHOTO_PAGES.includes(pathname);
  const clear = photo && !scrolled;
  return (
    <header className={cn("inset-x-0 top-0 z-40 transition-[background-color,padding,border-color] duration-300 print:hidden", photo ? "fixed" : "sticky", clear ? "on-dark border-b border-transparent py-5" : "border-b bg-ivory py-3")}>
      <div className="wrap flex items-center justify-between gap-6">
        <Link to="/" aria-label="The Word Events Centre, home"><Wordmark dark={clear} /></Link>
        <nav aria-label="Main" className="hidden items-center gap-7 xl:flex">
          {([["/", "Home"], ...NAV] as const).map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => cn("navlink font-label text-base tracking-[0.06em] uppercase transition-colors", clear ? "text-ivory/85 hover:text-ivory" : "text-charcoal/80 hover:text-charcoal", isActive && (clear ? "text-ivory" : "text-charcoal"))}>{label}</NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-1 sm:gap-3">
          <Button asChild variant={clear ? "light" : "outline"} className="max-sm:hidden"><Link to="/book">Book your event</Link></Button>
          <D.Root open={open} onOpenChange={setOpen}>
            <D.Trigger className={cn("grid size-11 place-items-center xl:hidden", clear ? "text-ivory" : "text-charcoal")} aria-label="Open menu"><Menu /></D.Trigger>
            <D.Portal>
              <D.Overlay className="animate-fade fixed inset-0 z-50 bg-charcoal-deep/70" />
              <D.Content aria-describedby={undefined} className="site on-dark animate-fade fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col overflow-y-auto bg-charcoal-deep p-6 text-ivory">
                <div className="flex items-center justify-between"><D.Title className="eyebrow">Menu</D.Title><D.Close className="grid size-11 place-items-center hover:text-champagne" aria-label="Close menu"><X /></D.Close></div>
                <nav aria-label="Mobile" className="mt-4 flex flex-col">{([["/", "Home"], ...NAV] as const).map(([to, label]) => <Link key={to} to={to} className="display border-b border-ivory/15 py-3.5 text-2xl hover:text-champagne">{label}</Link>)}</nav>
                <div className="mt-8 grid gap-3">
                  <Button asChild variant="gold" size="lg"><Link to="/book">Book your event</Link></Button>
                  <Button asChild variant="light" size="lg"><a href={`tel:${phone}`}><Phone /> {localPhone(phone)}</a></Button>
                  <Link to="/find-booking" className="textlink mx-auto mt-4">Find my booking</Link>
                </div>
              </D.Content>
            </D.Portal>
          </D.Root>
        </div>
      </div>
    </header>
  );
}

function Footer({ business: b, halls }: Site) {
  const line = "flex gap-3 text-ivory/70 hover:text-champagne";
  return (
    <footer className="on-dark bg-charcoal-deep text-sm text-ivory print:hidden">
      <div className="wrap grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.4fr] lg:py-20">
        <div>
          <Wordmark dark />
          <p className="mt-5 max-w-xs leading-relaxed text-ivory/65">{b.heroText}</p>
          <p className="display mt-5 max-w-64 text-lg text-champagne">{b.tagline}</p>
        </div>
        <div>
          <h2 className="eyebrow">Navigation</h2>
          <ul className="mt-5 space-y-3">{[["/", "Home"], ...NAV, ["/book", "Book your event"], ["/find-booking", "Find my booking"]].map(([to, label]) => <li key={to}><Link className="text-ivory/70 hover:text-champagne" to={to!}>{label}</Link></li>)}</ul>
        </div>
        <div>
          <h2 className="eyebrow">Our halls</h2>
          <ul className="mt-5 space-y-3">{halls.map((h) => <li key={h.id}><Link className="text-ivory/70 hover:text-champagne" to={`/halls/${h.slug}`}>{h.name}</Link></li>)}</ul>
        </div>
        <div>
          <h2 className="eyebrow">Contact</h2>
          <ul className="mt-5 space-y-3">
            <li><a className={line} href={`tel:${b.phone}`}><Phone className="mt-0.5 size-4 shrink-0 text-champagne" aria-hidden /> {localPhone(b.phone)}</a></li>
            <li><a className={line} href={waLink(b.whatsapp)} target="_blank" rel="noreferrer"><MessageCircle className="mt-0.5 size-4 shrink-0 text-champagne" aria-hidden /> WhatsApp</a></li>
            <li><a className={line} href={b.directionsUrl} target="_blank" rel="noreferrer"><MapPin className="mt-0.5 size-4 shrink-0 text-champagne" aria-hidden /> {b.address}</a></li>
          </ul>
          <p className="mt-5 text-ivory/70">{b.openingInfo}.</p>
          <p className="mt-4 flex gap-5">{([["Instagram", b.instagram], ["Facebook", b.facebook], ["TikTok", b.tiktok]] as const).map(([name, url]) => url && <a key={name} className="text-ivory/70 hover:text-champagne" href={url} target="_blank" rel="noreferrer">{name}</a>)}</p>
        </div>
      </div>
      <div className="border-t border-ivory/10">
        <div className="wrap flex flex-wrap justify-between gap-x-8 gap-y-2 py-6 pr-24 text-xs text-ivory/60">
          <p>© {new Date().getFullYear()} {b.businessName}. Website by Machellix.</p>
          <p className="flex gap-6"><Link to="/privacy" className="hover:text-ivory">Privacy</Link><Link to="/terms" className="hover:text-ivory">Terms</Link><Link to="/admin/login" className="hover:text-ivory">Staff sign in</Link></p>
        </div>
      </div>
    </footer>
  );
}

export function SiteLayout() {
  const { pathname } = useLocation();
  useReveal();
  const { data, isPending, isError, refetch } = useSite();
  if (isPending) return <div className="grid min-h-dvh place-items-center"><LoaderCircle className="size-8 animate-spin text-bronze" aria-label="Loading" /></div>;
  if (isError) return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div><Logo className="mx-auto mb-6 h-28" /><h1 className="display text-3xl">The site could not load</h1><p className="mt-2 text-taupe">Check your connection, or call us on 024 932 3268.</p><Button className="mt-6" onClick={() => void refetch()}>Try again</Button></div>
    </div>
  );
  const { business: b, halls } = data;
  const facts = { "@context": "https://schema.org", "@type": "EventVenue", name: b.businessName, description: b.seoDescription, telephone: b.phone, url: location.origin, image: new URL(b.heroImage.url, location.origin).href, hasMap: b.directionsUrl, address: { "@type": "PostalAddress", streetAddress: b.address, addressLocality: "Amasaman", addressRegion: "Greater Accra", addressCountry: "GH" }, maximumAttendeeCapacity: Math.max(0, ...halls.map((h) => h.capacityMax)), openingHours: "Mo-Su 00:00-24:00", sameAs: [b.instagram, b.facebook, b.tiktok].filter(Boolean) };
  return (
    <div className="site">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(facts).replace(/</g, "\\u003c") }} />
      <a href="#main" className="sr-only z-50 bg-champagne p-3 font-semibold focus:not-sr-only focus:fixed">Skip to content</a>
      <Header phone={data.business.phone} />
      <main id="main"><div key={pathname} className="animate-page"><Outlet context={data} /></div></main>
      <Footer {...data} />
      {!pathname.startsWith("/book") && <a href={waLink(data.business.whatsapp, "Hello, I would like to ask about booking a hall at The Word Events Centre.")} target="_blank" rel="noreferrer" aria-label="Chat with us on WhatsApp" className="halo fixed right-5 bottom-5 z-30 grid size-14 place-items-center rounded-full bg-[#1faa53] text-white shadow-lg transition-transform hover:scale-105 print:hidden"><MessageCircle className="size-6" /></a>}
    </div>
  );
}

export function PageHead({ title, image, position, children }: { title: string; image: string; position?: string; children?: ReactNode }) {
  return (
    <section className="on-dark relative flex min-h-[30rem] items-end overflow-hidden bg-charcoal-deep text-ivory lg:h-[58vh]">
      <img src={`/images/word-events-centre/${image}`} alt="" className="absolute inset-0 size-full object-cover" style={{ objectPosition: position }} fetchPriority="high" />
      <div className="absolute inset-0 bg-charcoal-deep/60" />
      <div className="wrap relative pt-36 pb-14 lg:pb-16">
        <h1 className="display rise-in max-w-4xl text-4xl [animation-delay:120ms] sm:text-5xl lg:text-6xl">{title}</h1>
        {children && <div className="rise-in [animation-delay:240ms] mt-5 max-w-xl text-lg text-ivory/80">{children}</div>}
      </div>
    </section>
  );
}

export function SectionHead({ title, center, action }: { title: string; center?: boolean; action?: ReactNode }) {
  return (
    <div className={cn("reveal mb-12 lg:mb-14", center ? "mx-auto max-w-2xl text-center" : "flex flex-wrap items-end justify-between gap-6")}>
      <h2 className="display text-3xl sm:text-4xl lg:text-5xl">{title}</h2>
      {action}
    </div>
  );
}
