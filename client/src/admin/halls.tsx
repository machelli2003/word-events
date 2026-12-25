import { ArrowLeft, ArrowRight, Plus, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { capacity } from "@/components/hall-bits";
import { Photo } from "@/components/photo";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Switch } from "@/components/ui/switch";
import { api, type Hall } from "@/lib/api";
import { cn, ghs, plural, toPesewas } from "@/lib/utils";
import { Confirm, FormEnd, Load, Page, useAdmin, useCan, useSave } from "./kit";

type H = Hall & { _count: { bookings: number } };
export default function Halls() {
  const can = useCan()("halls.manage");
  const q = useAdmin<H[]>("/halls");
  const [edit, setEdit] = useState<H | "new" | null>(null);
  const [photosOf, setPhotosOf] = useState<number | null>(null);
  const [del, setDel] = useState<H | null>(null);
  const toggle = useSave((v: { id: number; active: boolean }) => api(`/admin/halls/${v.id}`, { method: "PATCH", body: { active: v.active } }), (_r, v) => (v.active ? "Hall is on the website" : "Hall is hidden from the website"));
  const remove = useSave((id: number) => api(`/admin/halls/${id}`, { method: "DELETE" }), "Hall deleted", () => setDel(null));
  const shown = q.data?.find((h) => h.id === photosOf);
  return (
    <Page title="Halls" sub="Changes here appear on the website straight away." actions={can && <Button onClick={() => setEdit("new")}><Plus /> Add a hall</Button>}>
      <Load q={q}>
        <ul className="space-y-4">
          {q.data?.map((h) => (
            <li key={h.id} className={cn("grid gap-5 rounded-md border bg-white p-4 md:grid-cols-[14rem_1fr_auto]", !h.active && "bg-ivory")}>
              <Photo src={h.photos[0]?.url} alt={h.photos[0]?.alt ?? h.name} className={cn("aspect-[3/2] w-full rounded-sm", !h.active && "opacity-50 grayscale")} />
              <div className="min-w-0"><h2 className="text-lg font-semibold">{h.name}</h2><p className="text-taupe">{capacity(h)}, {plural(h._count.bookings, "booking")} on record</p><p className="mt-2">{h.facilities.join(", ")}</p>
                <dl className="tnum mt-3 flex flex-wrap gap-x-8 gap-y-1">{[["Venue", h.venuePrice], ["Cleaning", h.cleaningFee], ["Total", h.venuePrice + h.cleaningFee]].map(([k, v]) => <div key={k}><dt className="text-sm text-taupe">{k}</dt><dd className="font-semibold">{ghs(Number(v))}</dd></div>)}</dl></div>
              {can && <div className="flex flex-wrap items-center gap-2 md:w-40 md:flex-col md:items-stretch"><label className="flex items-center justify-between gap-3 py-1.5"><span className="text-[0.95rem]">{h.active ? "Bookable" : "Hidden"}</span><Switch checked={h.active} onCheckedChange={(active) => toggle.mutate({ id: h.id, active })} aria-label={`${h.name} bookable`} /></label><Button variant="outline" size="sm" onClick={() => setEdit(h)}>Edit details</Button><Button variant="outline" size="sm" onClick={() => setPhotosOf(h.id)}>Photos ({h.photos.length})</Button>{!h._count.bookings && <Button variant="dangerGhost" size="sm" onClick={() => setDel(h)}>Delete</Button>}</div>}
            </li>
          ))}
        </ul>
      </Load>
      <Dialog open={!!edit} onOpenChange={() => setEdit(null)} title={edit === "new" ? "Add a hall" : "Edit hall"} wide>{edit && <HallForm hall={edit === "new" ? undefined : edit} onDone={() => setEdit(null)} />}</Dialog>
      <Dialog open={!!shown} onOpenChange={() => setPhotosOf(null)} title={`Photos of ${shown?.name}`} description="The first photo is used on the website's hall cards." wide>{shown && <HallPhotos hall={shown} />}</Dialog>
      <Confirm open={!!del} onClose={() => setDel(null)} title={`Delete ${del?.name}?`} text="This removes the hall and its photos for good." action="Delete hall" busy={remove.isPending} onConfirm={() => del && remove.mutate(del.id)} />
    </Page>
  );
}

function HallForm({ hall: h, onDone }: { hall?: Hall; onDone: () => void }) {
  const [f, setF] = useState({ name: h?.name ?? "", summary: h?.summary ?? "", description: h?.description ?? "", min: String(h?.capacityMin ?? ""), max: String(h?.capacityMax ?? ""), price: h ? String(h.venuePrice / 100) : "", cleaning: String((h?.cleaningFee ?? 40000) / 100), facilities: h?.facilities.join("\n") ?? "" });
  const num = (v: string) => (v.trim() ? Number(v) : undefined);
  const save = useSave(() => api(h ? `/admin/halls/${h.id}` : "/admin/halls", { method: h ? "PUT" : "POST", body: { name: f.name, summary: f.summary, description: f.description, capacityMin: num(f.min), capacityMax: num(f.max), venuePrice: toPesewas(f.price), cleaningFee: toPesewas(f.cleaning), facilities: f.facilities.split("\n").map((x) => x.trim()).filter(Boolean), active: h?.active ?? true, sortOrder: h?.sortOrder } }), h ? "Hall saved" : "Hall added", onDone);
  const e = save.fields;
  const bind = (k: keyof typeof f) => ({ value: f[k], onChange: (ev: any) => setF({ ...f, [k]: ev.target.value }) });
  const total = toPesewas(f.price) + toPesewas(f.cleaning);
  return (
    <form noValidate onSubmit={(ev) => { ev.preventDefault(); save.mutate(); }}>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Name" error={e.name} className="sm:col-span-4"><Input {...bind("name")} /></Field>
        <Field label="Fewest guests" error={e.capacityMin}><Input type="number" min={1} {...bind("min")} /></Field><Field label="Most guests" error={e.capacityMax}><Input type="number" min={1} {...bind("max")} /></Field>
        <Field label="Venue price (GH₵)" error={e.venuePrice}><Input inputMode="decimal" {...bind("price")} /></Field><Field label="Cleaning fee (GH₵)" error={e.cleaningFee}><Input inputMode="decimal" {...bind("cleaning")} /></Field>
        <Field label="Short summary" error={e.summary} className="sm:col-span-4"><Input maxLength={160} {...bind("summary")} /></Field>
        <Field label="Description" error={e.description} className="sm:col-span-4"><Textarea rows={4} {...bind("description")} /></Field>
        <Field label="Facilities, one per line" error={e.facilities} className="sm:col-span-4"><Textarea rows={6} {...bind("facilities")} /></Field>
      </div>
      <p className="tnum mt-4 font-semibold">Total shown to customers: {Number.isFinite(total) ? ghs(total) : "enter both prices"}</p>
      {h && <p className="text-sm text-taupe">Existing bookings keep the price they were made at.</p>}
      <FormEnd onCancel={onDone} busy={save.isPending} label={h ? "Save hall" : "Add hall"} />
    </form>
  );
}

function HallPhotos({ hall }: { hall: Hall }) {
  const upload = useSave((files: FileList) => { const fd = new FormData(); for (const f of files) fd.append("photos", f); return api(`/admin/halls/${hall.id}/photos`, { method: "POST", body: fd }); }, "Photos added");
  const remove = useSave((id: number) => api(`/admin/halls/${hall.id}/photos/${id}`, { method: "DELETE" }), "Photo removed");
  const order = useSave((ids: number[]) => api(`/admin/halls/${hall.id}/photos/order`, { method: "POST", body: { ids } }), "Order saved");
  const move = (i: number, d: number) => { const ids = hall.photos.map((p) => p.id); [ids[i], ids[i + d]] = [ids[i + d]!, ids[i]!]; order.mutate(ids); };
  return (
    <>
      <PhotoPicker busy={upload.isPending} onPick={(f) => upload.mutate(f)} />
      <ul className="mt-5 grid gap-4 sm:grid-cols-3">{hall.photos.map((p, i) => <li key={p.id}><Photo src={p.url} alt={p.alt} className="aspect-[3/2] w-full rounded-sm" /><div className="mt-1 flex items-center justify-between"><span className="text-sm text-taupe">{i === 0 ? "Main photo" : `Photo ${i + 1}`}</span><span className="flex"><Button variant="ghost" size="icon" disabled={i === 0 || order.isPending} aria-label="Move earlier" onClick={() => move(i, -1)}><ArrowLeft /></Button><Button variant="ghost" size="icon" disabled={i === hall.photos.length - 1 || order.isPending} aria-label="Move later" onClick={() => move(i, 1)}><ArrowRight /></Button><Button variant="dangerGhost" size="icon" aria-label="Remove photo" disabled={remove.isPending} onClick={() => remove.mutate(p.id)}><Trash2 /></Button></span></div></li>)}</ul>
      {!hall.photos.length && <p className="mt-6 text-taupe">No photos yet. Add one so customers can see the hall.</p>}
    </>
  );
}

export function PhotoPicker({ onPick, busy }: { onPick: (f: FileList) => void; busy?: boolean }) {
  return <label className={cn("flex cursor-pointer items-center justify-center gap-3 rounded-sm border border-dashed border-bronze bg-cream/50 p-5 text-center font-medium text-charcoal hover:bg-cream has-focus-visible:outline-2 has-focus-visible:outline-bronze", busy && "pointer-events-none opacity-60")}><Upload className="size-5" aria-hidden /> {busy ? "Uploading" : "Choose photos (JPG, PNG or WebP, up to 8 MB each)"}<input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" multiple disabled={busy} onChange={(e) => { if (e.target.files?.length) onPick(e.target.files); e.target.value = ""; }} /></label>;
}
