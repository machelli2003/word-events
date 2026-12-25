import { Router } from "express";
import { z } from "zod";
import { balanceOf, OWING, paidOf, STATUS_LABEL } from "../lib/bookings.js";
import { toCsv } from "../lib/csv.js";
import { addDays, dayStart, monthStart, toDay, today } from "../lib/dates.js";
import { db } from "../lib/store.js";
import { HttpError } from "../lib/errors.js";
import { can } from "../lib/permissions.js";
import { day } from "../lib/schemas.js";
import { allow } from "../middleware/auth.js";

export const insightRoutes = Router();

const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / 86_400_000);

insightRoutes.get("/dashboard", allow("dashboard.view"), async (req, res) => {
  const finance = can(req.user!.role, "finance.view");
  const now = today();
  const tomorrow = addDays(now, 1);
  const m0 = monthStart(now);
  const m1 = monthStart(now, 1);
  const listing = { select: { id: true, reference: true, contactName: true, eventType: true, startsAt: true, endsAt: true, guestCount: true, status: true, isDemo: true, hall: { select: { name: true } } } } as const;
  const live = { in: ["PENDING", "AWAITING_PAYMENT", "CONFIRMED"] } as { in: ("PENDING" | "AWAITING_PAYMENT" | "CONFIRMED")[] };
  const [statuses, todays, upcoming, activity, halls, monthBookings, newEnquiries] = await Promise.all([
    db.booking.findMany({ select: { status: true } }),
    db.booking.findMany({ where: { status: { in: ["CONFIRMED", "COMPLETED"] }, startsAt: { lt: tomorrow }, endsAt: { gt: now } }, orderBy: { startsAt: "asc" }, ...listing }),
    db.booking.findMany({ where: { status: live, startsAt: { gte: tomorrow } }, orderBy: { startsAt: "asc" }, take: 6, ...listing }),
    db.bookingActivity.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { user: { select: { name: true } }, booking: { select: { id: true, reference: true, contactName: true } } } }),
    db.hall.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } }),
    db.booking.findMany({ where: { status: { in: ["CONFIRMED", "COMPLETED"] }, startsAt: { gte: m0, lt: m1 } }, select: { hallId: true, startsAt: true } }),
    db.enquiry.count({ where: { status: "NEW" } }),
  ]);
  const count: Record<string, number> = {};
  for (const s of statuses) count[s.status] = (count[s.status] ?? 0) + 1;
  const monthDays = daysBetween(m0, m1);
  const occupancy = halls.map((h) => {
    const days = new Set(monthBookings.filter((b) => b.hallId === h.id).map((b) => toDay(b.startsAt))).size;
    return { name: h.name, days, percent: Math.round((days / monthDays) * 100) };
  });

  let money = null;
  if (finance) {
    const from = monthStart(now, -5);
    const [payments, expenses, owing] = await Promise.all([
      db.payment.findMany({ where: { voidedAt: null, receivedAt: { gte: from, lt: m1 } }, select: { amount: true, receivedAt: true, method: true } }),
      db.expense.findMany({ where: { spentOn: { gte: from, lt: m1 } }, select: { amount: true, spentOn: true } }),
      db.booking.findMany({ where: { status: { in: OWING } }, include: { payments: true } }),
    ]);
    const months = Array.from({ length: 6 }, (_, i) => {
      const key = toDay(monthStart(now, i - 5)).slice(0, 7);
      return {
        month: key,
        income: payments.filter((p) => toDay(p.receivedAt).startsWith(key)).reduce((s, p) => s + p.amount, 0),
        expenses: expenses.filter((e) => toDay(e.spentOn).startsWith(key)).reduce((s, e) => s + e.amount, 0),
      };
    });
    const current = toDay(m0).slice(0, 7);
    const open = owing.map(balanceOf).filter((n) => n > 0);
    money = {
      months, monthRevenue: months[5]!.income,
      monthSimulated: payments.filter((p) => p.method === "SIMULATED" && toDay(p.receivedAt).startsWith(current)).reduce((s, p) => s + p.amount, 0),
      outstanding: open.reduce((s, n) => s + n, 0), outstandingCount: open.length,
    };
  }
  res.json({
    counts: { total: Object.values(count).reduce((s, n) => s + n, 0), pending: count.PENDING ?? 0, awaiting: count.AWAITING_PAYMENT ?? 0, confirmed: count.CONFIRMED ?? 0, completed: count.COMPLETED ?? 0, cancelled: count.CANCELLED ?? 0 },
    today: todays, upcoming, activity, occupancy, newEnquiries, money,
  });
});

type Column = { key: string; label: string; money?: boolean };
type Report = { title: string; columns: Column[]; rows: Record<string, any>[]; totals?: Record<string, any>; note?: string };

const REPORTS: Record<string, (from: Date, end: Date) => Promise<Report>> = {
  daily: (from, end) => grouped(from, end, 10, "Daily bookings", "Event date"),
  monthly: (from, end) => grouped(from, end, 7, "Monthly bookings", "Event month"),
  async revenue(from, end) {
    const [payments, expenses] = await Promise.all([
      db.payment.findMany({ where: { voidedAt: null, receivedAt: { gte: from, lt: end } } }),
      db.expense.findMany({ where: { spentOn: { gte: from, lt: end } } }),
    ]);
    const rows = new Map<string, any>();
    const row = (m: string) => rows.get(m) ?? rows.set(m, { month: m, payments: 0, received: 0, simulated: 0, expenses: 0, net: 0 }).get(m);
    for (const p of payments) {
      const x = row(toDay(p.receivedAt).slice(0, 7));
      x.payments++;
      x.received += p.amount;
      if (p.method === "SIMULATED") x.simulated += p.amount;
    }
    for (const e of expenses) row(toDay(e.spentOn).slice(0, 7)).expenses += e.amount;
    const list = [...rows.values()].sort((a, b) => a.month.localeCompare(b.month)).map((x) => ({ ...x, net: x.received - x.expenses }));
    return withTotals({
      title: "Revenue", rows: list, note: "Counts money received, by the date it came in. Unpaid bookings are never included.",
      columns: [{ key: "month", label: "Month" }, { key: "payments", label: "Payments" }, { key: "received", label: "Received", money: true }, { key: "simulated", label: "Of which simulated", money: true }, { key: "expenses", label: "Expenses", money: true }, { key: "net", label: "Estimated net", money: true }],
    });
  },
  async halls(from, end) {
    const halls = await db.hall.findMany({ orderBy: { sortOrder: "asc" }, include: { bookings: { where: { startsAt: { gte: from, lt: end } }, include: { payments: true } } } });
    const span = Math.max(1, daysBetween(from, end));
    return withTotals({
      title: "Hall performance", note: "Booked value covers accepted bookings only. Occupancy is the share of days with a confirmed or completed event.",
      columns: [{ key: "hall", label: "Hall" }, { key: "requests", label: "All requests" }, { key: "accepted", label: "Accepted" }, { key: "guests", label: "Guests" }, { key: "value", label: "Booked value", money: true }, { key: "received", label: "Received", money: true }, { key: "occupancy", label: "Occupancy %" }],
      rows: halls.map((h) => {
        const accepted = h.bookings.filter((b) => OWING.includes(b.status));
        const held = h.bookings.filter((b) => b.status === "CONFIRMED" || b.status === "COMPLETED");
        return {
          hall: h.name, requests: h.bookings.length, accepted: accepted.length, guests: accepted.reduce((s, b) => s + b.guestCount, 0), value: accepted.reduce((s, b) => s + b.total, 0),
          received: accepted.reduce((s, b) => s + paidOf(b.payments), 0), occupancy: Math.round((new Set(held.map((b) => toDay(b.startsAt))).size / span) * 1000) / 10,
        };
      }),
    }, ["occupancy"]);
  },
  async outstanding(from, end) {
    const bookings = await db.booking.findMany({ where: { status: { in: OWING }, startsAt: { gte: from, lt: end } }, include: { payments: true, hall: true }, orderBy: { startsAt: "asc" } });
    return withTotals({
      title: "Outstanding payments",
      columns: [{ key: "reference", label: "Reference" }, { key: "customer", label: "Customer" }, { key: "phone", label: "Phone" }, { key: "hall", label: "Hall" }, { key: "date", label: "Event date" }, { key: "status", label: "Status" }, { key: "total", label: "Total", money: true }, { key: "paid", label: "Paid", money: true }, { key: "balance", label: "Balance", money: true }],
      rows: bookings
        .map((b) => ({ id: b.id, reference: b.reference, customer: b.contactName, phone: b.contactPhone, hall: b.hall.name, date: toDay(b.startsAt), status: STATUS_LABEL[b.status], total: b.total, paid: paidOf(b.payments), balance: balanceOf(b) }))
        .filter((b) => b.balance > 0),
    });
  },
};

async function grouped(from: Date, end: Date, len: number, title: string, label: string): Promise<Report> {
  const bookings = await db.booking.findMany({ where: { startsAt: { gte: from, lt: end } }, orderBy: { startsAt: "asc" } });
  const rows = new Map<string, any>();
  for (const b of bookings) {
    const key = toDay(b.startsAt).slice(0, len);
    const x = rows.get(key) ?? { period: key, bookings: 0, pending: 0, awaiting: 0, confirmed: 0, completed: 0, cancelled: 0, guests: 0, value: 0 };
    x.bookings++;
    x[{ PENDING: "pending", AWAITING_PAYMENT: "awaiting", CONFIRMED: "confirmed", COMPLETED: "completed", CANCELLED: "cancelled" }[b.status]]++;
    if (OWING.includes(b.status)) {
      x.guests += b.guestCount;
      x.value += b.total;
    }
    rows.set(key, x);
  }
  return withTotals({
    title, rows: [...rows.values()], note: "Booked value and guests cover accepted bookings, not pending or cancelled ones. Booked value is not money received.",
    columns: [{ key: "period", label }, { key: "bookings", label: "Bookings" }, { key: "pending", label: "Pending" }, { key: "awaiting", label: "Awaiting payment" }, { key: "confirmed", label: "Confirmed" }, { key: "completed", label: "Completed" }, { key: "cancelled", label: "Cancelled" }, { key: "guests", label: "Guests" }, { key: "value", label: "Booked value", money: true }],
  });
}

function withTotals(report: Report, skip: string[] = []): Report {
  const totals: Record<string, any> = {};
  report.columns.forEach((c, i) => {
    if (i === 0) totals[c.key] = "Total";
    else if (!skip.includes(c.key) && report.rows.length && report.rows.every((r) => typeof r[c.key] === "number")) totals[c.key] = report.rows.reduce((s, r) => s + r[c.key], 0);
  });
  return { ...report, totals };
}

insightRoutes.get("/reports/:type", allow("reports.view"), async (req, res) => {
  const build = Object.hasOwn(REPORTS, String(req.params.type)) ? REPORTS[String(req.params.type)] : undefined;
  if (!build) throw new HttpError(404, "That report does not exist.");
  const q = z.object({ from: day, to: day, format: z.enum(["json", "csv"]).default("json") }).parse(req.query);
  if (q.to < q.from) throw new HttpError(422, "The end date comes before the start date.");
  const report = await build(dayStart(q.from), addDays(dayStart(q.to), 1));
  if (q.format === "json") return void res.json(report);
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${req.params.type}-${q.from}-to-${q.to}.csv"`);
  res.send(toCsv(report.columns, report.rows.length ? [...report.rows, report.totals!] : []));
});
