import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { StatusBadge } from "@/components/ui/status";
import { Switch } from "@/components/ui/switch";
import { api, CATEGORY, METHOD, METHODS, type GalleryImage, type Role, type Service, type Testimonial } from "@/lib/api";
import { cn, ghs, isoDay, localPhone, shortDate, stamp, toPesewas, waLink } from "@/lib/utils";
import type { Row } from "./bookings";
import { PhotoPicker } from "./halls";
import { Confirm, Empty, FormEnd, Load, Page, Panel, ROLE, Table, Tabs, useAdmin, useCan, useMe, useSave } from "./kit";

// Customers -------------------------------------------------------------------------------
type Customer = { id: number; fullName: string; phone: string; email: string | null; notes: string | null; bookingCount: number; paid: number; balance: number; lastEvent: string | null };
export function Customers() {
  const can = useCan();
  const go = useNavigate();
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSearch(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const q = useAdmin<Customer[]>(`/customers?search=${encodeURIComponent(search)}`);
  return (
    <Page title="Customers" sub="Everyone who has booked, matched by phone number." actions={can("customers.manage") && <Button onClick={() => setAdding(true)}><Plus /> Add customer</Button>}>
      <Input type="search" aria-label="Search customers" placeholder="Search by name, phone or email" className="mb-5 max-w-md" value={text} onChange={(e) => setText(e.target.value)} />
      <Load q={q}><Panel flush><Table rows={q.data ?? []} onRow={(c) => go(`/admin/customers/${c.id}`)} empty={search ? "No customers match that search." : "No customers yet."} cols={[
        { head: "Name", cell: (c) => <><Link className="font-semibold hover:underline" to={`/admin/customers/${c.id}`}>{c.fullName}</Link></> },
        { head: "Phone", cell: (c) => <span className="tnum whitespace-nowrap">{localPhone(c.phone)}</span> }, { head: "Email", cell: (c) => c.email ?? <span className="text-taupe">None</span> },
        { head: "Bookings", right: true, cell: (c) => c.bookingCount }, { head: "Latest event", cell: (c) => (c.lastEvent ? <span className="whitespace-nowrap">{shortDate(c.lastEvent)}</span> : "") }, { head: "Paid", right: true, cell: (c) => ghs(c.paid) }, { head: "Owes", right: true, cell: (c) => (c.balance ? <strong>{ghs(c.balance)}</strong> : "") },
      ]} /></Panel></Load>
      <Dialog open={adding} onOpenChange={setAdding} title="Add a customer">{adding && <CustomerForm onDone={() => setAdding(false)} />}</Dialog>
    </Page>
  );
}
function CustomerForm({ customer: c, onDone }: { customer?: { id: number; fullName: string; phone: string; email: string | null; notes: string | null }; onDone: () => void }) {
  const [f, setF] = useState({ fullName: c?.fullName ?? "", phone: c ? localPhone(c.phone) : "", email: c?.email ?? "", notes: c?.notes ?? "" });
  const save = useSave(() => api(c ? `/admin/customers/${c.id}` : "/admin/customers", { method: c ? "PUT" : "POST", body: f }), c ? "Customer saved" : "Customer added", onDone);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  return <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Full name" error={save.fields.fullName}><Input {...bind("fullName")} /></Field><Field label="Phone" error={save.fields.phone}><Input type="tel" {...bind("phone")} /></Field><Field label="Email (optional)" error={save.fields.email}><Input type="email" {...bind("email")} /></Field><Field label="Notes (staff only)" error={save.fields.notes}><Textarea {...bind("notes")} /></Field><FormEnd onCancel={onDone} busy={save.isPending} label={c ? "Save customer" : "Add customer"} /></form>;
}
export function CustomerDetail() {
  const { id } = useParams();
  const go = useNavigate();
  const can = useCan();
  const [edit, setEdit] = useState(false);
  const q = useAdmin<Customer & { createdAt: string; bookings: Row[]; payments: { id: number; bookingId: number; amount: number; net: number; method: string; receivedAt: string }[] }>(`/customers/${id}`);
  const c = q.data;
  return <Load q={q}>{c && (
    <Page title={c.fullName} sub={<span className="flex items-center gap-3"><Link className="link" to="/admin/customers">All customers</Link></span>} actions={can("customers.manage") && <Button variant="outline" onClick={() => setEdit(true)}>Edit</Button>}>
      <Panel className="mb-6"><div className="flex flex-wrap gap-x-10 gap-y-3"><p><span className="block text-sm text-taupe">Phone</span><a className="link tnum" href={`tel:${c.phone}`}>{localPhone(c.phone)}</a> <a className="link ml-2" href={waLink(c.phone)} target="_blank" rel="noreferrer">WhatsApp</a></p><p><span className="block text-sm text-taupe">Email</span>{c.email ?? "None"}</p><p><span className="block text-sm text-taupe">Customer since</span>{shortDate(c.createdAt)}</p><p><span className="block text-sm text-taupe">Total spent</span><strong className="tnum">{ghs(c.paid)}</strong></p><p><span className="block text-sm text-taupe">Owes</span><strong className="tnum">{ghs(c.balance)}</strong></p><p className="min-w-60 flex-1"><span className="block text-sm text-taupe">Notes</span>{c.notes ?? "None"}</p></div></Panel>
      <Panel title="Booking history" flush><Table rows={c.bookings} onRow={(b) => go(`/admin/bookings/${b.id}`)} empty="No bookings yet." cols={[{ head: "Reference", cell: (b) => <Link className="link tnum" to={`/admin/bookings/${b.id}`}>{b.reference}</Link> }, { head: "Event", cell: (b) => b.eventType }, { head: "Hall", cell: (b) => b.hall.name }, { head: "Date", cell: (b) => shortDate(b.startsAt) }, { head: "Status", cell: (b) => <StatusBadge status={b.status} /> }, { head: "Total", right: true, cell: (b) => ghs(b.total) }, { head: "Paid", right: true, cell: (b) => ghs(b.paid) }, { head: "Balance", right: true, cell: (b) => ghs(b.balance) }]} /></Panel>
      <Panel title="Payments" flush className="mt-6"><Table rows={c.payments} empty="No payments yet." cols={[{ head: "Date", cell: (p) => shortDate(p.receivedAt) }, { head: "Booking", cell: (p) => <Link className="link tnum" to={`/admin/bookings/${p.bookingId}`}>{c.bookings.find((b) => b.id === p.bookingId)?.reference}</Link> }, { head: "Method", cell: (p) => METHOD[p.method] }, { head: "Amount", right: true, cell: (p) => <>{ghs(p.amount)}{p.net < p.amount && <span className="block text-sm text-taupe">{ghs(p.amount - p.net)} refunded</span>}</> }]} /></Panel>
      <Dialog open={edit} onOpenChange={setEdit} title="Edit customer">{edit && <CustomerForm customer={c} onDone={() => setEdit(false)} />}</Dialog>
    </Page>
  )}</Load>;
}

// Enquiries -------------------------------------------------------------------------------
type Enquiry = { id: number; name: string; phone: string; email: string | null; message: string; status: "NEW" | "REPLIED" | "CLOSED"; createdAt: string };
export function Enquiries() {
  const q = useAdmin<Enquiry[]>("/enquiries");
  const save = useSave((v: { id: number; status: string }) => api(`/admin/enquiries/${v.id}`, { method: "PATCH", body: { status: v.status } }), "Enquiry updated");
  return (
    <Page title="Enquiries" sub="Messages from the website's contact form."><Load q={q}>
      {q.data?.length ? <ul className="space-y-3">{q.data.map((e) => (
        <li key={e.id} className={cn("grid gap-4 rounded-md border bg-white p-5 md:grid-cols-[1fr_11rem]", e.status === "NEW" && "border-l-4 border-l-champagne")}>
          <div><p className="font-semibold">{e.name}</p><p className="text-sm text-taupe">{stamp(e.createdAt)}</p><p className="mt-2 max-w-3xl whitespace-pre-wrap">{e.message}</p><p className="mt-3 flex flex-wrap gap-x-5 gap-y-1"><a className="link tnum" href={`tel:${e.phone}`}>{localPhone(e.phone)}</a><a className="link" target="_blank" rel="noreferrer" href={waLink(e.phone, `Hello ${e.name}, thank you for your message to The Word Events Centre.`)}>Reply on WhatsApp</a>{e.email && <a className="link" href={`mailto:${e.email}`}>{e.email}</a>}</p></div>
          <Field label="Status"><Select value={e.status} disabled={save.isPending} onChange={(x) => save.mutate({ id: e.id, status: x.target.value })}><option value="NEW">New</option><option value="REPLIED">Replied</option><option value="CLOSED">Closed</option></Select></Field>
        </li>))}</ul> : <Panel><Empty>No messages yet.</Empty></Panel>}
    </Load></Page>
  );
}

// Services --------------------------------------------------------------------------------
export function Services() {
  const can = useCan()("services.manage");
  const q = useAdmin<Service[]>("/services");
  const [edit, setEdit] = useState<Service | "new" | null>(null);
  const [del, setDel] = useState<Service | null>(null);
  const toggle = useSave((s: Service) => api(`/admin/services/${s.id}`, { method: "PUT", body: { ...s, active: !s.active } }), (_r, s) => (s.active ? "Service hidden" : "Service offered online"));
  const remove = useSave((id: number) => api(`/admin/services/${id}`, { method: "DELETE" }), "Service deleted", () => setDel(null));
  return (
    <Page title="Extras and packages" sub="Customers add these when they book. Leave the price empty to quote each time." actions={can && <Button onClick={() => setEdit("new")}><Plus /> Add</Button>}>
      <Load q={q}><Panel flush><Table rows={q.data ?? []} empty="No services yet." cols={[
        { head: "Service", cell: (s) => <><span className="font-semibold">{s.name}</span>{s.isPackage && <span className="ml-2 bg-cream px-2 py-0.5 text-sm text-bronze">Package</span>}<span className="block text-sm text-taupe">{s.description}</span></> },
        { head: "Price", right: true, cell: (s) => (s.price === null ? <span className="text-taupe">By quote</span> : ghs(s.price)) },
        { head: "Offered online", cell: (s) => (can ? <Switch checked={s.active} aria-label={`Offer ${s.name} online`} onCheckedChange={() => toggle.mutate(s)} /> : s.active ? "Yes" : "No") },
        ...(can ? [{ head: "", right: true, cell: (s: Service) => <span className="inline-flex gap-1"><Button variant="outline" size="sm" onClick={() => setEdit(s)}>Edit</Button><Button variant="dangerGhost" size="sm" aria-label={`Delete ${s.name}`} onClick={() => setDel(s)}><Trash2 /></Button></span> }] : []),
      ]} /></Panel></Load>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)} title={edit === "new" ? "Add an extra or package" : "Edit"}>{edit && <ServiceForm service={edit === "new" ? undefined : edit} next={q.data?.length ?? 0} onDone={() => setEdit(null)} />}</Dialog>
      <Confirm open={!!del} onClose={() => setDel(null)} title={`Delete ${del?.name}?`} text="Past bookings keep it on their record." action="Delete service" busy={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </Page>
  );
}
function ServiceForm({ service: s, next, onDone }: { service?: Service; next: number; onDone: () => void }) {
  const [f, setF] = useState({ name: s?.name ?? "", description: s?.description ?? "", price: s?.price == null ? "" : String(s.price / 100), isPackage: s?.isPackage ?? false, includes: s?.includes.join("\n") ?? "" });
  const save = useSave(() => api(s ? `/admin/services/${s.id}` : "/admin/services", { method: s ? "PUT" : "POST", body: { name: f.name, description: f.description, price: f.price.trim() ? toPesewas(f.price) : null, isPackage: f.isPackage, includes: f.isPackage ? f.includes.split("\n").map((x) => x.trim()).filter(Boolean) : [], active: s?.active ?? true, sortOrder: s?.sortOrder ?? next } }), "Saved", onDone);
  return <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Name" error={save.fields.name}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Description" error={save.fields.description}><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field><Field label="Price (GH₵)" hint="Leave empty to quote each customer." error={save.fields.price}><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field><label className="flex items-center gap-3"><Switch checked={f.isPackage} onCheckedChange={(isPackage) => setF({ ...f, isPackage })} /> Show as a package on the website</label>{f.isPackage && <Field label="What it includes, one per line" error={save.fields.includes}><Textarea rows={5} value={f.includes} onChange={(e) => setF({ ...f, includes: e.target.value })} /></Field>}<FormEnd onCancel={onDone} busy={save.isPending} label="Save" /></form>;
}

// Gallery ---------------------------------------------------------------------------------
export function GalleryAdmin() {
  const q = useAdmin<GalleryImage[]>("/gallery");
  const [cat, setCat] = useState("");
  const [adding, setAdding] = useState(false);
  const [del, setDel] = useState<GalleryImage | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const order = useSave((ids: number[]) => api("/admin/gallery/order", { method: "POST", body: { ids } }), "Order saved");
  const patch = useSave((v: { id: number; [k: string]: any }) => { const { id, ...body } = v; return api(`/admin/gallery/${id}`, { method: "PATCH", body }); }, "Photo saved");
  const remove = useSave((id: number) => api(`/admin/gallery/${id}`, { method: "DELETE" }), "Photo deleted", () => setDel(null));
  const all = q.data ?? [];
  const shown = all.filter((g) => !cat || g.category === cat);
  const place = (id: number, targetId: number) => { if (id === targetId) return; const ids = all.map((g) => g.id); const from = ids.indexOf(id), to = ids.indexOf(targetId); ids.splice(to, 0, ids.splice(from, 1)[0]!); order.mutate(ids); };
  return (
    <Page title="Gallery" sub="Drag photos, or use the arrows, to change their order on the website." actions={<Button onClick={() => setAdding(true)}><Plus /> Add photos</Button>}>
      <div className="mb-5 flex flex-wrap gap-2">{[["", "All"], ...Object.entries(CATEGORY)].map(([k, v]) => <button key={k} aria-pressed={cat === k} onClick={() => setCat(k!)} className={cn("h-10 rounded-sm border px-3.5 text-[0.95rem] font-medium", cat === k ? "border-charcoal bg-charcoal text-ivory" : "bg-white hover:border-charcoal")}>{v} <span className="tnum opacity-70">{k ? all.filter((g) => g.category === k).length : all.length}</span></button>)}</div>
      <Load q={q}>
        {shown.length ? <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">{shown.map((g, i) => (
          <li key={g.id} draggable onDragStart={() => setDrag(g.id)} onDragEnd={() => setDrag(null)} onDragOver={(e) => e.preventDefault()} onDrop={() => drag !== null && place(drag, g.id)} className={cn("rounded-md border bg-white p-3", drag === g.id && "opacity-40", !g.published && "bg-ivory")}>
            <Photo src={g.url} alt={g.caption} draggable={false} className={cn("aspect-[3/2] w-full cursor-grab rounded-sm", !g.published && "opacity-50 grayscale")} />
            <Input key={g.caption} aria-label="Caption" defaultValue={g.caption} maxLength={160} className="mt-3 h-9" onBlur={(e) => { const caption = e.target.value.trim(); if (caption && caption !== g.caption) patch.mutate({ id: g.id, caption }); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
            <Select aria-label="Category" className="mt-2 h-9" value={g.category} onChange={(e) => patch.mutate({ id: g.id, category: e.target.value })}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
            <div className="mt-2 flex items-center justify-between"><label className="flex items-center gap-2 text-sm"><Switch checked={g.published} aria-label="Show on website" onCheckedChange={(published) => patch.mutate({ id: g.id, published })} /> {g.published ? "Shown" : "Hidden"}</label><span className="flex"><Button variant="ghost" size="icon" aria-label="Move earlier" disabled={i === 0 || order.isPending} onClick={() => place(g.id, shown[i - 1]!.id)}><ArrowLeft /></Button><Button variant="ghost" size="icon" aria-label="Move later" disabled={i === shown.length - 1 || order.isPending} onClick={() => place(g.id, shown[i + 1]!.id)}><ArrowRight /></Button><Button variant="dangerGhost" size="icon" aria-label="Delete photo" onClick={() => setDel(g)}><Trash2 /></Button></span></div>
          </li>))}</ul> : <Panel><Empty>No photos in this category yet. It stays off the website until you add one.</Empty></Panel>}
      </Load>
      <Dialog open={adding} onOpenChange={setAdding} title="Add photos">{adding && <GalleryUpload cat={cat} onDone={() => setAdding(false)} />}</Dialog>
      <Confirm open={!!del} onClose={() => setDel(null)} title="Delete this photo?" text={`"${del?.caption}" will be removed from the gallery.`} action="Delete photo" busy={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </Page>
  );
}
function GalleryUpload({ cat, onDone }: { cat: string; onDone: () => void }) {
  const [category, setCategory] = useState(cat || "EVENT_HALLS");
  const [caption, setCaption] = useState("");
  const [files, setFiles] = useState<FileList | File[]>([]);
  const save = useSave(() => { const fd = new FormData(); fd.append("category", category); fd.append("caption", caption); for (const f of Array.from(files)) fd.append("photos", f); return api("/admin/gallery", { method: "POST", body: fd }); }, "Photos added", onDone);
  return <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><PhotoPicker onPick={(f) => setFiles(Array.from(f))} />{files.length > 0 && <p>{Array.from(files).map((f) => f.name).join(", ")}</p>}{save.fields.photos && <p className="text-sm font-medium text-danger">{save.fields.photos}</p>}<Field label="Category"><Select value={category} onChange={(e) => setCategory(e.target.value)}>{Object.entries(CATEGORY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Caption" hint="Say what the photo shows." error={save.fields.caption}><Input value={caption} maxLength={160} onChange={(e) => setCaption(e.target.value)} /></Field><FormEnd onCancel={onDone} busy={save.isPending} label="Add photos" /></form>;
}

// Income and expenses ---------------------------------------------------------------------
const EXPENSE = { CLEANING: "Cleaning", MAINTENANCE: "Maintenance", UTILITIES: "Power and utilities", SUPPLIES: "Supplies", SALARIES: "Salaries", OTHER: "Other" } as const;
type Expense = { id: number; category: keyof typeof EXPENSE; description: string; amount: number; spentOn: string; method: string; attachment: { url: string } | null; recordedBy: string | null };
type Pay = { id: string; amount: number; refund: boolean; method: string; at: string; booking: { id: number; reference: string; contactName: string } };
export function Expenses() {
  const [from, setFrom] = useState(`${isoDay().slice(0, 7)}-01`);
  const [to, setTo] = useState(isoDay());
  const [tab, setTab] = useState<"expenses" | "income">("expenses");
  const [edit, setEdit] = useState<Expense | "new" | null>(null);
  const [del, setDel] = useState<Expense | null>(null);
  const q = useAdmin<{ expenses: Expense[]; payments: Pay[]; totals: { income: number; refunds: number; spent: number; net: number } }>(`/expenses?from=${from}&to=${to}`, !!from && !!to);
  const remove = useSave((id: number) => api(`/admin/expenses/${id}`, { method: "DELETE" }), "Expense deleted", () => setDel(null));
  const t = q.data?.totals;
  return (
    <Page title="Income and expenses" sub="Income is money received. Bookings that are not paid for are left out." actions={<Button onClick={() => setEdit("new")}><Plus /> Record expense</Button>}>
      <div className="mb-5 flex flex-wrap items-end gap-4"><Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field></div>
      <Load q={q}>{t && <>
        <dl className="mb-6 grid gap-px overflow-hidden rounded-md border bg-line sm:grid-cols-2 xl:grid-cols-4">{[["Received", t.income], ["Refunds", t.refunds], ["Expenses", t.spent], ["Net income", t.net]].map(([k, v]) => <div key={k} className="bg-white p-5"><dt className="text-taupe">{k}</dt><dd className={cn("tnum mt-1 text-2xl font-semibold", Number(v) < 0 ? "text-danger" : "text-charcoal")}>{ghs(Number(v))}</dd></div>)}</dl>
        <Tabs tabs={{ expenses: `Expenses (${q.data!.expenses.length})`, income: `Payments and refunds (${q.data!.payments.length})` }} value={tab} onChange={(k) => setTab(k as "expenses" | "income")} />
        <Panel flush>{tab === "expenses" ? <Table rows={q.data!.expenses} empty="No expenses in these dates." cols={[{ head: "Date", cell: (x) => <span className="whitespace-nowrap">{shortDate(x.spentOn)}</span> }, { head: "Category", cell: (x) => EXPENSE[x.category] }, { head: "Description", cell: (x) => <>{x.description}{x.attachment && <a className="link ml-2 text-sm" href={x.attachment.url} target="_blank" rel="noreferrer">Receipt</a>}</> }, { head: "Paid by", cell: (x) => METHOD[x.method] }, { head: "Recorded by", cell: (x) => x.recordedBy ?? "" }, { head: "Amount", right: true, cell: (x) => ghs(x.amount) }, { head: "", right: true, cell: (x) => <span className="inline-flex gap-1"><Button variant="outline" size="sm" onClick={() => setEdit(x)}>Edit</Button><Button variant="dangerGhost" size="sm" aria-label="Delete expense" onClick={() => setDel(x)}><Trash2 /></Button></span> }]} />
          : <Table rows={q.data!.payments} empty="No payments in these dates. Record one from a booking." cols={[{ head: "Date", cell: (p) => <span className="whitespace-nowrap">{shortDate(p.at)}</span> }, { head: "Booking", cell: (p) => <Link className="link tnum" to={`/admin/bookings/${p.booking.id}`}>{p.booking.reference}</Link> }, { head: "Customer", cell: (p) => p.booking.contactName }, { head: "Method", cell: (p) => <>{METHOD[p.method]}{p.refund && ", refund"}</> }, { head: "Amount", right: true, cell: (p) => ghs(p.amount) }]} />}</Panel>
      </>}</Load>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)} title={edit === "new" ? "Record an expense" : "Edit expense"}>{edit && <ExpenseForm expense={edit === "new" ? undefined : edit} onDone={() => setEdit(null)} />}</Dialog>
      <Confirm open={!!del} onClose={() => setDel(null)} title="Delete this expense?" text={`${del?.description}, ${del ? ghs(del.amount) : ""}. Your totals will change.`} action="Delete expense" busy={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </Page>
  );
}
function ExpenseForm({ expense: x, onDone }: { expense?: Expense; onDone: () => void }) {
  const [f, setF] = useState({ category: x?.category ?? "CLEANING", description: x?.description ?? "", amount: x ? String(x.amount / 100) : "", spentOn: x ? isoDay(x.spentOn) : isoDay(), method: x?.method ?? "CASH" });
  const [file, setFile] = useState<File>();
  const save = useSave(() => { const fd = new FormData(); for (const [k, v] of Object.entries({ ...f, amount: String(toPesewas(f.amount)) })) fd.append(k, v); if (file) fd.append("attachment", file); return api(x ? `/admin/expenses/${x.id}` : "/admin/expenses", { method: x ? "PUT" : "POST", body: fd }); }, "Expense saved", onDone);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  return (
    <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
      <Field label="Category"><Select {...bind("category")}>{Object.entries(EXPENSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label="Date" error={save.fields.spentOn}><Input type="date" {...bind("spentOn")} /></Field>
      <Field label="Description" error={save.fields.description} className="sm:col-span-2"><Input {...bind("description")} /></Field>
      <Field label="Amount (GH₵)" error={save.fields.amount && "Enter an amount above zero."}><Input inputMode="decimal" {...bind("amount")} /></Field>
      <Field label="Paid by"><Select {...bind("method")}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
      <Field label="Receipt (optional)" hint="A photo or PDF, up to 8 MB." className="sm:col-span-2"><Input type="file" className="py-2" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => setFile(e.target.files?.[0])} /></Field>
      <div className="sm:col-span-2"><FormEnd onCancel={onDone} busy={save.isPending} label="Save expense" /></div>
    </form>
  );
}

// Staff -----------------------------------------------------------------------------------
type Person = { id: number; name: string; email: string; phone: string | null; role: Role; active: boolean; lastLoginAt: string | null; isDemo: boolean };
const DOES: Record<Role, string> = { SUPER_ADMIN: "Everything, including staff, settings and refunds", MANAGER: "Bookings, calendar, event prep, halls, customers, website content, money and reports", RECEPTIONIST: "Creates bookings, checks dates, updates customers and answers enquiries", ACCOUNTANT: "Payments, refunds, expenses and financial reports", STAFF: "Only the event prep jobs given to them" };
export function Staff() {
  const me = useMe();
  const q = useAdmin<Person[]>("/staff");
  const [edit, setEdit] = useState<Person | "new" | null>(null);
  return (
    <Page title="Staff" sub="Who can sign in, and what they can do." actions={<Button onClick={() => setEdit("new")}><Plus /> Add staff</Button>}>
      <Load q={q}><Panel flush><Table rows={q.data ?? []} empty="No staff yet." cols={[{ head: "Name", cell: (p) => <><span className="font-semibold">{p.name}</span> {p.id === me.id && <span className="text-taupe">(you)</span>}<span className="block text-sm text-taupe">{p.email}</span></> }, { head: "Role", cell: (p) => ROLE[p.role] }, { head: "Phone", cell: (p) => (p.phone ? localPhone(p.phone) : "") }, { head: "Last sign-in", cell: (p) => (p.lastLoginAt ? stamp(p.lastLoginAt) : "Never") }, { head: "Account", cell: (p) => (p.active ? "Active" : <span className="font-semibold text-danger">Switched off</span>) }, { head: "", right: true, cell: (p) => <Button variant="outline" size="sm" onClick={() => setEdit(p)}>Edit</Button> }]} /></Panel></Load>
      <Panel title="What each role can do" className="mt-6"><dl className="space-y-3">{Object.entries(DOES).map(([k, v]) => <div key={k} className="grid gap-x-6 sm:grid-cols-[9rem_1fr]"><dt className="font-semibold">{ROLE[k as Role]}</dt><dd className="text-taupe">{v}.</dd></div>)}</dl></Panel>
      <StaffActivity />
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)} title={edit === "new" ? "Add staff" : "Edit staff account"}>{edit && <StaffForm person={edit === "new" ? undefined : edit} self={edit !== "new" && edit.id === me.id} onDone={() => setEdit(null)} />}</Dialog>
    </Page>
  );
}
function StaffForm({ person: p, self, onDone }: { person?: Person; self: boolean; onDone: () => void }) {
  const [f, setF] = useState({ name: p?.name ?? "", email: p?.email ?? "", phone: p?.phone ? localPhone(p.phone) : "", role: p?.role ?? "RECEPTIONIST", active: p?.active ?? true, password: "" });
  const save = useSave(() => api(p ? `/admin/staff/${p.id}` : "/admin/staff", { method: p ? "PUT" : "POST", body: f }), p ? "Account saved" : "Account created", onDone);
  const bind = (k: "name" | "email" | "phone" | "password") => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  return <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Name" error={save.fields.name}><Input {...bind("name")} /></Field><Field label="Email" error={save.fields.email}><Input type="email" autoComplete="off" {...bind("email")} /></Field><Field label="Phone (optional)" error={save.fields.phone}><Input type="tel" {...bind("phone")} /></Field><Field label="Role" hint={self ? "You cannot change your own role." : `${DOES[f.role]}.`}><Select value={f.role} disabled={self} onChange={(e) => setF({ ...f, role: e.target.value as any })}>{Object.entries(ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label={p ? "New password (leave empty to keep)" : "Password"} hint="At least 10 characters." error={save.fields.password}><Input type="password" autoComplete="new-password" {...bind("password")} /></Field>{p && !self && <label className="flex items-center gap-3"><Switch checked={f.active} onCheckedChange={(active) => setF({ ...f, active })} /> {f.active ? "Can sign in" : "Cannot sign in"}</label>}<FormEnd onCancel={onDone} busy={save.isPending} label={p ? "Save account" : "Create account"} /></form>;
}
function StaffActivity() {
  const [page, setPage] = useState(1);
  const q = useAdmin<{ pages: number; rows: { id: number; user: string; action: string; path: string | null; createdAt: string }[] }>(`/audit?page=${page}`);
  return (
    <Panel title="Staff activity" className="mt-6" flush>
      <Table rows={q.data?.rows ?? []} empty="Nothing yet." cols={[{ head: "When", cell: (a) => <span className="whitespace-nowrap">{stamp(a.createdAt)}</span> }, { head: "Who", cell: (a) => a.user }, { head: "What", cell: (a) => a.action }, { head: "Where", cell: (a) => <span className="text-sm text-taupe">{a.path}</span> }]} />
      {q.data && q.data.pages > 1 && <div className="flex items-center justify-between border-t px-5 py-3"><span className="text-taupe">Page {page} of {q.data.pages}</span><span className="flex gap-2"><Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button><Button variant="outline" size="sm" disabled={page >= q.data.pages} onClick={() => setPage(page + 1)}>Older</Button></span></div>}
    </Panel>
  );
}

// Guest reviews ---------------------------------------------------------------------------
export function Reviews() {
  const q = useAdmin<Testimonial[]>("/testimonials");
  const [edit, setEdit] = useState<Testimonial | "new" | null>(null);
  const toggle = useSave((t: Testimonial) => api(`/admin/testimonials/${t.id}`, { method: "PUT", body: { ...t, published: !t.published } }), "Review updated");
  const remove = useSave((id: number) => api(`/admin/testimonials/${id}`, { method: "DELETE" }), "Review deleted");
  return (
    <Page title="Guest reviews" sub="Only add words a real guest gave you permission to use. The homepage shows the newest three." actions={<Button onClick={() => setEdit("new")}><Plus /> Add review</Button>}>
      <Load q={q}><Panel flush><Table rows={q.data ?? []} empty="No reviews yet. This section stays off the homepage until you add one." cols={[{ head: "Guest", cell: (t) => <><span className="font-semibold">{t.name}</span><span className="block text-sm text-taupe">{t.event}</span></> }, { head: "Review", cell: (t) => t.quote }, { head: "Shown", cell: (t) => <Switch checked={t.published} aria-label={`Show the review from ${t.name}`} onCheckedChange={() => toggle.mutate(t)} /> }, { head: "", right: true, cell: (t) => <span className="inline-flex gap-1"><Button variant="outline" size="sm" onClick={() => setEdit(t)}>Edit</Button><Button variant="dangerGhost" size="sm" aria-label={`Delete the review from ${t.name}`} onClick={() => remove.mutate(t.id)}><Trash2 /></Button></span> }]} /></Panel></Load>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)} title={edit === "new" ? "Add a review" : "Edit review"}>{edit && <ReviewForm review={edit === "new" ? undefined : edit} onDone={() => setEdit(null)} />}</Dialog>
    </Page>
  );
}
function ReviewForm({ review: t, onDone }: { review?: Testimonial; onDone: () => void }) {
  const [f, setF] = useState({ name: t?.name ?? "", event: t?.event ?? "", quote: t?.quote ?? "" });
  const save = useSave(() => api(t ? `/admin/testimonials/${t.id}` : "/admin/testimonials", { method: t ? "PUT" : "POST", body: { ...f, published: t?.published ?? true } }), "Review saved", onDone);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  return <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Guest's name" error={save.fields.name}><Input {...bind("name")} /></Field><Field label="Event" hint="For example: Wedding, March 2027" error={save.fields.event}><Input {...bind("event")} /></Field><Field label="What they said" error={save.fields.quote}><Textarea rows={4} {...bind("quote")} /></Field><FormEnd onCancel={onDone} busy={save.isPending} label="Save review" /></form>;
}

// Messages sent ---------------------------------------------------------------------------
type Message = { id: number; to: string; subject: string; status: string; error: string | null; createdAt: string; bookingId: number; reference: string };
const DELIVERY: Record<string, string> = { SENT: "Sent", FAILED: "Failed", NOT_SET_UP: "Not sent: email is not set up", QUEUED: "Waiting", SENDING: "Sending" };
export function Messages() {
  const q = useAdmin<Message[]>("/notifications");
  return (
    <Page title="Messages sent" sub="Emails to customers, and whether each one was really delivered to the email service."><Load q={q}><Panel flush><Table rows={q.data ?? []} empty="No messages yet." cols={[{ head: "When", cell: (m) => <span className="whitespace-nowrap">{stamp(m.createdAt)}</span> }, { head: "Booking", cell: (m) => <Link className="link tnum" to={`/admin/bookings/${m.bookingId}`}>{m.reference}</Link> }, { head: "Message", cell: (m) => <>{m.subject}<span className="block text-sm text-taupe">{m.to}</span></> }, { head: "Result", cell: (m) => <span className={m.status === "FAILED" ? "font-semibold text-danger" : m.status === "NOT_SET_UP" ? "text-taupe" : ""}>{DELIVERY[m.status]}{m.error && <span className="block text-sm font-normal text-taupe">{m.error}</span>}</span> }]} /></Panel></Load></Page>
  );
}
