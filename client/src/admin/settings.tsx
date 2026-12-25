import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { api, type Hall } from "@/lib/api";
import { cn, ghs, localPhone, toPesewas } from "@/lib/utils";
import { Load, Page, Panel, useAdmin, useSave } from "./kit";

type S = { businessName: string; tagline: string; phone: string; whatsapp: string; email: string | null; address: string; plusCode: string; directionsUrl: string; openingInfo: string; oneEventPerDay: boolean; defaultDurationHrs: number; turnaroundHours: number; minNoticeDays: number; maxAdvanceMonths: number; depositPercent: number; paymentInstructions: string; simulatedPayments: boolean };
const TABS = { business: "Business and contact", booking: "Booking rules", prices: "Hall prices", payments: "Payments" };
export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = (params.get("tab") ?? "business") as keyof typeof TABS;
  const q = useAdmin<S>("/settings");
  return (
    <Page title="Settings" sub={<>Manage <Link className="link" to="/admin/staff">staff accounts</Link> and the <Link className="link" to="/admin/gallery">website gallery</Link> on their own pages.</>}>
      <div className="mb-5 flex flex-wrap gap-2">{Object.entries(TABS).map(([k, v]) => <button key={k} aria-pressed={tab === k} onClick={() => setParams({ tab: k }, { replace: true })} className={cn("h-10 rounded-sm border px-4 text-[0.95rem] font-medium", tab === k ? "border-charcoal bg-charcoal text-ivory" : "bg-white hover:border-charcoal")}>{v}</button>)}</div>
      <Load q={q}>{q.data && (tab === "prices" ? <Prices /> : <Form key={tab} s={q.data} tab={tab} />)}</Load>
    </Page>
  );
}

function Form({ s, tab }: { s: S; tab: "business" | "booking" | "payments" | "prices" }) {
  const [f, setF] = useState<any>({ ...s, email: s.email ?? "", phone: localPhone(s.phone), whatsapp: localPhone(s.whatsapp) });
  const KEYS: Record<string, (keyof S)[]> = { business: ["businessName", "tagline", "phone", "whatsapp", "email", "address", "plusCode", "directionsUrl", "openingInfo"], booking: ["oneEventPerDay", "defaultDurationHrs", "turnaroundHours", "minNoticeDays", "maxAdvanceMonths"], payments: ["depositPercent", "paymentInstructions", "simulatedPayments"] };
  const save = useSave(() => api("/admin/settings", { method: "PUT", body: Object.fromEntries(KEYS[tab]!.map((k) => [k, typeof s[k] === "number" ? (f[k] === "" ? undefined : Number(f[k])) : f[k]])) }), "Settings saved");
  const T = (k: keyof S, label: string, hint?: string, cls = "", type = "text") => <Field label={label} hint={hint} error={save.fields[k]} className={cls}><Input type={type} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></Field>;
  const Tog = (k: keyof S, label: string, hint: ReactNode) => <label className="flex items-start justify-between gap-6 border-b py-4 sm:col-span-2"><span><span className="font-semibold">{label}</span><span className="block text-taupe">{hint}</span></span><Switch checked={f[k]} onCheckedChange={(v) => setF({ ...f, [k]: v })} /></label>;
  return (
    <Panel className="max-w-3xl">
      <form noValidate onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-5 sm:grid-cols-2">
          {tab === "business" && <>{T("businessName", "Business name")}{T("tagline", "Tagline")}{T("phone", "Phone", undefined, "", "tel")}{T("whatsapp", "WhatsApp", "Links use the +233 form automatically.", "", "tel")}{T("email", "Email (optional)", "None is published on the current website.", "", "email")}{T("openingInfo", "Opening information")}{T("address", "Address", undefined, "sm:col-span-2")}{T("plusCode", "Google Maps code", "Sets the map on the contact page.")}{T("directionsUrl", "Directions link", undefined, "", "url")}</>}
          {tab === "booking" && <>{Tog("oneEventPerDay", "One event per hall each day", "Online, a hall with any event that day shows as booked. Staff can still add a second event when the times do not clash.")}{T("defaultDurationHrs", "Usual event length (hours)", "Customers can change it.", "", "number")}{T("turnaroundHours", "Gap between events (hours)", "Kept free for cleaning and set-up.", "", "number")}{T("minNoticeDays", "Shortest notice (days)", "0 allows bookings for today.", "", "number")}{T("maxAdvanceMonths", "Book up to (months ahead)", undefined, "", "number")}</>}
          {tab === "payments" && <>{T("depositPercent", "Deposit (% of total)", "Shown to customers once you accept a booking.", "", "number")}<Field label="Payment instructions" hint="Customers see this while a booking awaits payment." error={save.fields.paymentInstructions} className="sm:col-span-2"><Textarea rows={4} value={f.paymentInstructions} onChange={(e) => setF({ ...f, paymentInstructions: e.target.value })} /></Field>{Tog("simulatedPayments", "Simulated deposit button", "For demonstrations only. Adds a button that records a pretend deposit. Switch it off before going live.")}</>}
        </div>
        <div className="mt-6 flex justify-end"><Button type="submit" busy={save.isPending}>Save settings</Button></div>
      </form>
    </Panel>
  );
}

function Prices() {
  const q = useAdmin<Hall[]>("/halls");
  return <Load q={q}><Panel className="max-w-3xl"><p className="mb-2 text-taupe">New prices apply to new bookings. Bookings already made keep theirs.</p><ul className="divide-y">{q.data?.map((h) => <PriceRow key={`${h.id}-${h.venuePrice}-${h.cleaningFee}`} h={h} />)}</ul></Panel></Load>;
}
function PriceRow({ h }: { h: Hall }) {
  const [v, setV] = useState(String(h.venuePrice / 100));
  const [c, setC] = useState(String(h.cleaningFee / 100));
  const save = useSave(() => api(`/admin/halls/${h.id}`, { method: "PATCH", body: { venuePrice: toPesewas(v), cleaningFee: toPesewas(c) } }), `${h.name} price saved`);
  const total = toPesewas(v) + toPesewas(c);
  const dirty = toPesewas(v) !== h.venuePrice || toPesewas(c) !== h.cleaningFee;
  return <li><form noValidate className="grid items-end gap-3 py-4 sm:grid-cols-[1fr_8rem_8rem_5.5rem]" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><p className="sm:pb-2"><span className="font-semibold">{h.name}</span><span className="tnum block text-sm text-taupe">Total {Number.isFinite(total) ? ghs(total) : "needs both prices"}</span></p><Field label="Venue (GH₵)" error={save.fields.venuePrice}><Input inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} /></Field><Field label="Cleaning (GH₵)" error={save.fields.cleaningFee}><Input inputMode="decimal" value={c} onChange={(e) => setC(e.target.value)} /></Field><Button type="submit" variant={dirty ? "primary" : "outline"} disabled={!dirty} busy={save.isPending}>Save</Button></form></li>;
}
