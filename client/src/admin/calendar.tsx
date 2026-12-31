import { Ban, ChevronLeft, ChevronRight, Plus, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status";
import { api, STATUS, type Hall, type Status } from "@/lib/api";
import { addDays, clock, cn, isoDay, longDate, monthCells, monthName, shiftMonth, shortDate, stamp } from "@/lib/utils";
import { Confirm, FormEnd, Load, Page, Panel, useAdmin, useCan, useSave } from "./kit";

type Ev = { id: number; reference: string; contactName: string; eventType: string; status: Status; startsAt: string; endsAt: string; guestCount: number; hallId: number; hall: { name: string } };
type Block = { id: number; hallId: number | null; startsAt: string; endsAt: string; reason: string; hall: { name: string } | null };
const TONE: Record<Status, string> = { PENDING: "bg-[#fbeecb] border-[#c99a2e]", AWAITING_PAYMENT: "bg-[#dfe8f6] border-[#4a75b3]", CONFIRMED: "bg-[#d6ebdd] border-[#1c5540]", COMPLETED: "bg-[#eceae3] border-[#8b908a]", CANCELLED: "" };
/** The last moment counts, so an event ending at midnight stays on its own day. */
const covers = (e: { startsAt: string; endsAt: string }, day: string) => isoDay(e.startsAt) <= day && isoDay(new Date(Date.parse(e.endsAt) - 1)) >= day;

const span = (b: Block) => {
  const last = new Date(Date.parse(b.endsAt) - 1);
  if (b.startsAt.slice(11, 16) === "00:00" && b.endsAt.slice(11, 16) === "00:00") return isoDay(b.startsAt) === isoDay(last) ? shortDate(b.startsAt) : `${shortDate(b.startsAt)} to ${shortDate(last)}`;
  return `${stamp(b.startsAt)} to ${stamp(b.endsAt)}`;
};

export default function Calendar() {
  const can = useCan();
  const [month, setMonth] = useState(isoDay().slice(0, 7));
  const [hallId, setHallId] = useState("");
  const [day, setDay] = useState(isoDay());
  const [blocking, setBlocking] = useState(false);
  const [removing, setRemoving] = useState<Block | null>(null);
  const cells = monthCells(month);
  const last = cells.at(-1)!;
  const q = useAdmin<{ bookings: Ev[]; blocks: Block[] }>(`/calendar?from=${month}-01&to=${last}`);
  const halls = useAdmin<Hall[]>("/halls");
  const open = halls.data?.filter((h) => h.active && (!hallId || h.id === Number(hallId))) ?? [];
  const evs = q.data?.bookings.filter((b) => !hallId || b.hallId === Number(hallId)) ?? [];
  const blocks = q.data?.blocks.filter((b) => !hallId || b.hallId === null || b.hallId === Number(hallId)) ?? [];
  const blocksOn = (d: string) => blocks.filter((b) => covers(b, d));
  const evsOn = (d: string) => evs.filter((e) => covers(e, d));
  const unblock = useSave((id: number) => api(`/admin/blocks/${id}`, { method: "DELETE" }), "Dates reopened", () => setRemoving(null));
  const go = (n: number) => { const m = shiftMonth(month, n); setMonth(m); setDay(m === isoDay().slice(0, 7) ? isoDay() : `${m}-01`); };
  const freeOn = (d: string) => open.filter((h) => !evsOn(d).some((e) => e.hallId === h.id) && !blocksOn(d).some((b) => b.hallId === null || b.hallId === h.id));
  return (
    <Page title="Calendar" sub="Pick a day to see its events and which halls are free." actions={can("calendar.block") && <Button variant="outline" onClick={() => setBlocking(true)}><Ban /> Block dates</Button>}>
      <div className="grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
        <Panel flush>
          <div className="flex flex-wrap items-center gap-3 p-4">
            <div className="flex items-center gap-1"><Button variant="ghost" size="icon" aria-label="Previous month" onClick={() => go(-1)}><ChevronLeft /></Button><p className="min-w-40 text-center text-lg font-semibold" aria-live="polite">{monthName(month)}</p><Button variant="ghost" size="icon" aria-label="Next month" onClick={() => go(1)}><ChevronRight /></Button></div>
            <Button variant="outline" size="sm" onClick={() => { setMonth(isoDay().slice(0, 7)); setDay(isoDay()); }}>Today</Button>
            <Select aria-label="Hall" className="ml-auto h-10 w-auto max-sm:w-full" value={hallId} onChange={(e) => setHallId(e.target.value)}><option value="">All halls</option>{halls.data?.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select>
          </div>
          <Load q={q}>
            <div className="grid grid-cols-7 border-t text-center text-sm font-semibold" aria-hidden>{["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <span key={d} className="py-2">{d}</span>)}</div>
            <div className="grid grid-cols-7 gap-px border-t bg-line">
              {[...cells, ...Array((7 - (cells.length % 7)) % 7).fill(null)].map((d: string | null, i) => {
                if (!d) return <span key={i} className="bg-ivory/50" />;
                const e = evsOn(d), b = blocksOn(d);
                return (
                  <button key={d} onClick={() => setDay(d)} aria-pressed={d === day} aria-label={`${longDate(d)}. ${e.length} events${b.length ? ", some halls blocked" : ""}`} className={cn("flex min-h-16 min-w-0 flex-col items-stretch gap-1 bg-white p-1 text-left hover:bg-cream/40 sm:min-h-28 sm:p-1.5", d === day && "relative z-10 ring-2 ring-bronze")}>
                    <span className={cn("tnum grid size-7 place-items-center self-start rounded-full text-sm", d === isoDay() && "bg-charcoal font-semibold text-ivory")}>{Number(d.slice(8))}</span>
                    {b.length > 0 && <span className="truncate border-l-3 border-danger bg-[#f7dfdb] px-1 text-xs leading-5 max-sm:h-1.5 max-sm:text-[0px]">Blocked{b[0]!.hall ? `: ${b[0]!.hall.name}` : ": all halls"}</span>}
                    {e.slice(0, 3).map((x) => <span key={x.id} className={cn("truncate border-l-3 px-1 text-xs leading-5 max-sm:h-1.5 max-sm:text-[0px]", TONE[x.status])}>{x.hall.name}</span>)}
                    {e.length > 3 && <span className="text-xs text-taupe max-sm:hidden">{e.length - 3} more</span>}
                  </button>
                );
              })}
            </div>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 p-4 text-sm">{(["PENDING", "AWAITING_PAYMENT", "CONFIRMED", "COMPLETED"] as Status[]).map((s) => <li key={s} className="flex items-center gap-2"><i className={cn("h-3.5 w-5 border-l-3", TONE[s])} /> {STATUS[s]}</li>)}<li className="flex items-center gap-2"><i className="h-3.5 w-5 border-l-3 border-danger bg-[#f7dfdb]" /> Blocked</li></ul>
          </Load>
        </Panel>
        <Panel title={longDate(day)} className="xl:sticky xl:top-20">
          <ul className="space-y-3">{evsOn(day).map((e) => <li key={e.id}><Link to={`/admin/bookings/${e.id}`} className={cn("block border-l-4 p-3 hover:brightness-97", TONE[e.status])}><span className="flex items-start justify-between gap-2 font-semibold">{e.hall.name}</span><span className="block text-[0.95rem]">{e.eventType}, {e.contactName}</span><span className="block text-sm">{clock(e.startsAt)} to {clock(e.endsAt)}, {e.guestCount} guests</span><StatusBadge status={e.status} className="mt-1.5 bg-white/70" /></Link></li>)}
            {blocksOn(day).map((b) => <li key={b.id} className="flex items-start justify-between gap-3 border-l-4 border-danger bg-[#f7dfdb] p-3"><span><strong className="block">{b.hall?.name ?? "All halls"} blocked</strong><span className="block text-[0.95rem]">{b.reason}</span><span className="text-sm">{span(b)}</span></span>{can("calendar.block") && <button aria-label="Reopen these dates" className="grid size-8 place-items-center rounded-sm hover:bg-white/60" onClick={() => setRemoving(b)}><X className="size-4" /></button>}</li>)}</ul>
          {!evsOn(day).length && !blocksOn(day).length && <p className="text-taupe">Nothing booked.</p>}
          <h3 className="mt-5 border-t pt-4 font-semibold">Halls with nothing on</h3>
          {freeOn(day).length ? <ul className="mt-2 space-y-1">{freeOn(day).map((h) => <li key={h.id} className="flex items-center justify-between gap-3"><span>{h.name}</span>{can("bookings.create") && day >= isoDay() && <Button asChild variant="ghost" size="sm"><Link to={`/admin/bookings?new=1&date=${day}&hall=${h.id}`} aria-label={`Book ${h.name}`}><Plus /> Book</Link></Button>}</li>)}</ul> : <p className="mt-2 text-taupe">Every hall has an event or is blocked.</p>}
        </Panel>
      </div>
      <Dialog open={blocking} onOpenChange={setBlocking} title="Block dates" description="Customers will not be able to choose these dates.">{blocking && <BlockForm halls={halls.data ?? []} day={day < isoDay() ? isoDay() : day} hallId={hallId} onDone={() => setBlocking(false)} />}</Dialog>
      <Confirm open={!!removing} onClose={() => setRemoving(null)} title="Reopen these dates?" text={`${removing?.hall?.name ?? "All halls"} will be bookable again: ${removing ? span(removing) : ""}.`} action="Reopen dates" busy={unblock.isPending} onConfirm={() => removing && unblock.mutate(removing.id)} />
    </Page>
  );
}

function BlockForm({ halls, day, hallId, onDone }: { halls: Hall[]; day: string; hallId: string; onDone: () => void }) {
  const [f, setF] = useState({ hallId, startDate: day, endDate: day, startTime: "", endTime: "", reason: "" });
  const save = useSave(() => api("/admin/blocks", { method: "POST", body: { ...f, hallId: f.hallId ? Number(f.hallId) : null } }), "Dates blocked", onDone);
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Hall" className="sm:col-span-2"><Select value={f.hallId} onChange={(e) => setF({ ...f, hallId: e.target.value })}><option value="">All halls</option>{halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></Field>
        <Field label="First day" error={save.fields.startDate}><Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value, endDate: e.target.value > f.endDate ? e.target.value : f.endDate })} /></Field>
        <Field label="Last day" error={save.fields.endDate}><Input type="date" min={f.startDate} max={addDays(f.startDate || isoDay(), 366)} value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} /></Field>
        <Field label="From (optional)" error={save.fields.startTime}><Input type="time" step={1800} value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} /></Field>
        <Field label="Until (optional)" hint="Leave the times empty to block whole days." error={save.fields.endTime}><Input type="time" step={1800} value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} /></Field>
        <Field label="Reason (staff only)" error={save.fields.reason} className="sm:col-span-2"><Input placeholder="Maintenance, private use" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      </div>
      <FormEnd onCancel={onDone} busy={save.isPending} label="Block dates" />
    </form>
  );
}
