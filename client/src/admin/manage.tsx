import { ArrowLeft, ArrowRight, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { DemoTag, StatusBadge } from "@/components/ui/status";
import { Switch } from "@/components/ui/switch";
import { api, CATEGORY, type GalleryImage, type Service } from "@/lib/api";
import { cn, ghs, isoDay, localPhone, shortDate, stamp, toPesewas, waLink } from "@/lib/utils";
import { METHODS, type Row } from "./bookings";
import { PhotoPicker } from "./halls";
import { Confirm, Empty, FormEnd, Load, Page, Panel, ROLE, Table, useAdmin, useCan, useMe, useSave } from "./kit";

// Customers -------------------------------------------------------------------------------
type Customer = { id: number; fullName: string; phone: string; email: string | null; notes: string | null; isDemo: boolean; bookingCount: number; paid: number; balance: number; lastEvent: string | null };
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
        { head: "Name", cell: (c) => <><Link className="font-semibold hover:underline" to={`/admin/customers/${c.id}`}>{c.fullName}</Link> {c.isDemo && <DemoTag />}</> },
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
  const q = useAdmin<Customer & { createdAt: string; bookings: Row[] }>(`/customers/${id}`);
  const c = q.data;
  return <Load q={q}>{c && (
    <Page title={c.fullName} sub={<span className="flex items-center gap-3"><Link className="link" to="/admin/customers">All customers</Link>{c.isDemo && <DemoTag />}</span>} actions={can("customers.manage") && <Button variant="outline" onClick={() => setEdit(true)}>Edit</Button>}>
      <Panel className="mb-6"><div className="flex flex-wrap gap-x-10 gap-y-3"><p><span className="block text-sm text-taupe">Phone</span><a className="link tnum" href={`tel:${c.phone}`}>{localPhone(c.phone)}</a> <a className="link ml-2" href={waLink(c.phone)} target="_blank" rel="noreferrer">WhatsApp</a></p><p><span className="block text-sm text-taupe">Email</span>{c.email ?? "None"}</p><p><span className="block text-sm text-taupe">Customer since</span>{shortDate(c.createdAt)}</p><p className="min-w-60 flex-1"><span className="block text-sm text-taupe">Notes</span>{c.notes ?? "None"}</p></div></Panel>
      <Panel title="Booking history" flush><Table rows={c.bookings} onRow={(b) => go(`/admin/bookings/${b.id}`)} empty="No bookings yet." cols={[{ head: "Reference", cell: (b) => <Link className="link tnum" to={`/admin/bookings/${b.id}`}>{b.reference}</Link> }, { head: "Event", cell: (b) => b.eventType }, { head: "Hall", cell: (b) => b.hall.name }, { head: "Date", cell: (b) => shortDate(b.startsAt) }, { head: "Status", cell: (b) => <StatusBadge status={b.status} /> }, { head: "Total", right: true, cell: (b) => ghs(b.total) }, { head: "Paid", right: true, cell: (b) => ghs(b.paid) }, { head: "Balance", right: true, cell: (b) => ghs(b.balance) }]} /></Panel>
      <Dialog open={edit} onOpenChange={setEdit} title="Edit customer">{edit && <CustomerForm customer={c} onDone={() => setEdit(false)} />}</Dialog>
    </Page>
  )}</Load>;
}

// Enquiries -------------------------------------------------------------------------------
type Enquiry = { id: number; name: string; phone: string; email: string | null; message: string; status: "NEW" | "REPLIED" | "CLOSED"; isDemo: boolean; createdAt: string };
export function Enquiries() {
  const q = useAdmin<Enquiry[]>("/enquiries");
  const save = useSave((v: { id: number; status: string }) => api(`/admin/enquiries/${v.id}`, { method: "PATCH", body: { status: v.status } }), "Enquiry updated");
  return (
    <Page title="Enquiries" sub="Messages from the website's contact form."><Load q={q}>
      {q.data?.length ? <ul className="space-y-3">{q.data.map((e) => (
        <li key={e.id} className={cn("grid gap-4 rounded-md border bg-white p-5 md:grid-cols-[1fr_11rem]", e.status === "NEW" && "border-l-4 border-l-champagne")}>
          <div><p className="font-semibold">{e.name} {e.isDemo && <DemoTag />}</p><p className="text-sm text-taupe">{stamp(e.createdAt)}</p><p className="mt-2 max-w-3xl whitespace-pre-wrap">{e.message}</p><p className="mt-3 flex flex-wrap gap-x-5 gap-y-1"><a className="link tnum" href={`tel:${e.phone}`}>{localPhone(e.phone)}</a><a className="link" target="_blank" rel="noreferrer" href={waLink(e.phone, `Hello ${e.name}, thank you for your message to The Word Events Centre.`)}>Reply on WhatsApp</a>{e.email && <a className="link" href={`mailto:${e.email}`}>{e.email}</a>}</p></div>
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
    <Page title="Services" sub="Extras customers can add when they book. Leave the price empty to quote each time." actions={can && <Button onClick={() => setEdit("new")}><Plus /> Add service</Button>}>
      <Load q={q}><Panel flush><Table rows={q.data ?? []} empty="No services yet." cols={[
        { head: "Service", cell: (s) => <><span className="font-semibold">{s.name}</span><span className="block text-sm text-taupe">{s.description}</span></> },
        { head: "Price", right: true, cell: (s) => (s.price === null ? <span className="text-taupe">By quote</span> : ghs(s.price)) },
        { head: "Offered online", cell: (s) => (can ? <Switch checked={s.active} aria-label={`Offer ${s.name} online`} onCheckedChange={() => toggle.mutate(s)} /> : s.active ? "Yes" : "No") },
        ...(can ? [{ head: "", right: true, cell: (s: Service) => <span className="inline-flex gap-1"><Button variant="outline" size="sm" onClick={() => setEdit(s)}>Edit</Button><Button variant="dangerGhost" size="sm" aria-label={`Delete ${s.name}`} onClick={() => setDel(s)}><Trash2 /></Button></span> }] : []),
      ]} /></Panel></Load>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)} title={edit === "new" ? "Add a service" : "Edit service"}>{edit && <ServiceForm service={edit === "new" ? undefined : edit} next={q.data?.length ?? 0} onDone={() => setEdit(null)} />}</Dialog>
      <Confirm open={!!del} onClose={() => setDel(null)} title={`Delete ${del?.name}?`} text="Past bookings keep it on their record." action="Delete service" busy={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </Page>
  );
}
function ServiceForm({ service: s, next, onDone }: { service?: Service; next: number; onDone: () => void }) {
  const [f, setF] = useState({ name: s?.name ?? "", description: s?.description ?? "", price: s?.price == null ? "" : String(s.price / 100) });
  const save = useSave(() => api(s ? `/admin/services/${s.id}` : "/admin/services", { method: s ? "PUT" : "POST", body: { name: f.name, description: f.description, price: f.price.trim() ? toPesewas(f.price) : null, active: s?.active ?? true, sortOrder: s?.sortOrder ?? next } }), "Service saved", onDone);
  return <form noValidate className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Name" error={save.fields.name}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field><Field label="Description" error={save.fields.description}><Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field><Field label="Price (GH₵)" hint="Leave empty to quote each customer." error={save.fields.price}><Input inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field><FormEnd onCancel={onDone} busy={save.isPending} label="Save service" /></form>;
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
const EXPENSE = { CLEANING: "Cleaning", MAINTENANCE: "Maintenance", UTILITIES: "Power and utilities", SUPPLIES: "Supplies", OTHER: "Other" } as const;
type Expense = { id: number; category: keyof typeof EXPENSE; description: string; amount: number; spentOn: string; isDemo: boolean; recordedBy: { name: string } | null };
type Pay = { id: number; amount: number; method: keyof typeof METHODS; receivedAt: string; isDemo: boolean; booking: { id: number; reference: string; contactName: string } };
export function Expenses() {
  const [from, setFrom] = useState(`${isoDay().slice(0, 7)}-01`);
  const [to, setTo] = useState(isoDay());
  const [tab, setTab] = useState<"expenses" | "income">("expenses");
  const [edit, setEdit] = useState<Expense | "new" | null>(null);
  const [del, setDel] = useState<Expense | null>(null);
  const q = useAdmin<{ expenses: Expense[]; payments: Pay[]; totals: { income: number; simulated: number; spent: number; net: number } }>(`/expenses?from=${from}&to=${to}`, !!from && !!to);
  const remove = useSave((id: number) => api(`/admin/expenses/${id}`, { method: "DELETE" }), "Expense deleted", () => setDel(null));
  const t = q.data?.totals;
  return (
    <Page title="Income and expenses" sub="Income is money received. Bookings that are not paid for are left out." actions={<Button onClick={() => setEdit("new")}><Plus /> Record expense</Button>}>
      <div className="mb-5 flex flex-wrap items-end gap-4"><Field label="From"><Input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="To"><Input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field></div>
      <Load q={q}>{t && <>
        <dl className="mb-6 grid gap-px overflow-hidden rounded-md border bg-line sm:grid-cols-3">{[["Payments received", t.income, t.simulated ? `${ghs(t.simulated)} of it simulated` : ""], ["Expenses", t.spent, ""], ["Estimated net revenue", t.net, "Received minus expenses"]].map(([k, v, sub]) => <div key={k} className="bg-white p-5"><dt className="text-taupe">{k}</dt><dd className={cn("tnum mt-1 text-2xl font-semibold", Number(v) < 0 ? "text-danger" : "text-charcoal")}>{ghs(Number(v))}</dd>{sub && <dd className="text-sm text-taupe">{sub}</dd>}</div>)}</dl>
        <div className="mb-3 flex gap-2">{([["expenses", `Expenses (${q.data!.expenses.length})`], ["income", `Payments received (${q.data!.payments.length})`]] as const).map(([k, v]) => <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)} className={cn("h-10 rounded-sm border px-4 font-medium", tab === k ? "border-charcoal bg-charcoal text-ivory" : "bg-white hover:border-charcoal")}>{v}</button>)}</div>
        <Panel flush>{tab === "expenses" ? <Table rows={q.data!.expenses} empty="No expenses in these dates." cols={[{ head: "Date", cell: (x) => <span className="whitespace-nowrap">{shortDate(x.spentOn)}</span> }, { head: "Category", cell: (x) => EXPENSE[x.category] }, { head: "Description", cell: (x) => <>{x.description} {x.isDemo && <DemoTag />}</> }, { head: "Recorded by", cell: (x) => x.recordedBy?.name ?? "" }, { head: "Amount", right: true, cell: (x) => ghs(x.amount) }, { head: "", right: true, cell: (x) => <span className="inline-flex gap-1"><Button variant="outline" size="sm" onClick={() => setEdit(x)}>Edit</Button><Button variant="dangerGhost" size="sm" aria-label="Delete expense" onClick={() => setDel(x)}><Trash2 /></Button></span> }]} />
          : <Table rows={q.data!.payments} empty="No payments in these dates. Record one from a booking." cols={[{ head: "Date", cell: (p) => <span className="whitespace-nowrap">{shortDate(p.receivedAt)}</span> }, { head: "Booking", cell: (p) => <Link className="link tnum" to={`/admin/bookings/${p.booking.id}`}>{p.booking.reference}</Link> }, { head: "Customer", cell: (p) => <>{p.booking.contactName} {p.isDemo && <DemoTag />}</> }, { head: "Method", cell: (p) => METHODS[p.method] }, { head: "Amount", right: true, cell: (p) => ghs(p.amount) }]} />}</Panel>
      </>}</Load>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)} title={edit === "new" ? "Record an expense" : "Edit expense"}>{edit && <ExpenseForm expense={edit === "new" ? undefined : edit} onDone={() => setEdit(null)} />}</Dialog>
      <Confirm open={!!del} onClose={() => setDel(null)} title="Delete this expense?" text={`${del?.description}, ${del ? ghs(del.amount) : ""}. Your totals will change.`} action="Delete expense" busy={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </Page>
  );
}
function ExpenseForm({ expense: x, onDone }: { expense?: Expense; onDone: () => void }) {
  const [f, setF] = useState({ category: x?.category ?? "CLEANING", description: x?.description ?? "", amount: x ? String(x.amount / 100) : "", spentOn: x ? isoDay(x.spentOn) : isoDay() });
  const save = useSave(() => api(x ? `/admin/expenses/${x.id}` : "/admin/expenses", { method: x ? "PUT" : "POST", body: { ...f, amount: toPesewas(f.amount) } }), "Expense saved", onDone);
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (e: any) => setF({ ...f, [k]: e.target.value }) });
  return <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}><Field label="Category"><Select {...bind("category")}>{Object.entries(EXPENSE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field><Field label="Date" error={save.fields.spentOn}><Input type="date" {...bind("spentOn")} /></Field><Field label="Description" error={save.fields.description} className="sm:col-span-2"><Input {...bind("description")} /></Field><Field label="Amount (GH₵)" error={save.fields.amount}><Input inputMode="decimal" {...bind("amount")} /></Field><div className="sm:col-span-2"><FormEnd onCancel={onDone} busy={save.isPending} label="Save expense" /></div></form>;
}

// Staff -----------------------------------------------------------------------------------
type Person = { id: number; name: string; email: string; phone: string | null; role: keyof typeof ROLE; active: boolean; lastLoginAt: string | null; isDemo: boolean };
const DOES = { SUPER_ADMIN: "Everything, including staff, settings and voiding payments", MANAGER: "Bookings, payments, calendar, halls, customers, services, gallery, expenses and reports", RECEPTIONIST: "Create bookings, add notes, manage customers and answer enquiries" };
export function Staff() {
  const me = useMe();
  const q = useAdmin<Person[]>("/staff");
  const [edit, setEdit] = useState<Person | "new" | null>(null);
  return (
    <Page title="Staff" sub="Who can sign in, and what they can do." actions={<Button onClick={() => setEdit("new")}><Plus /> Add staff</Button>}>
      <Load q={q}><Panel flush><Table rows={q.data ?? []} empty="No staff yet." cols={[{ head: "Name", cell: (p) => <><span className="font-semibold">{p.name}</span> {p.id === me.id && <span className="text-taupe">(you)</span>} {p.isDemo && <DemoTag />}<span className="block text-sm text-taupe">{p.email}</span></> }, { head: "Role", cell: (p) => ROLE[p.role] }, { head: "Phone", cell: (p) => (p.phone ? localPhone(p.phone) : "") }, { head: "Last sign-in", cell: (p) => (p.lastLoginAt ? stamp(p.lastLoginAt) : "Never") }, { head: "Account", cell: (p) => (p.active ? "Active" : <span className="font-semibold text-danger">Switched off</span>) }, { head: "", right: true, cell: (p) => <Button variant="outline" size="sm" onClick={() => setEdit(p)}>Edit</Button> }]} /></Panel></Load>
      <Panel title="What each role can do" className="mt-6"><dl className="space-y-3">{Object.entries(DOES).map(([k, v]) => <div key={k} className="grid gap-x-6 sm:grid-cols-[9rem_1fr]"><dt className="font-semibold">{ROLE[k as keyof typeof ROLE]}</dt><dd className="text-taupe">{v}.</dd></div>)}</dl></Panel>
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
