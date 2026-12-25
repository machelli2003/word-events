import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { cn, isoDay, longDate, monthCells, monthName, shiftMonth } from "@/lib/utils";

type Day = { date: string; status: "available" | "booked" | "blocked" | "closed" };
const WORD = { available: "available", booked: "already booked", blocked: "closed by the centre", closed: "not open for booking" };

export function Availability({ hall, value, onChange, maxMonths = 12 }: { hall: string; value?: string; onChange?: (day: string) => void; maxMonths?: number }) {
  const now = isoDay().slice(0, 7);
  const [month, setMonth] = useState(value?.slice(0, 7) ?? now);
  useEffect(() => { if (value) setMonth(value.slice(0, 7)); }, [value]);
  const { data, isPending, isError, refetch } = useQuery({ queryKey: ["availability", hall, month], queryFn: () => api<{ days: Day[] }>(`/public/halls/${hall}/availability?month=${month}`), staleTime: 5_000 });
  const status = new Map(data?.days.map((d) => [d.date, d.status]));
  const nav = "grid size-10 place-items-center rounded-sm hover:bg-charcoal/8 disabled:opacity-30";
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <button type="button" className={nav} onClick={() => setMonth(shiftMonth(month, -1))} disabled={month <= now} aria-label="Previous month"><ChevronLeft className="size-5" /></button>
        <p className="font-semibold" aria-live="polite">{monthName(month)}</p>
        <button type="button" className={nav} onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= shiftMonth(now, maxMonths)} aria-label="Next month"><ChevronRight className="size-5" /></button>
      </div>
      {isError ? (
        <div className="grid h-72 place-items-center text-center"><p>We could not load the dates. <button type="button" className="link" onClick={() => void refetch()}>Try again</button></p></div>
      ) : (
        <div className="relative">
          <div className="grid grid-cols-7 text-center text-sm text-taupe" aria-hidden>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="pb-2">{d}</span>)}</div>
          <div className={cn("grid grid-cols-7 gap-1", isPending && "opacity-40")}>
            {monthCells(month).map((day, i) => {
              if (!day) return <span key={i} />;
              const s = status.get(day) ?? "closed";
              const free = s === "available";
              const selected = day === value;
              const cell = cn("tnum grid h-11 w-full place-items-center rounded-sm text-[0.95rem]", s === "closed" && "text-taupe/60", s === "booked" && "bg-[#efdcd6] text-[#7d3228] line-through", s === "blocked" && "bg-line text-taupe line-through", free && "bg-free font-semibold text-free-ink", free && onChange && "hover:bg-free-ink hover:text-ivory", selected && "bg-charcoal! text-ivory!");
              const label = `${longDate(day)}, ${WORD[s]}`;
              return onChange ? (
                <button key={day} type="button" disabled={!free} aria-pressed={selected} aria-label={label} className={cell} onClick={() => onChange(day)}>{Number(day.slice(8))}</button>
              ) : (
                <span key={day} role="img" aria-label={label} className={cell}>{Number(day.slice(8))}</span>
              );
            })}
          </div>
          {isPending && <LoaderCircle className="absolute inset-0 m-auto size-6 animate-spin text-bronze" aria-label="Loading dates" />}
        </div>
      )}
      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-taupe">
        <li className="flex items-center gap-2"><i className="size-3.5 rounded-sm bg-free ring-1 ring-free-ink/30" /> Available</li>
        <li className="flex items-center gap-2"><i className="size-3.5 rounded-sm bg-[#e3bdb3]" /> Booked</li>
        <li className="flex items-center gap-2"><i className="size-3.5 rounded-sm bg-[#c9c4b5]" /> Closed</li>
      </ul>
    </div>
  );
}
