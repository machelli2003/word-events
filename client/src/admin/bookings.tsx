import { ChevronLeft, ChevronRight, Plus, Printer, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status";
import { api, download, EVENT_TYPES, METHOD, METHODS, STATUS, type Hall, type Service, type Status } from "@/lib/api";
import { addDays, clock, ghs, isoDay, localPhone, longDate, shortDate, stamp, toPesewas, waLink } from "@/lib/utils";
import { Confirm, FormEnd, Load, Page, Panel, Table, useAdmin, useCan, useSave } from "./kit";

export type Row = { id: number; reference: string; contactName: string; contactPhone: string; contactEmail: string | null; eventType: string; guestCount: number; startsAt: string; endsAt: string; status: Status; total: number; paid: number; balance: number; hallId: number; hall: { name: string } };

export function Bookings() {
  const [params, setParams] = useSearchParams();
  const go = useNavigate();
  const can = useCan();
  const get = (k: string) => params.get(k) ?? "";
  const patch = (o: Record<string, string>) => setParams((p) => { for (const [k, v] of Object.entries(o)) v ? p.set(k, v) : p.delete(k); if (!("page" in o)) p.delete("page"); return p; }, { replace: true });
  const [search, setSearch] = useState(get("search"));
  useEffect(() => { const t = setTimeout(() => { if (search !== get("search")) patch({ search }); }, 300); return () => clearTimeout(t); }, [search]);
  const qs = new URLSearchParams(params); qs.delete("new"); qs.delete("date");
  const q = useAdmin<{ total: number; pages: number; rows: Row[] }>(`/bookings?${qs}`);
  const halls = useAdmin<Hall[]>("/halls");
  const page = Number(get("page") || 1);
  const filtered = ["search", "status", "hallId", "from", "to"].some(get);
  return (
    <Page title="Bookings" sub={q.data && `${q.data.total} ${filtered ? "matching" : "on record"}`} actions={can("bookings.create") && <Button onClick={() => patch({ new: "1" })}><Plus /> New booking</Button>}>
      <Panel className="mb-5">
        <div className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-6">
          <Field label="Search" className="lg:col-span-2"><Input type="search" placeholder="Name, phone, reference or event" value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
          <Field label="Status"><Select value={get("status")} onChange={(e) => patch({ status: e.target.value })}><option value="">Any status</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
          <Field label="Hall"><Select value={get("hallId")} onChange={(e) => patch({ hallId: e.target.value })}><option value="">All halls</option>{halls.data?.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></Field>
          <Field label="Event from"><Input type="date" value={get("from")} onChange={(e) => patch({ from: e.target.value })} /></Field>
          <Field label="Event to"><Input type="date" value={get("to")} onChange={(e) => patch({ to: e.target.value })} /></Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2"><span className="text-sm font-semibold">Order by</span><Select className="h-9 w-auto" value={get("sort") || "newest"} onChange={(e) => patch({ sort: e.target.value })}><option value="newest">Newest request</option><option value="event">Event date</option></Select></label>
          {filtered && <button className="link" onClick={() => { setSearch(""); setParams({}); }}>Clear filters</button>}
        </div>
      </Panel>
      <Load q={q}>
        <Panel flush>
          <Table rows={q.data?.rows ?? []} onRow={(b) => go(`/admin/bookings/${b.id}`)} empty={filtered ? "No bookings match these filters." : "No bookings yet. New requests from the website will appear here."} cols={[
            { head: "Customer", cell: (b) => <><Link to={`/admin/bookings/${b.id}`} className="font-semibold hover:underline">{b.contactName}</Link><span className="tnum block text-sm text-taupe">{b.reference}</span></> },
            { head: "Event", cell: (b) => <>{b.eventType}<span className="block text-sm text-taupe">{b.guestCount} guests</span></> },
            { head: "Hall", cell: (b) => <span className="whitespace-nowrap">{b.hall.name}</span> },
            { head: "Date", cell: (b) => <span className="whitespace-nowrap">{shortDate(b.startsAt)}<span className="block text-sm text-taupe">{clock(b.startsAt)} to {clock(b.endsAt)}</span></span> },
            { head: "Status", cell: (b) => <StatusBadge status={b.status} /> },
            { head: "Total", right: true, cell: (b) => ghs(b.total) },
            { head: "Balance", right: true, cell: (b) => (b.balance ? <strong>{ghs(b.balance)}</strong> : <span className="text-taupe">{["PENDING", "CANCELLED"].includes(b.status) ? "Not due" : "Paid"}</span>) },
          ]} />
          {q.data && q.data.pages > 1 && <div className="flex items-center justify-between border-t px-5 py-3"><span className="text-taupe">Page {page} of {q.data.pages}</span><span className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => patch({ page: String(page - 1) })}><ChevronLeft /> Previous</Button><Button variant="outline" size="sm" disabled={page >= q.data.pages} onClick={() => patch({ page: String(page + 1) })}>Next <ChevronRight /></Button></span></div>}
        </Panel>
      </Load>
      <Dialog open={!!get("new")} onOpenChange={() => patch({ new: "", date: "" })} title="New booking" wide>{get("new") && <BookingForm date={get("date")} hallId={get("hall")} onDone={(id) => (id ? go(`/admin/bookings/${id}`) : patch({ new: "", date: "" }))} />}</Dialog>
    </Page>
  );
}

type Refund = { id: string; amount: number; reason: string; status: "PENDING" | "PROCESSED" | "FAILED"; at: string; by: string };
type Payment = { id: number; amount: number; net: number; refundTotal: number; method: string; status: "PENDING" | "SUCCESS" | "FAILED" | "CANCELLED"; reference: string | null; note: string | null; createdAt: string; receivedAt: string | null; recordedBy: { name: string } | null; refunds: Refund[] };
type Detail = Row & { hallPrice: number; cleaningFee: number; servicesTotal: number; specialRequests: string | null; cancelReason: string | null; expiresAt: string | null; source: string; createdAt: string; customerId: number; hall: Hall; services: { serviceId: number | null; name: string; price: number | null }[]; payments: Payment[]; notes: { id: string; body: string; createdAt: string; author: { name: string } }[]; activities: { id: string; message: string; createdAt: string; user: { name: string } | null }[]; nextStatuses: Status[] };
const PAID = { PENDING: "Not finished", SUCCESS: "Received", FAILED: "Failed", CANCELLED: "Cancelled" };
type Line = { serviceId: number | null; name: string; price: string };

export function BookingForm({ booking: b, date, hallId, onDone }: { booking?: Detail; date?: string; hallId?: string; onDone: (id?: number) => void }) {
  const halls = useAdmin<Hall[]>("/halls");
  const services = useAdmin<Service[]>("/services");
  const [f, setF] = useState({
    hallId: b ? String(b.hallId) : (hallId ?? ""), eventType: b?.eventType ?? "", eventDate: b ? isoDay(b.startsAt) : (date ?? ""), startTime: b ? b.startsAt.slice(11, 16) : "10:00",
    hours: b ? String((Date.parse(b.endsAt) - Date.parse(b.startsAt)) / 3_600_000) : "6", guests: b ? String(b.guestCount) : "", fullName: b?.contactName ?? "", phone: b ? localPhone(b.contactPhone) : "", email: b?.contactEmail ?? "", requests: b?.specialRequests ?? "",
    hallPrice: b ? String(b.hallPrice / 100) : "", cleaningFee: b ? String(b.cleaningFee / 100) : "",
  });
  const [lines, setLines] = useState<Line[]>(b?.services.map((s) => ({ serviceId: s.serviceId, name: s.name, price: s.price === null ? "" : String(s.price / 100) })) ?? []);
  const hall = halls.data?.find((h) => h.id === Number(f.hallId));
  const hallPrice = b ? toPesewas(f.hallPrice) : (hall?.venuePrice ?? 0);
  const cleaning = b ? toPesewas(f.cleaningFee) : (hall?.cleaningFee ?? 0);
  const total = hallPrice + cleaning + lines.reduce((n, l) => n + (l.price.trim() ? toPesewas(l.price) : 0), 0);
  const save = useSave(
    () => api(b ? `/admin/bookings/${b.id}` : "/admin/bookings", { method: b ? "PUT" : "POST", body: {
      hallId: Number(f.hallId) || undefined, eventType: f.eventType, eventDate: f.eventDate, startTime: f.startTime, durationHours: Number(f.hours), guestCount: Number(f.guests), fullName: f.fullName, phone: f.phone, email: f.email.trim(), specialRequests: f.requests,
      ...(b ? { hallPrice, cleaningFee: cleaning } : {}), services: lines.map((l) => ({ serviceId: l.serviceId, name: l.name, price: l.price.trim() ? toPesewas(l.price) : null })),
    } }),
    b ? "Booking updated" : "Booking created", (r) => onDone(b ? undefined : r.id),
  );
  const e = save.fields;
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (ev: any) => setF({ ...f, [k]: ev.target.value }) });
  const pickHall = (id: string) => { const h = halls.data?.find((x) => x.id === Number(id)); setF({ ...f, hallId: id, ...(h && b ? { hallPrice: String(h.venuePrice / 100), cleaningFee: String(h.cleaningFee / 100) } : {}) }); };
  return (
    <form noValidate onSubmit={(ev) => { ev.preventDefault(); save.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-6">
        <Field label="Hall" error={e.hallId && "Choose a hall."} className="sm:col-span-3"><Select value={f.hallId} onChange={(ev) => pickHall(ev.target.value)}><option value="">Choose one</option>{halls.data?.filter((h) => h.active || h.id === b?.hallId).map((h) => <option key={h.id} value={h.id}>{h.name} ({h.capacityMin} to {h.capacityMax})</option>)}</Select></Field>
        <Field label="Event type" error={e.eventType} className="sm:col-span-3"><Select {...bind("eventType")}><option value="">Choose one</option>{EVENT_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
        <Field label="Date" error={e.eventDate} className="sm:col-span-2"><Input type="date" {...bind("eventDate")} /></Field>
        <Field label="Start time" error={e.startTime} className="sm:col-span-2"><Input type="time" step={1800} {...bind("startTime")} /></Field>
        <Field label="Hours" error={e.durationHours} className="sm:col-span-1"><Input type="number" min={1} max={24} {...bind("hours")} /></Field>
        <Field label="Guests" error={e.guestCount} className="sm:col-span-1"><Input type="number" min={1} {...bind("guests")} /></Field>
        <Field label="Customer name" error={e.fullName} className="sm:col-span-2"><Input {...bind("fullName")} /></Field>
        <Field label="Phone" error={e.phone} className="sm:col-span-2"><Input type="tel" {...bind("phone")} /></Field>
        <Field label="Email (optional)" error={e.email} className="sm:col-span-2"><Input type="email" {...bind("email")} /></Field>
        <Field label="Special requests" error={e.specialRequests} className="sm:col-span-6"><Textarea rows={2} {...bind("requests")} /></Field>
        {b && <><Field label="Hall price (GH₵)" error={e.hallPrice} className="sm:col-span-3"><Input inputMode="decimal" {...bind("hallPrice")} /></Field><Field label="Cleaning fee (GH₵)" error={e.cleaningFee} className="sm:col-span-3"><Input inputMode="decimal" {...bind("cleaningFee")} /></Field></>}
      </div>
      <fieldset className="mt-5 border-t pt-4">
        <legend className="sr-only">Extra services</legend>
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-semibold">Extra services</p>
          <Select aria-label="Add a service" className="h-9 w-auto" value="" onChange={(ev) => { const s = services.data?.find((x) => x.id === Number(ev.target.value)); if (s) setLines([...lines, { serviceId: s.id, name: s.name, price: s.price === null ? "" : String(s.price / 100) }]); }}><option value="">Add a service</option>{services.data?.filter((s) => s.active && !lines.some((l) => l.serviceId === s.id)).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></div>
        {lines.map((l, i) => <div key={i} className="mt-2 grid grid-cols-[1fr_8rem_2.5rem] items-center gap-2"><span>{l.name}</span>{b ? <Input inputMode="decimal" aria-label={`Price for ${l.name} in cedis`} placeholder="To quote" value={l.price} onChange={(ev) => setLines(lines.map((x, k) => (k === i ? { ...x, price: ev.target.value } : x)))} /> : <span className="tnum text-right">{l.price ? ghs(toPesewas(l.price)) : "To be quoted"}</span>}<Button variant="ghost" size="icon" aria-label={`Remove ${l.name}`} onClick={() => setLines(lines.filter((_, k) => k !== i))}><Trash2 /></Button></div>)}
        {!lines.length && <p className="mt-2 text-taupe">None added.</p>}
      </fieldset>
      <p className="tnum mt-5 flex justify-between border-t pt-4 text-lg font-semibold"><span>Total</span><span>{Number.isFinite(total) ? ghs(total) : "Check the prices"}</span></p>
      <FormEnd onCancel={() => onDone()} busy={save.isPending} label={b ? "Save changes" : "Create booking"} />
    </form>
  );
}

const ACTION: Partial<Record<Status, string>> = { AWAITING_PAYMENT: "Accept, ask for payment", CONFIRMED: "Confirm booking", COMPLETED: "Mark completed", PENDING: "Move back to pending" };
export function BookingDetail() {
  const { id } = useParams();
  const can = useCan();
  const q = useAdmin<Detail>(`/bookings/${id}`);
  const b = q.data;
  const [modal, setModal] = useState<"edit" | "pay" | "cancel" | null>(null);
  const [refunding, setRefunding] = useState<Payment | null>(null);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const status = useSave((v: { status: Status; reason?: string }) => api(`/admin/bookings/${id}/status`, { method: "POST", body: v }), (_r, v) => `Booking is now ${STATUS[v.status].toLowerCase()}`, () => { setModal(null); setReason(""); });
  const addNote = useSave(() => api(`/admin/bookings/${id}/notes`, { method: "POST", body: { body: note } }), "Note added", () => setNote(""));
  const check = useSave((pid: number) => api(`/admin/bookings/${id}/payments/${pid}/check`, { method: "POST" }), "Checked with Paystack");
  const receipt = useSave((p: Payment) => download(`/admin/bookings/${id}/payments/${p.id}/receipt`, `receipt-${b!.reference}-${p.id}.pdf`), "Receipt saved");
  const manage = can("bookings.manage");
  const forward = b?.nextStatuses.filter((s) => s !== "CANCELLED" && !(s === "COMPLETED" && Date.parse(b.startsAt) > Date.now())) ?? [];
  const label = (s: Status) => (b?.status === "CANCELLED" ? "Reopen booking" : b?.status === "COMPLETED" ? "Undo completed" : b?.status === "CONFIRMED" && s === "AWAITING_PAYMENT" ? "Back to awaiting payment" : ACTION[s]);
  const D = ({ k, children }: any) => <div className="grid grid-cols-[7.5rem_1fr] gap-3 py-1.5"><dt className="text-taupe">{k}</dt><dd className="min-w-0 break-words">{children}</dd></div>;
  return (
    <Load q={q} rows={10}>
      {b && (
        <Page title={`${b.eventType}, ${b.contactName}`} sub={<span className="flex flex-wrap items-center gap-3"><Link to="/admin/bookings" className="link">All bookings</Link><span className="tnum">{b.reference}</span><StatusBadge status={b.status} /></span>}
          actions={<><Button variant="outline" onClick={() => print()}><Printer /> Print</Button>{manage && b.status !== "CANCELLED" && <Button variant="outline" onClick={() => setModal("edit")}>Edit details</Button>}{!manage && b.balance > 0 && can("payments.record") && <Button variant="gold" onClick={() => setModal("pay")}>Record payment</Button>}</>}>
          {manage && (
            <Panel className="mb-6 print:hidden"><div className="flex flex-wrap items-center gap-3">
              {b.status === "PENDING" && <p className="mr-auto font-semibold">This request is waiting for a decision.</p>}
              {b.expiresAt && <p className="w-full text-taupe">The date is held until {stamp(b.expiresAt)}. After that this booking cancels itself.</p>}
              {b.status === "CANCELLED" && <p className="mr-auto">Cancelled{b.cancelReason ? `: ${b.cancelReason}` : "."}</p>}
              {forward.map((s, i) => <Button key={s} variant={i === 0 && !["COMPLETED", "CANCELLED"].includes(b.status) && s !== "AWAITING_PAYMENT" || b.status === "PENDING" && s === "AWAITING_PAYMENT" ? "primary" : "outline"} busy={status.isPending && status.variables?.status === s} onClick={() => status.mutate({ status: s })}>{label(s)}</Button>)}
              {b.balance > 0 && can("payments.record") && <Button variant="gold" onClick={() => setModal("pay")}>Record payment</Button>}
              {b.nextStatuses.includes("CANCELLED") && <Button variant="dangerGhost" className="sm:ml-auto" onClick={() => setModal("cancel")}>{b.status === "PENDING" ? "Reject request" : "Cancel booking"}</Button>}
            </div></Panel>
          )}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <Panel><div className="grid gap-6 sm:grid-cols-[13rem_1fr]"><Photo src={b.hall.photos[0]?.url} alt={b.hall.name} className="aspect-[4/3] w-full rounded-sm" />
                <dl><D k="Hall">{b.hall.name}</D><D k="Date">{longDate(b.startsAt)}</D><D k="Time">{clock(b.startsAt)} to {clock(b.endsAt)}{isoDay(b.startsAt) !== isoDay(b.endsAt) && " the next day"}</D><D k="Guests">{b.guestCount} <span className="text-taupe">(hall holds {b.hall.capacityMax})</span></D><D k="Booked by">{b.contactName}</D><D k="Phone"><a className="link tnum" href={`tel:${b.contactPhone}`}>{localPhone(b.contactPhone)}</a> <a className="link ml-3" href={waLink(b.contactPhone, `Hello ${b.contactName}, this is The Word Events Centre about your booking ${b.reference}.`)} target="_blank" rel="noreferrer">WhatsApp</a></D>{b.contactEmail && <D k="Email"><a className="link" href={`mailto:${b.contactEmail}`}>{b.contactEmail}</a></D>}<D k="Requests">{b.specialRequests ?? <span className="text-taupe">None</span>}</D><D k="Received">{stamp(b.createdAt)}, {b.source === "STAFF" ? "entered by staff" : "from the website"}</D><D k="Record"><Link className="link" to={`/admin/customers/${b.customerId}`}>Customer history</Link></D></dl></div></Panel>
              <Panel title="Payments" flush>
                <Table rows={b.payments} empty={b.status === "PENDING" ? "Accept the booking before taking a payment." : "No payments yet."} cols={[
                  { head: "Date", cell: (p) => shortDate(p.receivedAt ?? p.createdAt) },
                  { head: "Method", cell: (p) => <>{METHOD[p.method]}{(p.reference || p.note) && <span className="block text-sm break-all text-taupe">{[p.reference, p.note].filter(Boolean).join(", ")}</span>}{p.refunds.map((r) => <span key={r.id} className="block text-sm text-taupe">Refund {ghs(r.amount)}, {{ PENDING: "waiting for Paystack", PROCESSED: "done", FAILED: "failed" }[r.status]}: {r.reason}</span>)}</> },
                  { head: "Status", cell: (p) => <>{PAID[p.status]}<span className="block text-sm text-taupe">{p.recordedBy?.name ?? "Customer"}</span></> },
                  { head: "Amount", right: true, cell: (p) => <span className={p.status === "SUCCESS" ? "font-semibold" : "text-taupe"}>{ghs(p.amount)}</span> },
                  { head: "", right: true, className: "print:hidden", cell: (p) => <span className="flex justify-end gap-3 text-sm">
                    {p.status === "SUCCESS" && <button className="link" onClick={() => receipt.mutate(p)}>Receipt</button>}
                    {can("payments.record") && p.method === "PAYSTACK" && (p.status === "PENDING" || p.refunds.some((r) => r.status === "PENDING")) && <button className="link" onClick={() => check.mutate(p.id)}>Check</button>}
                    {can("payments.refund") && p.status === "SUCCESS" && p.refundTotal < p.amount && <button className="font-medium text-danger hover:underline" onClick={() => setRefunding(p)}>Refund</button>}
                  </span> },
                ]} />
              </Panel>
              <Panel title="Internal notes" className="print:hidden">
                <form className={can("bookings.create") ? "flex flex-col gap-2 sm:flex-row" : "hidden"} onSubmit={(e) => { e.preventDefault(); if (note.trim()) addNote.mutate(); }}><Input aria-label="New note" placeholder="Only staff can see notes" maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /><Button type="submit" variant="outline" busy={addNote.isPending} disabled={!note.trim()}>Add note</Button></form>
                <ul className="mt-4 space-y-3">{b.notes.map((n) => <li key={n.id} className="border-l-2 border-champagne pl-3"><p className="whitespace-pre-wrap">{n.body}</p><p className="text-sm text-taupe">{n.author.name}, {stamp(n.createdAt)}</p></li>)}</ul>
              </Panel>
            </div>
            <div className="space-y-6">
              <Panel title="Cost"><dl className="tnum space-y-2">
                {[["Hall price", ghs(b.hallPrice)], ["Cleaning fee", ghs(b.cleaningFee)], ...b.services.map((s) => [s.name, s.price === null ? "To be quoted" : ghs(s.price)])].map(([k, v], i) => <div key={i} className="flex justify-between gap-4"><dt className="text-taupe">{k}</dt><dd>{v}</dd></div>)}
                <div className="flex justify-between gap-4 border-t pt-2 font-semibold"><dt>Total</dt><dd>{ghs(b.total)}</dd></div><div className="flex justify-between gap-4"><dt className="text-taupe">Received</dt><dd>{ghs(b.paid)}</dd></div>
                <div className="flex items-baseline justify-between gap-4 border-t pt-2"><dt className="font-semibold">Outstanding</dt><dd className="text-xl font-semibold text-charcoal">{ghs(b.balance)}</dd></div>
                {b.status === "PENDING" && <p className="text-sm text-taupe">Nothing is owed until you accept the request.</p>}
                {b.services.some((s) => s.price === null) && manage && <p className="text-sm text-taupe">Use Edit details to add the price of quoted services.</p>}
              </dl></Panel>
              <Panel title="History" className="print:hidden"><ol className="space-y-3">{b.activities.map((a) => <li key={a.id}><p>{a.message}</p><p className="text-sm text-taupe">{stamp(a.createdAt)}, {a.user?.name ?? "Website"}</p></li>)}</ol></Panel>
            </div>
          </div>
          <Dialog open={modal === "edit"} onOpenChange={() => setModal(null)} title="Edit booking" wide>{modal === "edit" && <BookingForm booking={b} onDone={() => setModal(null)} />}</Dialog>
          <Dialog open={modal === "pay"} onOpenChange={() => setModal(null)} title="Record a payment" description={`${ghs(b.balance)} is outstanding on this booking.`}>{modal === "pay" && <PayForm id={b.id} balance={b.balance} onDone={() => setModal(null)} />}</Dialog>
          <Confirm open={modal === "cancel"} onClose={() => setModal(null)} title={b.status === "PENDING" ? "Reject this request?" : "Cancel this booking?"} text={`${b.hall.name} on ${shortDate(b.startsAt)} becomes available again.${b.paid ? ` ${ghs(b.paid)} has been received. Refund it from the payments list.` : ""}`} action={b.status === "PENDING" ? "Reject request" : "Cancel booking"} busy={status.isPending} onConfirm={() => status.mutate({ status: "CANCELLED", reason })}><Field label="Reason (the customer can see this)"><Input maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field></Confirm>
          <Dialog open={!!refunding} onOpenChange={() => setRefunding(null)} title="Refund a payment" description={refunding?.method === "PAYSTACK" ? "Paystack sends this money back to the customer." : "This records money you have given back yourself."}>{refunding && <RefundForm id={b.id} payment={refunding} onDone={() => setRefunding(null)} />}</Dialog>
        </Page>
      )}
    </Load>
  );
}

function PayForm({ id, balance, onDone }: { id: number; balance: number; onDone: () => void }) {
  const [f, setF] = useState({ amount: String(balance / 100), method: "MOBILE_MONEY", reference: "", note: "", receivedOn: isoDay() });
  const save = useSave(() => api(`/admin/bookings/${id}/payments`, { method: "POST", body: { ...f, amount: toPesewas(f.amount) } }), "Payment recorded", onDone);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount received (GH₵)" error={save.fields.amount}><Input inputMode="decimal" autoFocus {...bind("amount")} /></Field>
        <Field label="Date received" error={save.fields.receivedOn}><Input type="date" max={isoDay()} min={addDays(isoDay(), -730)} {...bind("receivedOn")} /></Field>
        <Field label="Method"><Select {...bind("method")}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Receipt or transaction no." error={save.fields.reference}><Input {...bind("reference")} /></Field>
        <Field label="Note" className="sm:col-span-2" error={save.fields.note}><Input {...bind("note")} /></Field>
      </div>
      <p className="mt-4 text-sm text-taupe">This only records money you have already received. It does not charge anyone.</p>
      <FormEnd onCancel={onDone} busy={save.isPending} label="Record payment" />
    </form>
  );
}

function RefundForm({ id, payment, onDone }: { id: number; payment: Payment; onDone: () => void }) {
  const [f, setF] = useState({ amount: String((payment.amount - payment.refundTotal) / 100), reason: "" });
  const save = useSave(() => api(`/admin/bookings/${id}/payments/${payment.id}/refund`, { method: "POST", body: { reason: f.reason, amount: toPesewas(f.amount) } }), payment.method === "PAYSTACK" ? "Refund sent to Paystack" : "Refund recorded", onDone);
  return (
    <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Amount (GH₵)" error={save.fields.amount}><Input inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
      <Field label="Reason" error={save.fields.reason}><Input value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field>
      <FormEnd onCancel={onDone} busy={save.isPending} label="Refund" />
    </form>
  );
}
