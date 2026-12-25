import { Link } from "react-router-dom";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import type { Hall } from "@/lib/api";
import { cn, ghs } from "@/lib/utils";

export const capacity = (h: Hall) => `${h.capacityMin} to ${h.capacityMax} guests`;

export function HallTile({ hall, className, ratio = "aspect-[4/3]" }: { hall: Hall; className?: string; ratio?: string }) {
  return (
    <article className={cn("group flex flex-col", className)}>
      <Link to={`/halls/${hall.slug}`} className={cn("block overflow-hidden", ratio)} aria-label={`View ${hall.name}`}>
        <Photo src={hall.photos[0]?.url} alt={hall.photos[0]?.alt ?? hall.name} className="size-full" />
      </Link>
      <div className="mt-5 flex items-start justify-between gap-4">
        <h3 className="display text-xl">{hall.name}</h3>
        <p className="tnum shrink-0 text-right text-sm font-medium text-bronze">{ghs(hall.venuePrice + hall.cleaningFee)}<span className="block text-xs font-normal text-taupe">with cleaning</span></p>
      </div>
      <p className="mt-1 text-sm text-taupe">{hall.summary}</p>
      <p className="mt-3 text-sm text-taupe">{[capacity(hall), ...hall.facilities.slice(0, 3)].join(" · ")}</p>
      <div className="mt-auto flex items-center gap-6 pt-5">
        <Link to={`/halls/${hall.slug}`} className="textlink">View hall</Link>
        <Button asChild size="sm"><Link to={`/book?hall=${hall.slug}`}>Book now</Link></Button>
      </div>
    </article>
  );
}

export function PriceLines({ hall, className }: { hall: Hall; className?: string }) {
  return (
    <dl className={cn("tnum", className)}>
      <div className="flex justify-between gap-4 py-1"><dt className="text-taupe">Venue</dt><dd>{ghs(hall.venuePrice)}</dd></div>
      <div className="flex justify-between gap-4 py-1"><dt className="text-taupe">Cleaning</dt><dd>{ghs(hall.cleaningFee)}</dd></div>
      <div className="mt-1 flex items-baseline justify-between gap-4 border-t pt-2"><dt className="font-semibold">Total</dt><dd className="text-xl font-semibold text-charcoal">{ghs(hall.venuePrice + hall.cleaningFee)}</dd></div>
    </dl>
  );
}

export function HallRow({ hall, flip }: { hall: Hall; flip?: boolean }) {
  return (
    <article className="grid items-center gap-x-14 gap-y-6 lg:grid-cols-12">
      <Link to={`/halls/${hall.slug}`} className={cn("group relative block overflow-hidden lg:col-span-7", flip && "lg:order-2")} aria-label={`View ${hall.name}`}>
        <Photo src={hall.photos[0]?.url} alt={hall.photos[0]?.alt ?? hall.name} className="aspect-[3/2] w-full" />
      </Link>
      <div className="reveal lg:col-span-5">
        <p className="eyebrow">{capacity(hall)}</p>
        <h2 className="display mt-3 text-3xl sm:text-4xl">{hall.name}</h2>
        <p className="mt-3 text-taupe">{hall.description}</p>
        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-[0.95rem]">{hall.facilities.map((f) => <li key={f} className="flex items-center gap-2 before:size-1.5 before:bg-champagne">{f}</li>)}</ul>
        <PriceLines hall={hall} className="mt-5 max-w-sm" />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button asChild><Link to={`/halls/${hall.slug}`}>View details</Link></Button>
          <Button asChild variant="outline"><Link to={`/halls/${hall.slug}#availability`}>Check availability</Link></Button>
        </div>
      </div>
    </article>
  );
}
