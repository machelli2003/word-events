import { Link } from "react-router-dom";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { DemoTag, StatusBadge } from "@/components/ui/status";
import type { Status } from "@/lib/api";
import { clock, cn, ghs, monthName, plural, shortDate, stamp } from "@/lib/utils";
import { Empty, Load, Page, Panel, useAdmin, useCan, useMe } from "./kit";

type Item = { id: number; reference: string; contactName: string; eventType: string; startsAt: string; endsAt: string; guestCount: number; status: Status; isDemo: boolean; hall: { name: string } };
type Data = {
  counts: Record<"total" | "pending" | "awaiting" | "confirmed" | "completed" | "cancelled", number>; today: Item[]; upcoming: Item[]; newEnquiries: number;
  activity: { id: number; message: string; createdAt: string; user: { name: string } | null; booking: { id: number; reference: string; contactName: string } }[];
  occupancy: { name: string; days: number; percent: number }[];
  money: { months: { month: string; income: number; expenses: number }[]; monthRevenue: number; monthSimulated: number; outstanding: number; outstandingCount: number } | null;
};
const short = (n: number) => (n >= 100_000 ? `${Math.round(n / 100_000)}k` : String(n / 100));
const mon = (ym: string) => monthName(ym).slice(0, 3);

export default function Dashboard() {
  const q = useAdmin<Data>("/dashboard");
  const can = useCan();
  const me = useMe();
  const d = q.data;
  const rate = d ? Math.round(d.occupancy.reduce((s, o) => s + o.percent, 0) / Math.max(1, d.occupancy.length)) : 0;
  const Stat = ({ label, value, sub, to }: { label: string; value: string | number; sub?: string; to?: string }) => {
    const body = <><dt className="text-taupe">{label}</dt><dd className="tnum mt-1 text-2xl font-semibold text-charcoal">{value}</dd>{sub && <dd className="mt-0.5 text-sm text-taupe">{sub}</dd>}</>;
    return to ? <Link to={to} className="block bg-white p-5 hover:bg-cream/50">{body}</Link> : <div className="bg-white p-5">{body}</div>;
  };
  return (
    <Page title="Dashboard" sub={`Signed in as ${me.name}`} actions={<><Button asChild variant="outline"><Link to="/admin/calendar">Open calendar</Link></Button><Button asChild><Link to="/admin/bookings?new=1">New booking</Link></Button></>}>
      <Load q={q}>
        {d && (
          <div className="space-y-6">
            <dl className="grid gap-px overflow-hidden rounded-md border bg-line sm:grid-cols-2 xl:grid-cols-4">
              <Stat label="Pending requests" value={d.counts.pending} sub={d.counts.pending ? "Waiting for your reply" : "All answered"} to="/admin/bookings?status=PENDING" />
              <Stat label="Confirmed" value={d.counts.confirmed} sub={`${d.counts.awaiting} awaiting payment`} to="/admin/bookings?status=CONFIRMED" />
              <Stat label="Today's events" value={d.today.length} sub={`${d.upcoming.length ? `Next on ${shortDate(d.upcoming[0]!.startsAt)}` : "None coming up"}`} to="/admin/calendar" />
              <Stat label="All bookings" value={d.counts.total} sub={`${d.counts.completed} completed, ${d.counts.cancelled} cancelled`} to="/admin/bookings" />
              {d.money && <Stat label="Received this month" value={ghs(d.money.monthRevenue)} sub={d.money.monthSimulated ? `${ghs(d.money.monthSimulated)} of it simulated` : "Payments in, not bookings made"} to="/admin/expenses" />}
              {d.money && <Stat label="Outstanding" value={ghs(d.money.outstanding)} sub={`Across ${plural(d.money.outstandingCount, "booking")}`} to="/admin/reports?type=outstanding" />}
              <Stat label="Hall occupancy this month" value={`${rate}%`} sub="Average share of days in use" />
              <Stat label="New enquiries" value={d.newEnquiries} sub="From the website" to="/admin/enquiries" />
            </dl>
            <div className="grid gap-6 xl:grid-cols-3">
              {d.money && (
                <Panel title="Money in and out, last six months" className="xl:col-span-2" actions={<span className="flex gap-4 text-sm"><span className="flex items-center gap-2"><i className="size-3 bg-charcoal" /> Received</span><span className="flex items-center gap-2"><i className="size-3 bg-champagne" /> Expenses</span></span>}>
                  <div className="h-72" role="img" aria-label={d.money.months.map((m) => `${monthName(m.month)}: received ${ghs(m.income)}, expenses ${ghs(m.expenses)}`).join(". ")}>
                    <ResponsiveContainer>
                      <BarChart data={d.money.months} margin={{ left: 0, right: 4, top: 8 }} barGap={2}>
                        <CartesianGrid vertical={false} stroke="#e6e2d6" />
                        <XAxis dataKey="month" tickFormatter={mon} tickLine={false} axisLine={false} tick={{ fill: "#5b6361", fontSize: 13 }} />
                        <YAxis tickFormatter={short} tickLine={false} axisLine={false} width={40} tick={{ fill: "#5b6361", fontSize: 13 }} />
                        <Tooltip cursor={{ fill: "#e4ece577" }} formatter={(v: any, n: any) => [ghs(Number(v)), n === "income" ? "Received" : "Expenses"]} labelFormatter={(l: any) => monthName(String(l))} contentStyle={{ borderRadius: 4, borderColor: "#ddd8c9" }} />
                        <Bar dataKey="income" fill="#171717" radius={[2, 2, 0, 0]} maxBarSize={34} isAnimationActive={false} /><Bar dataKey="expenses" fill="#c9a86a" radius={[2, 2, 0, 0]} maxBarSize={34} isAnimationActive={false} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </Panel>
              )}
              <Panel title="Occupancy by hall, this month">
                <ul className="space-y-4">{d.occupancy.map((o) => <li key={o.name}><div className="flex justify-between gap-3 text-[0.95rem]"><span>{o.name}</span><span className="tnum text-taupe">{plural(o.days, "day")}, {o.percent}%</span></div><div className="mt-1.5 h-2 bg-line/60"><div className="animate-grow h-full bg-bronze" style={{ width: `${Math.max(o.percent, o.days ? 2 : 0)}%` }} /></div></li>)}</ul>
              </Panel>
              {!d.money && <EventList title="Today's events" items={d.today} empty="No events today." />}
            </div>
            <div className="grid gap-6 xl:grid-cols-3">
              {d.money && <EventList title="Today's events" items={d.today} empty="No events today." />}
              <EventList title="Coming up" items={d.upcoming} empty="Nothing booked ahead yet." dated />
              <Panel title="Recent booking activity">
                <ol className="space-y-3.5">{d.activity.map((a) => <li key={a.id} className="text-[0.95rem]"><Link to={`/admin/bookings/${a.booking.id}`} className="font-medium hover:underline">{a.booking.contactName}</Link><span className="block">{a.message}</span><span className="text-sm text-taupe">{stamp(a.createdAt)}, {a.user?.name ?? "Website"}</span></li>)}</ol>
              </Panel>
            </div>
            {!can("finance.view") && <p className="text-taupe">Revenue figures are shown to managers and owners.</p>}
          </div>
        )}
      </Load>
    </Page>
  );
}

function EventList({ title, items, empty, dated }: { title: string; items: Item[]; empty: string; dated?: boolean }) {
  return (
    <Panel title={title} flush>
      {items.length ? <ul className="divide-y border-t">{items.map((b) => (
        <li key={b.id}><Link to={`/admin/bookings/${b.id}`} className="block px-5 py-3 hover:bg-cream/50"><span className="flex items-start justify-between gap-3"><span className="font-medium">{b.eventType}, {b.contactName}</span><StatusBadge status={b.status} /></span><span className={cn("mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-taupe")}>{dated ? `${shortDate(b.startsAt)}, ` : ""}{clock(b.startsAt)} to {clock(b.endsAt)}, {b.hall.name} {b.isDemo && <DemoTag />}</span></Link></li>
      ))}</ul> : <Empty>{empty}</Empty>}
    </Panel>
  );
}
