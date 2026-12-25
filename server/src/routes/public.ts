import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { assertFree, balanceOf, customerFor, findClash, loadDiary, newReference, newToken, paidOf, priceBooking, settings } from "../lib/bookings.js";
import { addDays, addHours, addMonths, at, dayStart, toDay, today } from "../lib/dates.js";
import { db } from "../lib/store.js";
import { env } from "../lib/env.js";
import { HttpError, notFound } from "../lib/errors.js";
import { day, optionalEmail, phone, publicBooking, text } from "../lib/schemas.js";

export const publicRoutes = Router();
const limit = (max: number, minutes: number) =>
  rateLimit({ windowMs: minutes * 60_000, limit: max, standardHeaders: "draft-8", legacyHeaders: false, skip: () => env.isTest, message: { error: "Too many requests. Wait a few minutes and try again." } });

const photos = { orderBy: { sortOrder: "asc" } } as const;

publicRoutes.get("/site", async (_req, res) => {
  const [s, halls, services, gallery] = await Promise.all([
    settings(),
    db.hall.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, include: { photos } }),
    db.service.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" } }),
    db.galleryImage.findMany({ where: { published: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] }),
  ]);
  const { id: _id, paymentInstructions: _p, ...business } = s;
  res.json({ business, halls, services, gallery });
});

async function activeHall(slug: string) {
  const hall = await db.hall.findFirst({ where: { slug, active: true } });
  if (!hall) throw notFound("That hall");
  return hall;
}

const HOURS_OF_DAY = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);

publicRoutes.get("/halls/:slug/availability", async (req, res) => {
  const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(req.query.month);
  const hall = await activeHall(req.params.slug);
  const rules = await settings();
  const first = dayStart(`${month}-01`);
  const last = addDays(addMonths(first, 1), -1);
  const diary = await loadDiary(db, hall.id, first, last, rules);
  const earliest = addDays(today(), rules.minNoticeDays);
  const latest = addMonths(today(), rules.maxAdvanceMonths);
  const days: { date: string; status: "available" | "booked" | "blocked" | "closed" }[] = [];
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const date = toDay(d);
    if (d < earliest || d > latest) {
      days.push({ date, status: "closed" });
      continue;
    }
    const clashes = HOURS_OF_DAY.map((t) => findClash(diary, at(date, t), addHours(at(date, t), 1), { publicRules: true }));
    days.push({ date, status: clashes.some((c) => c === null) ? "available" : clashes.includes("booked") ? "booked" : "blocked" });
  }
  res.json({ days });
});

publicRoutes.get("/halls/:slug/times", async (req, res) => {
  const q = z.object({ date: day, hours: z.coerce.number().int().min(1).max(24) }).parse(req.query);
  const hall = await activeHall(req.params.slug);
  const start = dayStart(q.date);
  const diary = await loadDiary(db, hall.id, start, addDays(start, 2), await settings());
  res.json({ times: HOURS_OF_DAY.map((t) => ({ time: t, free: !findClash(diary, at(q.date, t), addHours(at(q.date, t), q.hours), { publicRules: true }) })) });
});

publicRoutes.post("/bookings", limit(12, 60), async (req, res) => {
  const input = publicBooking.parse(req.body);
  const rules = await settings();
  const startsAt = at(input.eventDate, input.startTime);
  const endsAt = addHours(startsAt, input.durationHours);
  const eventDay = dayStart(input.eventDate);
  if (eventDay < addDays(today(), rules.minNoticeDays)) throw new HttpError(422, "That date is too soon to book online. Call us and we will try to help.", { eventDate: "Too soon to book online." });
  if (eventDay > addMonths(today(), rules.maxAdvanceMonths)) throw new HttpError(422, `Bookings open ${rules.maxAdvanceMonths} months ahead.`, { eventDate: "Too far ahead." });

  const booking = await db.$transaction(async (tx) => {
    const hall = await tx.hall.findFirst({ where: { id: input.hallId, active: true } });
    if (!hall) throw notFound("That hall");
    if (input.guestCount > hall.capacityMax) {
      throw new HttpError(422, `${hall.name} holds up to ${hall.capacityMax} guests.`, { guestCount: `Up to ${hall.capacityMax} guests.` });
    }
    await assertFree(tx, hall, startsAt, endsAt, rules, { publicRules: true });
    const ids = [...new Set(input.serviceIds)];
    const chosen = await tx.service.findMany({ where: { id: { in: ids }, active: true } });
    if (chosen.length !== ids.length) throw new HttpError(422, "One of the services is no longer offered. Review your selection.", { serviceIds: "Review your selection." });
    const customer = await customerFor(tx, input);
    // Prices always come from the hall and service records. Anything the browser sends about money is ignored.
    return tx.booking.create({
      data: {
        reference: newReference(), accessToken: newToken(), hallId: hall.id, customerId: customer.id,
        contactName: input.fullName, contactPhone: input.phone, contactEmail: input.email,
        eventType: input.eventType, guestCount: input.guestCount, startsAt, endsAt, specialRequests: input.specialRequests,
        ...priceBooking(hall.venuePrice, hall.cleaningFee, chosen),
        services: { create: chosen.map((s) => ({ serviceId: s.id, name: s.name, price: s.price })) },
        activities: { create: { message: "Booking request sent from the website" } },
      },
    });
  });
  res.status(201).json({ reference: booking.reference, token: booking.accessToken });
});

publicRoutes.post("/bookings/find", limit(15, 15), async (req, res) => {
  const q = z.object({ reference: text("Reference", 20), phone }).parse(req.body);
  const b = await db.booking.findFirst({ where: { reference: q.reference.toUpperCase(), contactPhone: q.phone } });
  if (!b) throw new HttpError(404, "No booking matches that reference and phone number. Check both and try again.");
  res.json({ reference: b.reference, token: b.accessToken });
});

async function byToken(reference: string, token: unknown) {
  const b = await db.booking.findFirst({
    where: { reference, accessToken: z.string().min(20).catch("-").parse(token) },
    include: { hall: { include: { photos } }, services: true, payments: true },
  });
  if (!b) throw notFound("That booking");
  return b;
}

publicRoutes.get("/bookings/:reference", limit(120, 15), async (req, res) => {
  const b = await byToken(String(req.params.reference), req.headers["x-booking-token"]);
  const s = await settings();
  const paid = paidOf(b.payments);
  res.json({
    reference: b.reference, status: b.status, eventType: b.eventType, guestCount: b.guestCount,
    startsAt: b.startsAt, endsAt: b.endsAt, specialRequests: b.specialRequests, cancelReason: b.cancelReason,
    hall: { name: b.hall.name, slug: b.hall.slug, photo: b.hall.photos[0] ?? null },
    contactName: b.contactName, contactPhone: b.contactPhone, contactEmail: b.contactEmail,
    hallPrice: b.hallPrice, cleaningFee: b.cleaningFee, servicesTotal: b.servicesTotal, total: b.total,
    services: b.services.map(({ name, price }) => ({ name, price })),
    paid, balance: balanceOf(b),
    deposit: Math.max(0, Math.min(b.total, Math.ceil((b.total * s.depositPercent) / 100)) - paid),
    depositPercent: s.depositPercent, simulatedPayments: s.simulatedPayments,
    paymentInstructions: b.status === "AWAITING_PAYMENT" ? s.paymentInstructions : null,
    createdAt: b.createdAt,
  });
});

/** Demonstration only. Records a payment marked SIMULATED. No money moves. */
publicRoutes.post("/bookings/:reference/simulate-payment", limit(12, 60), async (req, res) => {
  const found = await byToken(String(req.params.reference), req.headers["x-booking-token"]);
  const s = await settings();
  if (!s.simulatedPayments) throw new HttpError(403, "Simulated payments are switched off.");
  await db.$transaction(async (tx) => {
    const b = await tx.booking.findUniqueOrThrow({ where: { id: found.id }, include: { payments: true } });
    if (b.status !== "AWAITING_PAYMENT") throw new HttpError(409, "This booking is not waiting for a payment.");
    const amount = Math.min(b.total, Math.ceil((b.total * s.depositPercent) / 100)) - paidOf(b.payments);
    if (amount <= 0) throw new HttpError(409, "The deposit is already covered.");
    await tx.payment.create({ data: { bookingId: b.id, amount, method: "SIMULATED", isDemo: true, note: "Simulated from the customer page. No money was collected." } });
    await tx.bookingActivity.create({ data: { bookingId: b.id, message: "Customer ran a simulated deposit payment (demo, no money collected)" } });
  });
  res.json({ ok: true });
});

publicRoutes.post("/enquiries", limit(8, 60), async (req, res) => {
  const data = z.object({ name: text("Name", 100, 2), phone, email: optionalEmail, message: text("Message", 2000, 5) }).parse(req.body);
  await db.enquiry.create({ data });
  res.status(201).json({ ok: true });
});
