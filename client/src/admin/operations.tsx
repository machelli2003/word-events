import { Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { api } from "@/lib/api";
import { clock, cn, localPhone, longDate } from "@/lib/utils";
import { Empty, Load, Page, Panel, useAdmin, useCan, useSave } from "./kit";

type Task = { id: number; title: string; assigneeId: number | null; assignee: string | null; done: boolean; doneBy: string | null };
type Event = { id: number; reference: string; eventType: string; contactName: string; contactPhone?: string; hall: { name: string }; startsAt: string; endsAt: string; guestCount: number; specialRequests: string | null; services: string[]; notes?: { id: string; body: string }[]; tasks: Task[] };

export default function Operations() {
  const manage = useCan()("operations.manage");
  const q = useAdmin<{ events: Event[]; team: { id: number; name: string }[] }>("/operations");
  const save = useSave((v: { id: number; [k: string]: any }) => { const { id, ...body } = v; return api(`/admin/tasks/${id}`, { method: "PATCH", body }); }, "Saved");
  const remove = useSave((id: number) => api(`/admin/tasks/${id}`, { method: "DELETE" }), "Job removed");
  return (
    <Page title="Event prep" sub={manage ? "Confirmed events in the next 60 days. Give each job to someone, and tick it off when it is done." : "Events with a job for you."}>
      <Load q={q}>
        <div className="space-y-5">
          {q.data?.events.map((e) => {
            const done = e.tasks.filter((t) => t.done).length;
            return (
              <Panel key={e.id}>
                <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
                  <div>
                    <h2 className="text-lg font-semibold">{manage ? <Link className="hover:underline" to={`/admin/bookings/${e.id}`}>{e.eventType}, {e.contactName}</Link> : `${e.eventType}, ${e.contactName}`}</h2>
                    <p>{e.hall.name}, {e.guestCount} guests</p><p className="text-taupe">{longDate(e.startsAt)}, {clock(e.startsAt)} to {clock(e.endsAt)}</p>
                    {e.contactPhone && <p><a className="link tnum" href={`tel:${e.contactPhone}`}>{localPhone(e.contactPhone)}</a></p>}
                    {e.services.length > 0 && <p className="mt-3"><strong>Extras:</strong> {e.services.join(", ")}</p>}
                    {e.specialRequests && <p className="mt-3 whitespace-pre-wrap"><strong>Requests:</strong> {e.specialRequests}</p>}
                    {e.notes?.map((n) => <p key={n.id} className="mt-3 border-l-2 border-champagne pl-3 text-sm">{n.body}</p>)}
                  </div>
                  <div>
                    <div className="flex justify-between text-sm font-semibold"><span>Jobs</span><span className="tnum">{done} of {e.tasks.length} done</span></div>
                    <div className="mt-2 mb-3 h-1.5 bg-line/60"><div className="h-full bg-free-ink transition-[width]" style={{ width: `${e.tasks.length ? (done / e.tasks.length) * 100 : 0}%` }} /></div>
                    <ul className="divide-y">{e.tasks.map((t) => (
                      <li key={t.id} className="flex flex-wrap items-center gap-3 py-2">
                        <label className="flex min-w-48 flex-1 cursor-pointer items-center gap-3"><input type="checkbox" key={`${t.done}${save.isError}`} className="size-5 accent-free-ink" defaultChecked={t.done} onChange={(x) => save.mutate({ id: t.id, done: x.target.checked })} /><span className={cn(t.done && "text-taupe line-through")}>{t.title}</span>{t.doneBy && <span className="text-sm text-taupe">{t.doneBy}</span>}</label>
                        {manage && <><Select aria-label={`Who does ${t.title}`} className="h-9 w-44" value={t.assigneeId ?? ""} onChange={(x) => save.mutate({ id: t.id, assigneeId: x.target.value ? Number(x.target.value) : null })}><option value="">Nobody yet</option>{q.data!.team.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select><Button variant="ghost" size="icon" aria-label={`Remove ${t.title}`} onClick={() => remove.mutate(t.id)}><Trash2 /></Button></>}
                      </li>))}</ul>
                    {manage && <AddJob event={e.id} />}
                  </div>
                </div>
              </Panel>
            );
          })}
          {!q.data?.events.length && <Panel><Empty>{manage ? "No confirmed events coming up." : "You have no jobs at the moment."}</Empty></Panel>}
        </div>
      </Load>
    </Page>
  );
}

function AddJob({ event }: { event: number }) {
  const [title, setTitle] = useState("");
  const add = useSave(() => api(`/admin/operations/${event}/tasks`, { method: "POST", body: { title } }), "Job added", () => setTitle(""));
  return <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (title.trim()) add.mutate(); }}><Input aria-label="New job" placeholder="Add a job" className="h-9" maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /><Button type="submit" size="sm" variant="outline" disabled={!title.trim()} busy={add.isPending}><Plus /> Add</Button></form>;
}
