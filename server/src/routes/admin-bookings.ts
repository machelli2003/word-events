import { Router } from "express";
import { z } from "zod";
import { BookingStatus, PaymentMethod } from "../lib/models.js";
import { assertFree, balanceOf, customerFor, newReference, newToken, nextStatuses, paidOf, priceBooking, settings, STATUS_LABEL } from "../lib/bookings.js";
import { addDays, addHours, at, dayStart, toDay } from "../lib/dates.js";
import { db } from "../lib/store.js";
import { HttpError, notFound } from "../lib/errors.js";
import { day, id, optionalText, pesewas, staffBooking, text } from "../lib/schemas.js";
import { allow } from "../middleware/auth.js";

export const bookingRoutes = Router();
const cedis = (p: number) => `GH₵${(p / 100).toLocaleString("en-GH", { minimumFractionDigits: 2 })}`;

bookingRoutes.get("/bookings", allow("bookings.view"), async (req, res) => {
  const q = z
    .object({
      search: z.string().trim().max(80).optional(), status: z.enum(BookingStatus).optional(), hallId: id.optional(),
      from: day.optional(), to: day.optional(), page: z.coerce.number().int().min(1).default(1),
      sort: z.enum(["event", "newest"]).default("newest"),
    })
    .parse(Object.fromEntries(Object.entries(req.query).filter(([, v]) => v !== "")));
  const digits = q.search?.replace(/\D/g, "").replace(/^(233|0)/, "");
  const where: Record<string, unknown> = {
    status: q.status, hallId: q.hallId,
    startsAt: { gte: q.from && dayStart(q.from), lt: q.to && addDays(dayStart(q.to), 1) },
    ...(q.search
      ? {
          OR: [
            { reference: { contains: q.search, mode: "insensitive" } },
            { contactName: { contains: q.search, mode: "insensitive" } },
            { contactEmail: { contains: q.search, mode: "insensitive" } },
            { eventType: { contains: q.search, mode: "insensitive" } },
            ...(digits && digits.length >= 3 ? [{ contactPhone: { contains: digits } }] : []),
          ],
        }
      : {}),
  };
  const size = 20;
  const [total, rows] = await Promise.all([
    db.booking.count({ where }),
    db.booking.findMany({ where, orderBy: q.sort === "event" ? { startsAt: "asc" } : { createdAt: "desc" }, skip: (q.page - 1) * size, take: size, include: { hall: { select: { name: true } }, payments: true } }),
  ]);
  res.json({ total, pages: Math.max(1, Math.ceil(total / size)), rows: rows.map(({ payments, accessToken: _t, ...b }) => ({ ...b, paid: paidOf(payments), balance: balanceOf({ ...b, payments }) })) });
});

async function detail(bookingId: number) {
  const b = await db.booking.findUnique({
    where: { id: bookingId },
    include: {
      hall: { include: { photos: { orderBy: { sortOrder: "asc" }, take: 1 } } }, customer: true, services: { orderBy: { id: "asc" } },
      payments: { orderBy: { receivedAt: "desc" }, include: { recordedBy: { select: { name: true } } } },
      notes: { orderBy: { createdAt: "desc" }, include: { author: { select: { name: true } } } },
      activities: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
    },
  });
  if (!b) throw notFound("That booking");
  const { accessToken: _t, ...rest } = b;
  return { ...rest, paid: paidOf(b.payments), balance: balanceOf(b), nextStatuses: nextStatuses(b.status) };
}
bookingRoutes.get("/bookings/:id", allow("bookings.view"), async (req, res) => void res.json(await detail(id.parse(req.params.id))));

bookingRoutes.post("/bookings", allow("bookings.create"), async (req, res) => {
  const input = staffBooking.parse(req.body);
  const startsAt = at(input.eventDate, input.startTime);
  const endsAt = addHours(startsAt, input.durationHours);
  const rules = await settings();
  const booking = await db.$transaction(async (tx) => {
    const hall = await tx.hall.findUnique({ where: { id: input.hallId } });
    if (!hall?.active) throw new HttpError(422, "That hall is switched off.", { hallId: "Choose an active hall." });
    if (input.guestCount > hall.capacityMax) throw new HttpError(422, `${hall.name} holds up to ${hall.capacityMax} guests.`, { guestCount: `Up to ${hall.capacityMax} guests.` });
    await assertFree(tx, hall, startsAt, endsAt, rules, { publicRules: false });
    const customer = await customerFor(tx, input);
    // Listed services keep their set price. Only staff who manage bookings can quote a different one, by editing.
    const listed = await tx.service.findMany({ where: { id: { in: input.services.flatMap((s) => s.serviceId ?? []) } } });
    const services = input.services.map((s) => listed.find((l) => l.id === s.serviceId)).filter((s) => s !== undefined);
    return tx.booking.create({
      data: {
        reference: newReference(), accessToken: newToken(), source: "STAFF", hallId: hall.id, customerId: customer.id,
        contactName: input.fullName, contactPhone: input.phone, contactEmail: input.email, eventType: input.eventType,
        guestCount: input.guestCount, startsAt, endsAt, specialRequests: input.specialRequests,
        ...priceBooking(hall.venuePrice, hall.cleaningFee, services),
        services: { create: services.map((s) => ({ serviceId: s.id, name: s.name, price: s.price })) },
        activities: { create: { userId: req.user!.id, message: "Booking created by staff" } },
      },
    });
  });
  res.status(201).json({ id: booking.id, reference: booking.reference });
});

bookingRoutes.put("/bookings/:id", allow("bookings.manage"), async (req, res) => {
  const bookingId = id.parse(req.params.id);
  const input = staffBooking.parse(req.body);
  const startsAt = at(input.eventDate, input.startTime);
  const endsAt = addHours(startsAt, input.durationHours);
  const rules = await settings();
  await db.$transaction(async (tx) => {
    const current = await tx.booking.findUnique({ where: { id: bookingId }, include: { payments: true, hall: true } });
    if (!current) throw notFound("That booking");
    if (current.status === "CANCELLED") throw new HttpError(409, "Reopen this booking before editing it.");
    const hall = await tx.hall.findUniqueOrThrow({ where: { id: input.hallId } });
    if (input.guestCount > hall.capacityMax) throw new HttpError(422, `${hall.name} holds up to ${hall.capacityMax} guests.`, { guestCount: `Up to ${hall.capacityMax} guests.` });
    await assertFree(tx, hall, startsAt, endsAt, rules, { publicRules: false, excludeId: bookingId });
    const moved = hall.id !== current.hallId;
    const price = priceBooking(input.hallPrice ?? (moved ? hall.venuePrice : current.hallPrice), input.cleaningFee ?? (moved ? hall.cleaningFee : current.cleaningFee), input.services);
    const paid = paidOf(current.payments);
    if (price.total < paid) throw new HttpError(422, `${cedis(paid)} has already been received, so the total cannot go below that.`);
    const changes = [
      moved && `hall to ${hall.name}`,
      (startsAt.getTime() !== current.startsAt.getTime() || endsAt.getTime() !== current.endsAt.getTime()) && `time to ${toDay(startsAt)} ${input.startTime}`,
      input.guestCount !== current.guestCount && `guests to ${input.guestCount}`,
      price.total !== current.total && `total to ${cedis(price.total)}`,
    ].filter(Boolean);
    await tx.bookingService.deleteMany({ where: { bookingId } });
    await tx.booking.update({
      where: { id: bookingId },
      data: {
        hallId: hall.id, contactName: input.fullName, contactPhone: input.phone, contactEmail: input.email, eventType: input.eventType,
        guestCount: input.guestCount, startsAt, endsAt, specialRequests: input.specialRequests, ...price,
        services: { create: input.services },
        activities: { create: { userId: req.user!.id, message: changes.length ? `Changed ${changes.join(", ")}` : "Booking details edited" } },
      },
    });
  });
  res.json(await detail(bookingId));
});

bookingRoutes.post("/bookings/:id/status", allow("bookings.manage"), async (req, res) => {
  const bookingId = id.parse(req.params.id);
  const input = z.object({ status: z.enum(BookingStatus), reason: optionalText(300) }).parse(req.body);
  const rules = await settings();
  await db.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: bookingId }, include: { hall: true } });
    if (!b) throw notFound("That booking");
    if (!nextStatuses(b.status).includes(input.status)) throw new HttpError(409, `A ${STATUS_LABEL[b.status].toLowerCase()} booking cannot become ${STATUS_LABEL[input.status].toLowerCase()}.`);
    if (input.status === "COMPLETED" && b.startsAt > new Date()) throw new HttpError(409, "This event has not happened yet.");
    if (b.status === "CANCELLED") await assertFree(tx, b.hall, b.startsAt, b.endsAt, rules, { publicRules: false, excludeId: b.id });
    const verb = b.status === "CANCELLED" ? "Booking reopened as pending" : `Marked ${STATUS_LABEL[input.status].toLowerCase()}`;
    await tx.booking.update({
      where: { id: bookingId },
      data: {
        status: input.status, cancelReason: input.status === "CANCELLED" ? input.reason : null,
        activities: { create: { userId: req.user!.id, message: input.status === "CANCELLED" && input.reason ? `${verb}: ${input.reason}` : verb } },
      },
    });
  });
  res.json(await detail(bookingId));
});

bookingRoutes.post("/bookings/:id/payments", allow("payments.record"), async (req, res) => {
  const bookingId = id.parse(req.params.id);
  const input = z
    .object({ amount: pesewas.min(1, "Enter an amount above zero."), method: z.enum(PaymentMethod), reference: optionalText(80), note: optionalText(300), receivedOn: day })
    .parse(req.body);
  const when = input.receivedOn === toDay(new Date()) ? new Date() : dayStart(input.receivedOn);
  if (when > new Date()) throw new HttpError(422, "A payment cannot be received in the future.", { receivedOn: "Choose today or earlier." });
  await db.$transaction(async (tx) => {
    const b = await tx.booking.findUnique({ where: { id: bookingId }, include: { payments: true } });
    if (!b) throw notFound("That booking");
    if (b.status === "PENDING" || b.status === "CANCELLED") throw new HttpError(409, "Accept this booking before recording a payment.");
    const left = balanceOf(b);
    if (input.amount > left) throw new HttpError(422, left ? `Only ${cedis(left)} is outstanding.` : "This booking is fully paid.", { amount: `Up to ${cedis(left)}.` });
    await tx.payment.create({ data: { bookingId, amount: input.amount, method: input.method, reference: input.reference, note: input.note, receivedAt: when, recordedById: req.user!.id, isDemo: input.method === "SIMULATED" } });
    await tx.bookingActivity.create({ data: { bookingId, userId: req.user!.id, message: `${input.method === "SIMULATED" ? "Simulated payment" : "Payment"} of ${cedis(input.amount)} recorded` } });
  });
  res.status(201).json(await detail(bookingId));
});

bookingRoutes.post("/bookings/:id/payments/:paymentId/void", allow("payments.void"), async (req, res) => {
  const bookingId = id.parse(req.params.id);
  const p = await db.payment.findFirst({ where: { id: id.parse(req.params.paymentId), bookingId, voidedAt: null } });
  if (!p) throw notFound("That payment");
  await db.payment.update({ where: { id: p.id }, data: { voidedAt: new Date() } });
  await db.bookingActivity.create({ data: { bookingId, userId: req.user!.id, message: `Payment of ${cedis(p.amount)} voided` } });
  res.json(await detail(bookingId));
});

bookingRoutes.post("/bookings/:id/notes", allow("bookings.create"), async (req, res) => {
  const bookingId = id.parse(req.params.id);
  const { body } = z.object({ body: text("Note", 1000) }).parse(req.body);
  await db.bookingNote.create({ data: { bookingId, body, authorId: req.user!.id } });
  res.status(201).json(await detail(bookingId));
});

// Calendar -------------------------------------------------------------------------------

bookingRoutes.get("/calendar", allow("calendar.view"), async (req, res) => {
  const q = z.object({ from: day, to: day }).parse(req.query);
  const from = dayStart(q.from);
  const to = addDays(dayStart(q.to), 1);
  if (to.getTime() - from.getTime() > 70 * 86_400_000) throw new HttpError(422, "Choose a shorter range.");
  const [bookings, blocks] = await Promise.all([
    db.booking.findMany({
      where: { status: { not: "CANCELLED" }, startsAt: { lt: to }, endsAt: { gt: from } }, orderBy: { startsAt: "asc" },
      select: { id: true, reference: true, contactName: true, eventType: true, status: true, startsAt: true, endsAt: true, guestCount: true, isDemo: true, hallId: true, hall: { select: { name: true } } },
    }),
    db.hallBlock.findMany({ where: { startDate: { lt: to }, endDate: { gte: from } }, include: { hall: { select: { name: true } } }, orderBy: { startDate: "asc" } }),
  ]);
  res.json({ bookings, blocks });
});

bookingRoutes.post("/blocks", allow("calendar.block"), async (req, res) => {
  const input = z.object({ hallId: id.nullable(), startDate: day, endDate: day, reason: text("Reason", 120) }).parse(req.body);
  const startDate = dayStart(input.startDate);
  const endDate = dayStart(input.endDate);
  if (endDate < startDate) throw new HttpError(422, "The last day comes before the first.", { endDate: "Choose a later date." });
  const clash = await db.booking.findFirst({
    where: { status: { not: "CANCELLED" }, startsAt: { lt: addDays(endDate, 1) }, endsAt: { gt: startDate }, ...(input.hallId ? { hallId: input.hallId } : {}) },
    include: { hall: { select: { name: true } } },
  });
  if (clash) throw new HttpError(409, `${clash.hall.name} has booking ${clash.reference} on ${toDay(clash.startsAt)}. Move or cancel it first.`);
  res.status(201).json(await db.hallBlock.create({ data: { hallId: input.hallId, startDate, endDate, reason: input.reason } }));
});
bookingRoutes.delete("/blocks/:id", allow("calendar.block"), async (req, res) => {
  await db.hallBlock.delete({ where: { id: id.parse(req.params.id) } });
  res.json({ ok: true });
});
