import { Router } from "express";
import { z } from "zod";
import { EnquiryStatus, ExpenseCategory, GalleryCategory, Role } from "../lib/models.js";
import { balanceOf, paidOf, settings } from "../lib/bookings.js";
import { dayStart, addDays } from "../lib/dates.js";
import { db } from "../lib/store.js";
import { HttpError, notFound } from "../lib/errors.js";
import { day, id, optionalEmail, optionalText, pesewas, phone, text } from "../lib/schemas.js";
import { receivePhotos, removePhoto, savePhoto } from "../lib/uploads.js";
import { allow } from "../middleware/auth.js";
import { hash, password } from "./auth.js";

export const manageRoutes = Router();
const r = manageRoutes;
const photos = { orderBy: { sortOrder: "asc" } } as const;

// Halls -----------------------------------------------------------------------------------
const hallInput = z
  .object({
    name: text("Name", 80, 2), summary: text("Short summary", 160), description: text("Description", 1500),
    capacityMin: z.number("Enter a number.").int().min(1), capacityMax: z.number("Enter a number.").int().min(1).max(100_000),
    venuePrice: pesewas, cleaningFee: pesewas,
    facilities: z.array(text("Facility", 60)).max(30), active: z.boolean(), sortOrder: z.number().int().min(0).max(999).optional(),
  })
  .refine((h) => h.capacityMax >= h.capacityMin, { path: ["capacityMax"], message: "Must be at least the minimum." });

r.get("/halls", allow("halls.view"), async (_q, res) => {
  const halls = await db.hall.findMany({ orderBy: { sortOrder: "asc" }, include: { photos, _count: { select: { bookings: true } } } });
  res.json(halls);
});
r.post("/halls", allow("halls.manage"), async (req, res) => {
  const data = hallInput.parse(req.body);
  const base = data.name.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "hall";
  const slug = (await db.hall.findUnique({ where: { slug: base } })) ? `${base}-${Date.now().toString(36)}` : base;
  const sortOrder = data.sortOrder ?? (await db.hall.count());
  res.status(201).json(await db.hall.create({ data: { ...data, slug, sortOrder }, include: { photos } }));
});
r.put("/halls/:id", allow("halls.manage"), async (req, res) => void res.json(await db.hall.update({ where: { id: id.parse(req.params.id) }, data: hallInput.parse(req.body), include: { photos } })));
r.patch("/halls/:id", allow("halls.manage"), async (req, res) => {
  const data = z.object({ active: z.boolean().optional(), venuePrice: pesewas.optional(), cleaningFee: pesewas.optional() }).parse(req.body);
  res.json(await db.hall.update({ where: { id: id.parse(req.params.id) }, data }));
});
r.delete("/halls/:id", allow("halls.manage"), async (req, res) => {
  const hall = await db.hall.findUnique({ where: { id: id.parse(req.params.id) }, include: { photos: true, _count: { select: { bookings: true } } } });
  if (!hall) throw notFound("That hall");
  if (hall._count.bookings) throw new HttpError(409, "This hall has bookings on record. Switch it off instead.");
  await db.hall.delete({ where: { id: hall.id } });
  await Promise.all(hall.photos.map((p) => removePhoto(p.url)));
  res.json({ ok: true });
});
r.post("/halls/:id/photos", allow("halls.manage"), receivePhotos, async (req, res) => {
  const hall = await db.hall.findUnique({ where: { id: id.parse(req.params.id) }, include: { photos: true } });
  if (!hall) throw notFound("That hall");
  const files = req.files as Express.Multer.File[];
  if (!files?.length) throw new HttpError(422, "Choose at least one photo.");
  const urls: string[] = [];
  for (const f of files) urls.push(await savePhoto(f));
  await db.hallPhoto.createMany({ data: urls.map((url, i) => ({ hallId: hall.id, url, alt: hall.name, sortOrder: hall.photos.length + i })) });
  res.status(201).json(await db.hall.findUnique({ where: { id: hall.id }, include: { photos } }));
});
r.post("/halls/:id/photos/order", allow("halls.manage"), async (req, res) => {
  const hallId = id.parse(req.params.id);
  const { ids } = z.object({ ids: z.array(id).max(100) }).parse(req.body);
  await Promise.all(ids.map((pid, i) => db.hallPhoto.updateMany({ where: { id: pid, hallId }, data: { sortOrder: i } })));
  res.json({ ok: true });
});
r.delete("/halls/:id/photos/:photoId", allow("halls.manage"), async (req, res) => {
  const p = await db.hallPhoto.findFirst({ where: { id: id.parse(req.params.photoId), hallId: id.parse(req.params.id) } });
  if (!p) throw notFound("That photo");
  await db.hallPhoto.delete({ where: { id: p.id } });
  await removePhoto(p.url);
  res.json({ ok: true });
});

// Customers -------------------------------------------------------------------------------
const customerInput = z.object({ fullName: text("Full name", 100, 2), phone, email: optionalEmail, notes: optionalText(1000) });
r.get("/customers", allow("customers.view"), async (req, res) => {
  const search = z.string().trim().max(80).optional().parse(req.query.search);
  const digits = search?.replace(/\D/g, "").replace(/^(233|0)/, "");
  const rows = await db.customer.findMany({
    where: search
      ? { OR: [{ fullName: { contains: search, mode: "insensitive" } }, { email: { contains: search, mode: "insensitive" } }, ...(digits && digits.length >= 3 ? [{ phone: { contains: digits } }] : [])] }
      : {},
    orderBy: { fullName: "asc" }, take: 300,
    include: { bookings: { select: { total: true, status: true, startsAt: true, payments: { select: { amount: true, voidedAt: true } } } } },
  });
  res.json(
    rows.map(({ bookings, ...c }) => ({
      ...c, bookingCount: bookings.length, paid: bookings.reduce((s, b) => s + paidOf(b.payments), 0), balance: bookings.reduce((s, b) => s + balanceOf(b), 0),
      lastEvent: bookings.map((b) => b.startsAt).sort((a, b) => b.getTime() - a.getTime())[0] ?? null,
    })),
  );
});
r.get("/customers/:id", allow("customers.view"), async (req, res) => {
  const c = await db.customer.findUnique({ where: { id: id.parse(req.params.id) }, include: { bookings: { orderBy: { startsAt: "desc" }, include: { hall: { select: { name: true } }, payments: true } } } });
  if (!c) throw notFound("That customer");
  res.json({ ...c, bookings: c.bookings.map(({ payments, accessToken: _t, ...b }) => ({ ...b, paid: paidOf(payments), balance: balanceOf({ ...b, payments }) })) });
});
r.post("/customers", allow("customers.manage"), async (req, res) => {
  const data = customerInput.parse(req.body);
  if (await db.customer.findUnique({ where: { phone: data.phone } })) throw new HttpError(409, "A customer with that phone number already exists.", { phone: "Already in use." });
  res.status(201).json(await db.customer.create({ data }));
});
r.put("/customers/:id", allow("customers.manage"), async (req, res) => void res.json(await db.customer.update({ where: { id: id.parse(req.params.id) }, data: customerInput.parse(req.body) })));

// Services --------------------------------------------------------------------------------
const serviceInput = z.object({ name: text("Name", 80, 2), description: text("Description", 300), price: pesewas.nullable(), active: z.boolean(), sortOrder: z.number().int().min(0).max(999).default(0) });
r.get("/services", allow("services.view"), async (_q, res) => void res.json(await db.service.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] })));
r.post("/services", allow("services.manage"), async (req, res) => void res.status(201).json(await db.service.create({ data: serviceInput.parse(req.body) })));
r.put("/services/:id", allow("services.manage"), async (req, res) => void res.json(await db.service.update({ where: { id: id.parse(req.params.id) }, data: serviceInput.parse(req.body) })));
r.delete("/services/:id", allow("services.manage"), async (req, res) => {
  await db.service.delete({ where: { id: id.parse(req.params.id) } });
  res.json({ ok: true });
});

// Gallery ---------------------------------------------------------------------------------
r.get("/gallery", allow("gallery.manage"), async (_q, res) => void res.json(await db.galleryImage.findMany({ orderBy: [{ sortOrder: "asc" }, { id: "asc" }] })));
r.post("/gallery", allow("gallery.manage"), receivePhotos, async (req, res) => {
  const input = z.object({ category: z.enum(GalleryCategory), caption: text("Caption", 160) }).parse(req.body);
  const files = req.files as Express.Multer.File[];
  if (!files?.length) throw new HttpError(422, "Choose at least one photo.", { photos: "Choose at least one photo." });
  let sortOrder = await db.galleryImage.count();
  for (const f of files) await db.galleryImage.create({ data: { url: await savePhoto(f), ...input, sortOrder: sortOrder++ } });
  res.status(201).json({ ok: true });
});
r.post("/gallery/order", allow("gallery.manage"), async (req, res) => {
  const { ids } = z.object({ ids: z.array(id).max(1000) }).parse(req.body);
  await Promise.all(ids.map((gid, i) => db.galleryImage.updateMany({ where: { id: gid }, data: { sortOrder: i } })));
  res.json({ ok: true });
});
r.patch("/gallery/:id", allow("gallery.manage"), async (req, res) => {
  const data = z.object({ caption: text("Caption", 160).optional(), category: z.enum(GalleryCategory).optional(), published: z.boolean().optional() }).parse(req.body);
  res.json(await db.galleryImage.update({ where: { id: id.parse(req.params.id) }, data }));
});
r.delete("/gallery/:id", allow("gallery.manage"), async (req, res) => {
  const g = await db.galleryImage.delete({ where: { id: id.parse(req.params.id) } });
  await removePhoto(g.url);
  res.json({ ok: true });
});

// Enquiries -------------------------------------------------------------------------------
r.get("/enquiries", allow("enquiries.manage"), async (_q, res) => void res.json(await db.enquiry.findMany({ orderBy: { createdAt: "desc" }, take: 300 })));
r.patch("/enquiries/:id", allow("enquiries.manage"), async (req, res) =>
  void res.json(await db.enquiry.update({ where: { id: id.parse(req.params.id) }, data: z.object({ status: z.enum(EnquiryStatus) }).parse(req.body) })),
);

// Expenses --------------------------------------------------------------------------------
const expenseInput = z
  .object({ category: z.enum(ExpenseCategory), description: text("Description", 200), amount: pesewas.min(1, "Enter an amount above zero."), spentOn: day })
  .transform((e) => ({ ...e, spentOn: dayStart(e.spentOn) }));
r.get("/expenses", allow("expenses.manage"), async (req, res) => {
  const q = z.object({ from: day, to: day }).parse(req.query);
  const from = dayStart(q.from);
  const to = dayStart(q.to);
  const [expenses, payments] = await Promise.all([
    db.expense.findMany({ where: { spentOn: { gte: from, lte: to } }, orderBy: [{ spentOn: "desc" }, { id: "desc" }], include: { recordedBy: { select: { name: true } } } }),
    db.payment.findMany({
      where: { voidedAt: null, receivedAt: { gte: from, lt: addDays(to, 1) } }, orderBy: { receivedAt: "desc" },
      include: { booking: { select: { id: true, reference: true, contactName: true } }, recordedBy: { select: { name: true } } },
    }),
  ]);
  const sum = (rows: { amount: number }[]) => rows.reduce((s, x) => s + x.amount, 0);
  const income = sum(payments);
  const spent = sum(expenses);
  res.json({ expenses, payments, totals: { income, simulated: sum(payments.filter((p) => p.method === "SIMULATED")), spent, net: income - spent } });
});
r.post("/expenses", allow("expenses.manage"), async (req, res) => void res.status(201).json(await db.expense.create({ data: { ...expenseInput.parse(req.body), recordedById: req.user!.id } })));
r.put("/expenses/:id", allow("expenses.manage"), async (req, res) => void res.json(await db.expense.update({ where: { id: id.parse(req.params.id) }, data: expenseInput.parse(req.body) })));
r.delete("/expenses/:id", allow("expenses.manage"), async (req, res) => {
  await db.expense.delete({ where: { id: id.parse(req.params.id) } });
  res.json({ ok: true });
});

// Staff -----------------------------------------------------------------------------------
const staffSelect = { id: true, name: true, email: true, phone: true, role: true, active: true, lastLoginAt: true, isDemo: true, createdAt: true } as const;
const staffBase = z.object({ name: text("Name", 100, 2), email: z.email("Enter a valid email address.").transform((e) => e.toLowerCase()), phone: z.union([z.literal("").transform(() => null), z.null(), phone]), role: z.enum(Role), active: z.boolean() });
r.get("/staff", allow("staff.manage"), async (_q, res) => void res.json(await db.user.findMany({ select: staffSelect, orderBy: { id: "asc" } })));
r.post("/staff", allow("staff.manage"), async (req, res) => {
  const { password: pw, ...data } = staffBase.extend({ password }).parse(req.body);
  if (await db.user.findUnique({ where: { email: data.email } })) throw new HttpError(409, "That email already has an account.", { email: "Already in use." });
  res.status(201).json(await db.user.create({ data: { ...data, passwordHash: await hash(pw) }, select: staffSelect }));
});
r.put("/staff/:id", allow("staff.manage"), async (req, res) => {
  const userId = id.parse(req.params.id);
  const { password: pw, ...data } = staffBase.extend({ password: z.union([z.literal(""), password]).optional() }).parse(req.body);
  const user = await db.user.findUnique({ where: { id: userId } });
  if (!user) throw notFound("That staff account");
  if (userId === req.user!.id && (data.role !== user.role || !data.active)) throw new HttpError(409, "You cannot change your own role or switch off your own account.");
  const signOut = !!pw || data.role !== user.role || data.active !== user.active;
  res.json(
    await db.user.update({
      where: { id: userId },
      data: { ...data, ...(pw ? { passwordHash: await hash(pw) } : {}), ...(signOut && userId !== req.user!.id ? { tokenVersion: { increment: 1 } } : {}) },
      select: staffSelect,
    }),
  );
});

// Settings --------------------------------------------------------------------------------
r.get("/settings", allow("settings.manage"), async (_q, res) => void res.json(await settings()));
r.put("/settings", allow("settings.manage"), async (req, res) => {
  const data = z
    .object({
      businessName: text("Business name", 100), tagline: text("Tagline", 160), phone, whatsapp: phone, email: optionalEmail,
      address: text("Address", 250), plusCode: text("Plus code", 60), directionsUrl: z.url({ protocol: /^https$/, error: "Enter a full https link." }), openingInfo: text("Opening information", 160),
      oneEventPerDay: z.boolean(), defaultDurationHrs: z.number().int().min(1).max(24), turnaroundHours: z.number().int().min(0).max(24),
      minNoticeDays: z.number().int().min(0).max(90), maxAdvanceMonths: z.number().int().min(1).max(36),
      depositPercent: z.number().int().min(0).max(100), paymentInstructions: text("Payment instructions", 600), simulatedPayments: z.boolean(),
    })
    .partial()
    .parse(req.body);
  res.json(await db.settings.update({ where: { id: 1 }, data }));
});
