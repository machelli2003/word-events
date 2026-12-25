// Runs the real API on a throwaway in-memory demo. Your saved demo data is never touched.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";

process.env.NODE_ENV = "test";
delete process.env.DEMO_PASSWORD;
process.env.UPLOAD_DIR = "/tmp/word-events-test-uploads";

const { createApp } = await import("../src/app.js");
const { db, openStore } = await import("../src/lib/store.js");
const { seed } = await import("../src/lib/seed.js");
const sharp = (await import("sharp")).default;

let base = "";
let server: ReturnType<ReturnType<typeof createApp>["listen"]>;
const cookies: Record<string, string> = {};
const PASS = "WordDemo-2026";

async function call(method: string, path: string, body?: unknown, as?: string, headers: Record<string, string> = {}) {
  const form = body instanceof FormData;
  const res = await fetch(base + path, {
    method,
    headers: { ...(body && !form ? { "content-type": "application/json" } : {}), ...(as ? { cookie: cookies[as]! } : {}), ...headers },
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  });
  const text = await res.text();
  let data: any = text;
  try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, headers: res.headers };
}
const dayFrom = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
let halls: any[] = [];
const hall = (slug: string) => halls.find((h) => h.slug === slug);
const guest = (over: object = {}) => ({
  hallId: hall("dorcas-reward").id, eventType: "Engagement", eventDate: dayFrom(100), startTime: "10:00", durationHours: 6, guestCount: 120,
  fullName: "Test Guest", phone: "0240000001", email: "guest@example.com", specialRequests: "", serviceIds: [], ...over,
});
const staffForm = (over: object = {}) => ({ ...guest(), services: [], ...over });

before(async () => {
  await openStore(null, seed);
  server = createApp().listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  halls = (await call("GET", "/public/site")).data.halls;
  for (const [as, email] of [["owner", "owner@wordevents.demo"], ["manager", "manager@wordevents.demo"], ["reception", "reception@wordevents.demo"]] as const) {
    const r = await call("POST", "/auth/login", { email, password: PASS });
    assert.equal(r.status, 200);
    cookies[as] = r.headers.get("set-cookie")!.split(";")[0]!;
  }
});
after(() => void server.close());

test("published prices match the official website", () => {
  const want: Record<string, [number, number, number, number]> = {
    "joseph-price": [300, 500, 3500, 3900], "prophet-tb-joshua": [400, 500, 15100, 15500], "abraham-arena": [300, 500, 4000, 4400],
    "simon-peters-pillar": [100, 150, 2500, 2900], "dorcas-reward": [100, 150, 2000, 2400],
  };
  assert.equal(halls.length, 5);
  for (const [slug, [min, max, venue, total]] of Object.entries(want)) {
    const h = hall(slug);
    assert.deepEqual([h.capacityMin, h.capacityMax, h.venuePrice / 100, (h.venuePrice + h.cleaningFee) / 100], [min, max, venue, total]);
  }
});

test("a guest can book, and the server sets the price", async () => {
  const { data: services } = await call("GET", "/admin/services", undefined, "owner");
  const [dj, flowers] = services;
  await call("PUT", `/admin/services/${dj.id}`, { ...dj, price: 60000 }, "owner");
  const made = await call("POST", "/public/bookings", { ...guest(), serviceIds: [dj.id, flowers.id], total: 1, hallPrice: 1 });
  assert.equal(made.status, 201);
  const page = await call("GET", `/public/bookings/${made.data.reference}`, undefined, undefined, { "x-booking-token": made.data.token });
  assert.equal(page.data.total, 200000 + 40000 + 60000);
  assert.equal(page.data.servicesTotal, 60000);
  assert.equal(page.data.status, "PENDING");
  assert.equal(page.data.services.find((s: any) => s.name === flowers.name).price, null);
  assert.equal((await call("GET", `/public/bookings/${made.data.reference}`)).status, 404, "no token, no details");
  assert.equal((await call("POST", "/public/bookings/find", { reference: made.data.reference, phone: "+233 24 000 0001" })).status, 200);
  assert.equal((await call("POST", "/public/bookings/find", { reference: made.data.reference, phone: "0240000002" })).status, 404);
});

test("form mistakes are refused with a message for each field", async () => {
  const r = await call("POST", "/public/bookings", { ...guest({ eventDate: "2027-02-30", phone: "12", email: "nope", fullName: "", guestCount: 0 }) });
  assert.equal(r.status, 422);
  for (const f of ["eventDate", "phone", "email", "fullName", "guestCount"]) assert.ok(r.data.fields[f], f);
  assert.equal((await call("POST", "/public/bookings", guest({ guestCount: 151, eventDate: dayFrom(101) }))).status, 422);
  assert.equal((await call("POST", "/public/bookings", guest({ eventDate: dayFrom(-1) }))).status, 422);
  assert.equal((await call("POST", "/public/bookings", guest({ eventDate: dayFrom(500) }))).status, 422);
});

test("a taken date cannot be booked again, but another hall can", async () => {
  assert.equal((await call("POST", "/public/bookings", guest({ startTime: "20:00", durationHours: 2 }))).status, 409);
  const month = dayFrom(100).slice(0, 7);
  const cal = await call("GET", `/public/halls/dorcas-reward/availability?month=${month}`);
  assert.equal(cal.data.days.find((d: any) => d.date === dayFrom(100)).status, "booked");
  assert.equal((await call("POST", "/public/bookings", guest({ hallId: hall("simon-peters-pillar").id }))).status, 201);
});

test("ten people submitting at once get one booking", async () => {
  const results = await Promise.all(Array.from({ length: 10 }, (_, i) => call("POST", "/public/bookings", guest({ eventDate: dayFrom(110), phone: `02400001${10 + i}` }))));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(results.filter((r) => r.status === 409).length, 9);
});

test("staff can place two events on one day only when they do not collide", async () => {
  const early = await call("POST", "/admin/bookings", staffForm({ eventDate: dayFrom(120), startTime: "08:00", durationHours: 4 }), "reception");
  assert.equal(early.status, 201);
  assert.equal((await call("POST", "/admin/bookings", staffForm({ eventDate: dayFrom(120), startTime: "13:00", durationHours: 4 }), "reception")).status, 409, "inside turnaround time");
  assert.equal((await call("POST", "/admin/bookings", staffForm({ eventDate: dayFrom(120), startTime: "14:00", durationHours: 4 }), "reception")).status, 201);
});

test("blocked dates are closed to everyone, and a booked date cannot be blocked", async () => {
  const block = await call("POST", "/admin/blocks", { hallId: null, startDate: dayFrom(130), endDate: dayFrom(131), reason: "Maintenance" }, "manager");
  assert.equal(block.status, 201);
  assert.equal((await call("POST", "/public/bookings", guest({ eventDate: dayFrom(130) }))).status, 409);
  assert.equal((await call("POST", "/public/bookings", guest({ eventDate: dayFrom(129), startTime: "22:00" }))).status, 409, "runs past midnight into the block");
  assert.equal((await call("POST", "/admin/blocks", { hallId: hall("dorcas-reward").id, startDate: dayFrom(100), endDate: dayFrom(100), reason: "x" }, "manager")).status, 409);
  assert.equal((await call("DELETE", `/admin/blocks/${block.data.id}`, undefined, "manager")).status, 200);
  assert.equal((await call("POST", "/public/bookings", guest({ eventDate: dayFrom(130) }))).status, 201);
});

test("status, payments and balance follow the rules", async () => {
  const made = await call("POST", "/admin/bookings", staffForm({ eventDate: dayFrom(140) }), "owner");
  const path = `/admin/bookings/${made.data.id}`;
  const pay = (amount: number, as = "manager") => call("POST", `${path}/payments`, { amount, method: "CASH", receivedOn: dayFrom(0) }, as);
  assert.equal((await pay(1000)).status, 409, "pending bookings take no money");
  assert.equal((await call("GET", path, undefined, "owner")).data.balance, 0, "pending bookings owe nothing");
  assert.equal((await call("POST", `${path}/status`, { status: "COMPLETED" }, "manager")).status, 409);
  assert.equal((await call("POST", `${path}/status`, { status: "CONFIRMED" }, "manager")).data.balance, 240000);
  assert.equal((await call("POST", `${path}/status`, { status: "COMPLETED" }, "manager")).status, 409, "event has not happened");
  assert.equal((await pay(240001)).status, 422, "cannot overpay");
  assert.equal((await pay(100000)).data.balance, 140000);
  const both = await Promise.all([pay(140000), pay(140000)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [201, 422], "two staff cannot both take the balance");
  const full = await call("GET", path, undefined, "owner");
  assert.equal(full.data.balance, 0);
  assert.equal((await call("POST", `${path}/payments/${full.data.payments[0].id}/void`, {}, "manager")).status, 403);
  assert.ok((await call("POST", `${path}/payments/${full.data.payments[0].id}/void`, {}, "owner")).data.balance > 0);
});

test("cancelling frees the date, and reopening is refused once it is retaken", async () => {
  const a = await call("POST", "/admin/bookings", staffForm({ eventDate: dayFrom(150) }), "owner");
  assert.equal((await call("POST", `/admin/bookings/${a.data.id}/status`, { status: "CANCELLED", reason: "Test" }, "manager")).status, 200);
  assert.equal((await call("POST", "/public/bookings", guest({ eventDate: dayFrom(150) }))).status, 201);
  assert.equal((await call("POST", `/admin/bookings/${a.data.id}/status`, { status: "PENDING" }, "manager")).status, 409);
});

test("editing recalculates the total and keeps the booking's own slot", async () => {
  const a = await call("POST", "/admin/bookings", staffForm({ eventDate: dayFrom(160) }), "owner");
  const same = await call("PUT", `/admin/bookings/${a.data.id}`, staffForm({ eventDate: dayFrom(160), startTime: "11:00", services: [{ serviceId: null, name: "Quoted decor", price: 50000 }] }), "manager");
  assert.equal(same.status, 200);
  assert.equal(same.data.total, 290000);
  const moved = await call("PUT", `/admin/bookings/${a.data.id}`, staffForm({ hallId: hall("abraham-arena").id, eventDate: dayFrom(160), guestCount: 400 }), "manager");
  assert.equal(moved.data.total, 440000);
});

test("a simulated payment is labelled and never overpays", async () => {
  const made = await call("POST", "/public/bookings", guest({ eventDate: dayFrom(170) }));
  const headers = { "x-booking-token": made.data.token };
  const sim = () => call("POST", `/public/bookings/${made.data.reference}/simulate-payment`, {}, undefined, headers);
  assert.equal((await sim()).status, 409, "not accepted yet");
  const row = await db.booking.findUniqueOrThrow({ where: { reference: made.data.reference } });
  await call("POST", `/admin/bookings/${row.id}/status`, { status: "AWAITING_PAYMENT" }, "manager");
  assert.equal((await sim()).status, 200);
  assert.equal((await sim()).status, 409);
  const pays = await db.payment.findMany({ where: { bookingId: row.id } });
  assert.deepEqual(pays.map((p) => [p.method, p.amount]), [["SIMULATED", 120000]]);
  assert.equal((await db.booking.findUniqueOrThrow({ where: { id: row.id } })).status, "AWAITING_PAYMENT", "staff still confirm by hand");
});

test("each role reaches only its own areas, enforced by the server", async () => {
  const matrix: [string, string, Record<string, number>][] = [
    ["GET", "/admin/bookings", { reception: 200, manager: 200, owner: 200 }], ["GET", "/admin/customers", { reception: 200, manager: 200, owner: 200 }],
    ["GET", "/admin/enquiries", { reception: 200, manager: 200, owner: 200 }], ["GET", "/admin/gallery", { reception: 403, manager: 200, owner: 200 }],
    [`GET`, `/admin/expenses?from=${dayFrom(-30)}&to=${dayFrom(0)}`, { reception: 403, manager: 200, owner: 200 }],
    ["GET", `/admin/reports/revenue?from=${dayFrom(-30)}&to=${dayFrom(0)}`, { reception: 403, manager: 200, owner: 200 }],
    ["GET", "/admin/staff", { reception: 403, manager: 403, owner: 200 }], ["GET", "/admin/settings", { reception: 403, manager: 403, owner: 200 }],
  ];
  for (const [method, path, want] of matrix) {
    assert.equal((await call(method, path)).status, 401, `${path} signed out`);
    for (const [as, status] of Object.entries(want)) assert.equal((await call(method, path, undefined, as)).status, status, `${as} ${path}`);
  }
  assert.equal((await call("PATCH", `/admin/halls/${halls[0].id}`, { venuePrice: 1 }, "reception")).status, 403);
  const some = (await call("GET", "/admin/bookings", undefined, "owner")).data.rows[0];
  assert.equal((await call("POST", `/admin/bookings/${some.id}/status`, { status: "CONFIRMED" }, "reception")).status, 403);
  assert.equal((await call("GET", "/admin/dashboard", undefined, "reception")).data.money, null);
  assert.ok((await call("GET", "/admin/dashboard", undefined, "manager")).data.money);
});

test("sign-in, forged origins and staff changes are handled safely", async () => {
  assert.equal((await call("POST", "/auth/login", { email: "owner@wordevents.demo", password: "wrong" })).status, 401);
  assert.equal((await call("POST", "/auth/login", { email: "owner@wordevents.demo", password: PASS }, undefined, { origin: "https://evil.example" })).status, 403);
  const email = `temp${Date.now()}@example.com`;
  const temp = { name: "Temp Person", email, phone: "", role: "RECEPTIONIST", active: true, password: "a-long-password" };
  assert.equal((await call("POST", "/admin/staff", { ...temp, password: "short" }, "owner")).status, 422);
  const made = await call("POST", "/admin/staff", temp, "owner");
  assert.equal(made.status, 201);
  assert.equal(made.data.passwordHash, undefined);
  cookies.temp = (await call("POST", "/auth/login", { email, password: temp.password })).headers.get("set-cookie")!.split(";")[0]!;
  assert.equal((await call("GET", "/auth/me", undefined, "temp")).status, 200);
  await call("PUT", `/admin/staff/${made.data.id}`, { ...temp, password: "", active: false }, "owner");
  assert.equal((await call("GET", "/auth/me", undefined, "temp")).status, 401, "switched off at once");
  const me = (await call("GET", "/auth/me", undefined, "owner")).data;
  assert.equal((await call("PUT", `/admin/staff/${me.id}`, { name: me.name, email: me.email, phone: "", role: "MANAGER", active: true }, "owner")).status, 409);
  await db.user.delete({ where: { id: made.data.id } });
});

test("halls, services, gallery, customers and expenses can be created, changed and removed", async () => {
  const input = { name: "Test Hall", summary: "s", description: "d", capacityMin: 10, capacityMax: 20, venuePrice: 1000, cleaningFee: 0, facilities: ["Fans"], active: true };
  const h = await call("POST", "/admin/halls", input, "manager");
  assert.equal(h.status, 201);
  assert.equal((await call("PUT", `/admin/halls/${h.data.id}`, { ...input, capacityMax: 5 }, "manager")).status, 422);
  await call("PATCH", `/admin/halls/${h.data.id}`, { active: false }, "manager");
  assert.ok(!(await call("GET", "/public/site")).data.halls.some((x: any) => x.name === "Test Hall"));
  const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#123" } }).png().toBuffer();
  const form = (bytes: Uint8Array, name: string, extra: Record<string, string> = {}) => {
    const f = new FormData();
    f.append("photos", new Blob([bytes as BlobPart], { type: "image/png" }), name);
    for (const [k, v] of Object.entries(extra)) f.append(k, v);
    return f;
  };
  const up = await call("POST", `/admin/halls/${h.data.id}/photos`, form(png, "a.png"), "manager");
  assert.match(up.data.photos[0].url, /^\/uploads\/[0-9a-f-]+\.webp$/);
  assert.equal((await call("POST", `/admin/halls/${h.data.id}/photos`, form(Buffer.from("<script>alert(1)</script>"), "evil.png"), "manager")).status, 422, "fake photo");
  assert.equal((await call("POST", `/admin/halls/${h.data.id}/photos`, form(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><script/></svg>'), "x.svg"), "manager")).status, 422, "svg");
  assert.equal((await call("DELETE", `/admin/halls/${h.data.id}`, undefined, "manager")).status, 200);
  assert.equal((await call("DELETE", `/admin/halls/${hall("dorcas-reward").id}`, undefined, "manager")).status, 409, "has bookings");

  assert.equal((await call("POST", "/admin/gallery", form(png, "g.png", { category: "WEDDINGS", caption: "Test photo" }), "manager")).status, 201);
  const g = (await call("GET", "/admin/gallery", undefined, "manager")).data.find((x: any) => x.caption === "Test photo");
  assert.equal((await call("PATCH", `/admin/gallery/${g.id}`, { published: false }, "manager")).data.published, false);
  assert.equal((await call("DELETE", `/admin/gallery/${g.id}`, undefined, "manager")).status, 200);

  const s = await call("POST", "/admin/services", { name: "Test service", description: "d", price: null, active: true }, "manager");
  assert.equal((await call("PUT", `/admin/services/${s.data.id}`, { name: "Test service", description: "d", price: 5000, active: true }, "manager")).data.price, 5000);
  assert.equal((await call("DELETE", `/admin/services/${s.data.id}`, undefined, "manager")).status, 200);

  const c = await call("POST", "/admin/customers", { fullName: "Crud Person", phone: "0240009999", email: "", notes: "" }, "reception");
  assert.equal(c.status, 201);
  assert.equal((await call("POST", "/admin/customers", { fullName: "Copy", phone: "+233240009999", email: "" }, "reception")).status, 409);
  await db.customer.delete({ where: { id: c.data.id } });

  const e = await call("POST", "/admin/expenses", { category: "CLEANING", description: "Test", amount: 100, spentOn: dayFrom(0) }, "manager");
  assert.equal(e.status, 201);
  assert.equal((await call("DELETE", `/admin/expenses/${e.data.id}`, undefined, "manager")).status, 200);
  assert.equal((await call("PUT", "/admin/settings", { depositPercent: 140 }, "owner")).status, 422);
});

test("reports count only money received, and CSV is safe to open", async () => {
  const range = `from=${dayFrom(-200)}&to=${dayFrom(200)}`;
  const rev = (await call("GET", `/admin/reports/revenue?${range}`, undefined, "owner")).data;
  const real = await db.payment.sum("amount", { where: { voidedAt: null } });
  assert.equal(rev.totals.received, real);
  for (const type of ["daily", "monthly", "revenue", "halls", "outstanding"]) {
    const csv = await call("GET", `/admin/reports/${type}?${range}&format=csv`, undefined, "manager");
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get("content-type")!, /text\/csv/);
    assert.ok(csv.data.split("\r\n").length > 2, type);
  }
  await call("POST", "/public/bookings", guest({ eventDate: dayFrom(180), fullName: "=HYPERLINK(1)" }));
  const row = await db.booking.findFirstOrThrow({ where: { contactName: "=HYPERLINK(1)" } });
  await call("POST", `/admin/bookings/${row.id}/status`, { status: "CONFIRMED" }, "owner");
  const out = await call("GET", `/admin/reports/outstanding?${range}&format=csv`, undefined, "owner");
  assert.ok(out.data.includes("'=HYPERLINK(1)"));
  assert.equal((await call("GET", `/admin/reports/constructor?${range}`, undefined, "owner")).status, 404);
});
