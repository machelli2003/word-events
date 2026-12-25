import { Download } from "lucide-react";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { api } from "@/lib/api";
import { addDays, cn, ghs, isoDay, monthName, shiftMonth, shortDate } from "@/lib/utils";
import { Load, Page, Panel, Table, useAdmin } from "./kit";

const TYPES = { daily: "Daily bookings", monthly: "Monthly bookings", revenue: "Revenue", halls: "Hall performance", outstanding: "Outstanding payments" };
type Report = { title: string; note?: string; columns: { key: string; label: string; money?: boolean }[]; rows: any[]; totals?: any };
export default function Reports() {
  const [params, setParams] = useSearchParams();
  const type = (params.get("type") ?? "monthly") as keyof typeof TYPES;
  const month = isoDay().slice(0, 7);
  const end = (m: string) => addDays(`${shiftMonth(m, 1)}-01`, -1);
  const [r, setR] = useState({ from: `${shiftMonth(month, -5)}-01`, to: end(shiftMonth(month, 2)) });
  const presets: [string, string, string][] = [["This month", `${month}-01`, end(month)], ["Last month", `${shiftMonth(month, -1)}-01`, end(shiftMonth(month, -1))], ["This year", `${month.slice(0, 4)}-01-01`, `${month.slice(0, 4)}-12-31`], ["Next 90 days", isoDay(), addDays(isoDay(), 90)]];
  const ok = !!r.from && !!r.to && r.from <= r.to;
  const q = useAdmin<Report>(`/reports/${type}?from=${r.from}&to=${r.to}`, ok);
  const download = async () => {
    const csv = await api<string>(`/admin/reports/${type}?from=${r.from}&to=${r.to}&format=csv`);
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    Object.assign(document.createElement("a"), { href: url, download: `${type}-${r.from}-to-${r.to}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  const show = (c: Report["columns"][number], v: any) => (v === undefined ? "" : c.money ? ghs(v) : c.key === "occupancy" ? `${v}%` : /^\d{4}-\d{2}-\d{2}$/.test(v) ? shortDate(v) : /^\d{4}-\d{2}$/.test(v) ? monthName(v) : v);
  return (
    <Page title="Reports" actions={<Button variant="outline" disabled={!ok || !q.data?.rows.length} onClick={() => void download()}><Download /> Download CSV</Button>}>
      <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Report">{Object.entries(TYPES).map(([k, v]) => <button key={k} aria-pressed={type === k} onClick={() => setParams({ type: k }, { replace: true })} className={cn("h-10 rounded-sm border px-4 text-[0.95rem] font-medium", type === k ? "border-charcoal bg-charcoal text-ivory" : "bg-white hover:border-charcoal")}>{v}</button>)}</div>
      <div className="mb-5 flex flex-wrap items-end gap-4"><Field label="From"><Input type="date" value={r.from} onChange={(e) => setR({ ...r, from: e.target.value })} /></Field><Field label="To" error={ok ? undefined : "Choose a later date."}><Input type="date" value={r.to} onChange={(e) => setR({ ...r, to: e.target.value })} /></Field><div className="flex flex-wrap gap-x-4 gap-y-1 pb-2.5">{presets.map(([l, from, to]) => <button key={l} className="link" onClick={() => setR({ from, to })}>{l}</button>)}</div></div>
      {ok && <Load q={q}>{q.data && <Panel title={q.data.title} flush>{q.data.note && <p className="px-5 pb-4 text-taupe">{q.data.note}</p>}
        <Table rows={q.data.rows} empty="Nothing to report in these dates." cols={q.data.columns.map((c, i) => ({ head: c.label, right: i > 0 && q.data!.rows.every((x) => typeof x[c.key] === "number"), cell: (x: any) => (c.key === "reference" ? <Link className="link tnum" to={`/admin/bookings/${x.id}`}>{x.reference}</Link> : <span className="whitespace-nowrap">{show(c, x[c.key])}</span>) }))}
          foot={q.data.totals && <tfoot><tr className="tnum border-t-2 border-charcoal font-semibold">{q.data.columns.map((c, i) => <td key={c.key} className={cn("px-3 py-3 whitespace-nowrap first:pl-5 last:pr-5", i > 0 && "text-right")}>{show(c, q.data!.totals[c.key])}</td>)}</tr></tfoot>} /></Panel>}</Load>}
    </Page>
  );
}
