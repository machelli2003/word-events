import { Fragment, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { api, type Business } from "@/lib/api";
import { localPhone, toPesewas } from "@/lib/utils";
import { PhotoPicker } from "./halls";
import { Load, Page, Panel, Tabs, useAdmin, useSave } from "./kit";

type Settings = Business & Record<string, any> & { connected: Record<"paystack" | "cloudinary" | "email", boolean> };
type Kind = "text" | "phone" | "long" | "number" | "money" | "switch" | "lines";
type Item = [key: string, label: string, kind: Kind, hint?: string];
const TABS: Record<string, string> = { business: "Business", website: "Website words", booking: "Booking rules", payments: "Payments", legal: "Privacy and terms", connected: "Connected services" };
const ITEMS: Record<string, Item[]> = {
  business: [["businessName", "Business name", "text"], ["phone", "Phone", "phone"], ["whatsapp", "WhatsApp", "phone"], ["email", "Email", "text", "Shown on the website when filled in."], ["address", "Address", "text"], ["openingInfo", "Opening information", "text"], ["plusCode", "Google Maps code", "text", "Sets the map on the contact page."], ["directionsUrl", "Directions link", "text"], ["instagram", "Instagram link", "text"], ["facebook", "Facebook link", "text"], ["tiktok", "TikTok link", "text"]],
  website: [["tagline", "Homepage headline", "text"], ["heroText", "Line under the headline", "text"], ["aboutTitle", "About us heading", "text"], ["aboutText", "About us", "long", "Leave an empty line between paragraphs."], ["seoTitle", "Title in Google", "text", "Up to 70 characters."], ["seoDescription", "Description in Google", "text", "Up to 170 characters."]],
  booking: [["requireApproval", "Approve each request before the customer pays", "switch", "When off, customers go straight to payment."], ["oneEventPerDay", "One event per hall each day online", "switch", "Staff can still add a second event when the times do not clash."], ["requestHoldHours", "Hold a new request for (hours)", "number", "Unanswered requests then cancel themselves."], ["paymentHoldHours", "Time to pay after approval (hours)", "number", "Unpaid bookings then cancel themselves."], ["setupHours", "Kept free before each event (hours)", "number"], ["cleanupHours", "Kept free after each event (hours)", "number"], ["defaultDurationHrs", "Usual event length (hours)", "number"], ["minNoticeDays", "Shortest notice (days)", "number"], ["maxAdvanceMonths", "Book up to (months ahead)", "number"], ["checklist", "Jobs added to every confirmed event, one per line", "lines"]],
  payments: [["allowFull", "Customers can pay in full", "switch"], ["allowDeposit", "Customers can pay a deposit", "switch"], ["depositPercent", "Deposit (% of total)", "number"], ["depositAmount", "Deposit (GH₵)", "money"], ["balanceDueDays", "Balance due before the event (days)", "number"], ["reminderDays", "Send reminders (days before)", "number"], ["paymentInstructions", "How to pay at the office", "long"]],
  legal: [["privacyText", "Privacy policy", "long", "An empty line starts a new section. Its first line is the heading."], ["termsText", "Terms and conditions", "long", "Have the owner approve these before going live."]],
};
const SERVICES = { paystack: ["Paystack", "Online payments"], cloudinary: ["Cloudinary", "Photo uploads"], email: ["Email", "Booking emails to customers"] } as const;

export default function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") ?? "business";
  const q = useAdmin<Settings>("/settings");
  const hero = useSave((files: FileList) => { const fd = new FormData(); fd.append("photos", files[0]!); return api("/admin/hero", { method: "POST", body: fd }); }, "Homepage photo changed");
  return (
    <Page title="Settings">
      <Tabs tabs={TABS} value={tab} onChange={(k) => setParams({ tab: k }, { replace: true })} />
      <Load q={q}>{q.data && (tab === "connected" ? (
        <Panel className="max-w-3xl"><p className="mb-2 text-taupe">Keys are kept on the server, never here.</p><ul className="divide-y">{Object.entries(SERVICES).map(([k, [name, does]]) => <li key={k} className="flex justify-between gap-6 py-3"><span><strong>{name}</strong><span className="block text-taupe">{does}</span></span><span className={q.data!.connected[k as keyof typeof SERVICES] ? "font-semibold text-free-ink" : "text-taupe"}>{q.data!.connected[k as keyof typeof SERVICES] ? "Connected" : "Not set up"}</span></li>)}</ul></Panel>
      ) : (
        <div className="max-w-3xl space-y-6">
          <Form key={tab} s={q.data} tab={tab} />
          {tab === "website" && <Panel title="Homepage photo"><Photo src={q.data.heroImage.url} alt="The current homepage photo" className="mb-4 aspect-[21/9] w-full" /><PhotoPicker busy={hero.isPending} onPick={(f) => hero.mutate(f)} /></Panel>}
        </div>
      ))}</Load>
    </Page>
  );
}

const show = (v: any, kind: Kind) => (kind === "phone" ? localPhone(v) : kind === "money" ? String(v / 100) : kind === "lines" ? v.join("\n") : kind === "switch" ? v : String(v ?? ""));
const read = (v: any, kind: Kind) => (kind === "number" ? Number(v) : kind === "money" ? toPesewas(v) : kind === "lines" ? v.split("\n").map((x: string) => x.trim()).filter(Boolean) : v);

function Form({ s, tab }: { s: Settings; tab: string }) {
  const items = ITEMS[tab] ?? ITEMS.business!;
  const [f, setF] = useState<Record<string, any>>(() => ({ depositType: s.depositType, ...Object.fromEntries(items.map(([k, , kind]) => [k, show(s[k], kind)])) }));
  const save = useSave(() => api("/admin/settings", { method: "PUT", body: { ...Object.fromEntries(items.map(([k, , kind]) => [k, read(f[k], kind)])), ...(tab === "payments" ? { depositType: f.depositType } : {}) } }), "Settings saved");
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  const hidden = (k: string) => (k.startsWith("deposit") && !f.allowDeposit) || (k === "depositPercent" && f.depositType !== "PERCENT") || (k === "depositAmount" && f.depositType !== "AMOUNT");
  return (
    <Panel>
      <form noValidate onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
        <div className="grid gap-5 sm:grid-cols-2">
          {items.filter(([k]) => tab !== "payments" || !hidden(k)).map(([k, label, kind, hint]) => kind === "switch" ? (
            <Fragment key={k}><label className="flex items-start justify-between gap-6 border-b pb-4 sm:col-span-2"><span><span className="font-semibold">{label}</span>{hint && <span className="block text-taupe">{hint}</span>}</span><Switch checked={f[k]} onCheckedChange={(v) => set(k, v)} /></label>{k === "allowDeposit" && f.allowDeposit && <Field label="Deposit is"><Select value={f.depositType} onChange={(e) => set("depositType", e.target.value)}><option value="PERCENT">A share of the total</option><option value="AMOUNT">A fixed amount</option></Select></Field>}</Fragment>
          ) : (
            <Field key={k} label={label} hint={hint} error={save.fields[k]} className={["long", "lines"].includes(kind) || /address|seoDesc|tagline|heroText/.test(k) ? "sm:col-span-2" : ""}>
              {["long", "lines"].includes(kind) ? <Textarea rows={tab === "legal" ? 16 : 6} value={f[k]} onChange={(e) => set(k, e.target.value)} /> : <Input type={kind === "number" ? "number" : "text"} value={f[k]} onChange={(e) => set(k, e.target.value)} />}
            </Field>
          ))}
        </div>
        <div className="mt-6 flex justify-end"><Button type="submit" busy={save.isPending}>Save settings</Button></div>
      </form>
    </Panel>
  );
}
