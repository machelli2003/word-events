// Loads the demo. Runs by itself the first time the API starts, and after `npm run reset`.
import bcrypt from "bcryptjs";
import { newReference, newToken, priceBooking } from "./bookings.js";
import { addDays, addHours, at, monthStart, toDay, today } from "./dates.js";
import { db } from "./store.js";
import type { BookingStatus, ExpenseCategory, GalleryCategory, PaymentMethod } from "./models.js";

const IMG = "/images/word-events-centre";
const ghs = (n: number) => n * 100;

/* ------------------------------------------------------------------------------------------
 * REAL BUSINESS DATA. Names, capacities, prices and facilities are the ones published on
 * thewordeventscentre.com (checked 25 December 2026).
 * ---------------------------------------------------------------------------------------- */
const HALLS = [
  {
    slug: "prophet-tb-joshua", name: "Prophet TB Joshua", capacityMin: 400, capacityMax: 500, venuePrice: ghs(15100), cleaningFee: ghs(400),
    summary: "The fully air-conditioned hall, with projector and side TV.",
    description: "The centre's fully air-conditioned hall. A projector and side TV keep every row in the picture, and the DJ system is already in place, so conferences, church programmes and large receptions can start on time.",
    facilities: ["Full air conditioning", "Projector", "Side TV", "Fans", "Modern washrooms", "DJ system installed"],
    photos: [
      ["halls/prophet-tb-joshua-aisle.jpg", "Centre aisle of the Prophet TB Joshua hall, with red and blue chairs under chandeliers"],
      ["halls/prophet-tb-joshua.jpg", "Prophet TB Joshua hall seen from the front corner, with a side TV and sound equipment"],
      ["halls/prophet-tb-joshua-stage.jpg", "Front of the Prophet TB Joshua hall, with a projector screen, lectern and standing air conditioner"],
      ["halls/prophet-tb-joshua-lectern.jpg", "View across the Prophet TB Joshua hall from beside the lectern"],
      ["gallery/courtyard-conference-room.jpg", "The Prophet TB Joshua sign above the courtyard"],
    ],
  },
  {
    slug: "abraham-arena", name: "Abraham Arena", capacityMin: 300, capacityMax: 500, venuePrice: ghs(4000), cleaningFee: ghs(400),
    summary: "An enclosed hall with a long wall of windows.",
    description: "An enclosed hall for up to 500 guests, lined with windows and cooled by ceiling and standing fans. The open floor takes rows for a service or round tables for a reception.",
    facilities: ["Ceiling fans", "Standing fans", "Modern washrooms", "DJ system installed"],
    photos: [["halls/abraham-arena.jpg", "Abraham Arena, looking down the hall between two rows of white pillars"]],
  },
  {
    slug: "joseph-price", name: "Joseph Price", capacityMin: 300, capacityMax: 500, venuePrice: ghs(3500), cleaningFee: ghs(400),
    summary: "An open hall beside the garden courtyard.",
    description: "An open hall for up to 500 guests, with the garden courtyard alongside. Ceiling fans and natural air keep it comfortable, and the DJ system is installed.",
    facilities: ["Open hall", "Ceiling fans", "DJ system installed"],
    photos: [["halls/joseph-price.jpg", "Joseph Price, an open tiled hall with white pillars beside the courtyard"]],
  },
  {
    slug: "simon-peters-pillar", name: "Simon Peter's Pillar", capacityMin: 100, capacityMax: 150, venuePrice: ghs(2500), cleaningFee: ghs(400),
    summary: "An enclosed hall for smaller gatherings, with a chandelier and big windows.",
    description: "An enclosed hall sized for 100 to 150 guests, bright with windows along one side. It suits engagements, birthdays and meetings that would feel lost in a larger room.",
    facilities: ["Ceiling fans", "Standing fans", "Contemporary washrooms", "DJ system installed"],
    photos: [
      ["halls/simon-peters-pillar.jpg", "Simon Peter's Pillar, with a chandelier and windows along the right wall"],
      ["gallery/courtyard-simon-dorcas.jpg", "The Simon Peter's Pillar sign on the upper floor facing the courtyard"],
    ],
  },
  {
    slug: "dorcas-reward", name: "Dorcas Reward", capacityMin: 100, capacityMax: 150, venuePrice: ghs(2000), cleaningFee: ghs(400),
    summary: "The centre's lowest-priced hall, for 100 to 150 guests.",
    description: "An open hall for 100 to 150 guests, with fans and an installed DJ system. It is the most affordable way to host at the centre.",
    facilities: ["Open hall", "Fans", "DJ system installed"],
    photos: [
      ["halls/dorcas-reward.jpg", "Dorcas Reward, with ceiling fans and DJ equipment in place"],
      ["gallery/courtyard-simon-dorcas.jpg", "The Dorcas Reward sign on the ground floor facing the courtyard"],
    ],
  },
];

// The centre advertises these but publishes no prices, so none are made up here.
const SERVICES: [string, string][] = [
  ["Professional DJ", "A DJ to run the music on the hall's installed system."],
  ["Flower decoration", "Flowers arranged for your hall and high table."],
  ["Cutlery", "Cutlery for your guests. Tell us how many you expect."],
  ["Printing", "Programmes and invitations from the print shop on site."],
  ["Cosmetology", "Hair, nails and beauty at the centre before your event."],
  ["Barbering", "The on-site barbering shop, for the groom and his party."],
  ["Laundry", "Clothes and linen laundered at the centre."],
];

const GALLERY: [string, string, GalleryCategory][] = [
  ["hero/courtyard.jpg", "The courtyard, with halls on both sides", "PREMISES"],
  ["halls/prophet-tb-joshua-aisle.jpg", "Prophet TB Joshua hall, seated theatre style", "CONFERENCES"],
  ["gallery/striped-block.jpg", "The striped front block, inside the gate", "PREMISES"],
  ["halls/joseph-price.jpg", "Joseph Price", "EVENT_HALLS"],
  ["interiors/gold-chairs.jpg", "Gold banquet chairs set out for guests", "EVENT_HALLS"],
  ["halls/simon-peters-pillar.jpg", "Simon Peter's Pillar", "EVENT_HALLS"],
  ["gallery/courtyard-simon-dorcas.jpg", "Simon Peter's Pillar above Dorcas Reward", "PREMISES"],
  ["halls/prophet-tb-joshua-stage.jpg", "Projector screen and lectern, Prophet TB Joshua hall", "CONFERENCES"],
  ["facilities/nail-studio.jpg", "The nail studio", "FACILITIES"],
  ["halls/abraham-arena.jpg", "Abraham Arena", "EVENT_HALLS"],
  ["interiors/white-chairs.jpg", "White banquet chairs in rows", "EVENT_HALLS"],
  ["hero/street-front.jpg", "The centre from the road", "PREMISES"],
  ["interiors/window-hall.jpg", "An enclosed hall looking across the courtyard", "EVENT_HALLS"],
  ["facilities/salon.jpg", "The salon and barbering shop", "FACILITIES"],
  ["halls/prophet-tb-joshua-lectern.jpg", "Prophet TB Joshua hall from the lectern", "CONFERENCES"],
  ["interiors/open-hall.jpg", "An open hall on the ground floor", "EVENT_HALLS"],
  ["gallery/turf-staircase.jpg", "The staircase down to the courtyard", "PREMISES"],
  ["facilities/generators.jpg", "Standby generators", "FACILITIES"],
  ["interiors/red-chairs.jpg", "Red folding chairs, set for an evening", "EVENT_HALLS"],
  ["halls/dorcas-reward.jpg", "Dorcas Reward", "EVENT_HALLS"],
  ["facilities/treatment-room.jpg", "Beauty treatment room", "FACILITIES"],
  ["interiors/pillared-hall.jpg", "A pillared hall with standing fans", "EVENT_HALLS"],
  ["facilities/washroom.jpg", "Washroom", "FACILITIES"],
  ["interiors/chandelier-hall.jpg", "An enclosed hall with a chandelier", "EVENT_HALLS"],
  ["facilities/printing-shop.jpg", "The printing shop", "FACILITIES"],
  ["gallery/courtyard-conference-room.jpg", "The upper walkway and garden", "PREMISES"],
];

/* ------------------------------------------------------------------------------------------
 * DEMONSTRATION DATA. Invented people, numbers and events, every row flagged isDemo.
 * Dates are set from the day the demo is loaded, so the demo always looks current.
 * ---------------------------------------------------------------------------------------- */
const PEOPLE = [
  "Akosua Frimpong", "Kwame Boateng", "Efua Mensah", "Yaw Asante", "Abena Owusu", "Kofi Adjei", "Adwoa Sarpong", "Kojo Antwi-Danso", "Esi Quansah", "Nana Yaa Opoku",
  "Selorm Agbeko", "Mabel Tetteh", "Ibrahim Alhassan", "Gifty Amankwah", "Daniel Lartey", "Rita Dzokoto", "Samuel Nkansah", "Patience Aidoo",
];

type Row = [hall: string, dayOffset: number, person: number, type: string, guests: number, start: string, hours: number, status: BookingStatus, paidShare: number, extras?: [string, number][]];
const J = "joseph-price", P = "prophet-tb-joshua", A = "abraham-arena", S = "simon-peters-pillar", D = "dorcas-reward";
const PLAN: Row[] = [
  [A, -152, 0, "Wedding reception", 380, "12:00", 8, "COMPLETED", 1], [D, -147, 1, "Birthday celebration", 110, "15:00", 6, "COMPLETED", 1],
  [P, -138, 2, "Conference", 450, "08:00", 9, "COMPLETED", 1], [J, -124, 3, "Church or religious programme", 420, "09:00", 6, "COMPLETED", 1],
  [S, -117, 4, "Engagement", 120, "10:00", 6, "COMPLETED", 1, [["Flower decoration", 900]]], [A, -103, 5, "Wedding", 410, "10:00", 9, "COMPLETED", 1, [["Professional DJ", 700]]],
  [P, -96, 6, "Church or religious programme", 480, "08:00", 10, "COMPLETED", 1], [D, -89, 7, "Private celebration", 100, "16:00", 5, "COMPLETED", 1],
  [J, -82, 8, "Wedding reception", 350, "13:00", 8, "COMPLETED", 1], [S, -75, 9, "Corporate gathering", 130, "09:00", 7, "COMPLETED", 1],
  [P, -61, 10, "Wedding", 460, "10:00", 10, "COMPLETED", 1, [["Flower decoration", 2200]]], [A, -54, 11, "Conference", 320, "08:00", 8, "COMPLETED", 1],
  [J, -47, 12, "Private celebration", 400, "11:00", 7, "COMPLETED", 1], [D, -40, 13, "Engagement", 140, "10:00", 6, "CANCELLED", 0],
  [S, -33, 14, "Birthday celebration", 115, "15:00", 6, "COMPLETED", 1], [A, -26, 15, "Church or religious programme", 480, "09:00", 6, "COMPLETED", 1],
  [P, -19, 16, "Corporate gathering", 420, "09:00", 8, "COMPLETED", 1], [J, -12, 17, "Wedding reception", 390, "13:00", 8, "COMPLETED", 0.8],
  [P, -23, 10, "Conference", 430, "08:00", 9, "COMPLETED", 1], [A, -21, 1, "Wedding reception", 360, "12:00", 8, "COMPLETED", 1], [J, -20, 6, "Church or religious programme", 410, "09:00", 6, "COMPLETED", 1],
  [D, -17, 11, "Private celebration", 120, "14:00", 6, "COMPLETED", 1], [S, -16, 12, "Engagement", 140, "10:00", 6, "COMPLETED", 1], [A, -14, 13, "Birthday celebration", 310, "15:00", 6, "COMPLETED", 1],
  [P, -9, 8, "Church or religious programme", 490, "09:00", 8, "COMPLETED", 1], [D, -8, 3, "Engagement", 135, "10:00", 6, "COMPLETED", 1], [A, -4, 9, "Corporate gathering", 330, "09:00", 8, "COMPLETED", 1],
  [D, -5, 0, "Birthday celebration", 105, "15:00", 6, "COMPLETED", 1], [S, -3, 5, "Corporate gathering", 125, "09:00", 6, "COMPLETED", 1],
  [J, 0, 2, "Church or religious programme", 440, "09:00", 8, "CONFIRMED", 1], [S, 0, 9, "Private celebration", 130, "16:00", 6, "CONFIRMED", 1],
  [A, 2, 3, "Wedding", 430, "10:00", 9, "CONFIRMED", 0.5, [["Flower decoration", 1500], ["Professional DJ", 700]]], [P, 6, 4, "Church or religious programme", 500, "20:00", 7, "CONFIRMED", 1],
  [D, 8, 6, "Engagement", 120, "10:00", 6, "CONFIRMED", 0.5], [J, 9, 7, "Wedding reception", 360, "13:00", 8, "AWAITING_PAYMENT", 0],
  [S, 13, 8, "Birthday celebration", 110, "15:00", 6, "PENDING", 0], [A, 15, 10, "Conference", 340, "08:00", 8, "CONFIRMED", 0.6],
  [P, 16, 11, "Wedding", 470, "10:00", 10, "AWAITING_PAYMENT", 0.3], [D, 20, 12, "Corporate gathering", 100, "09:00", 6, "PENDING", 0],
  [J, 23, 13, "Private celebration", 380, "11:00", 8, "CONFIRMED", 0.5], [P, 29, 14, "Conference", 450, "08:00", 9, "PENDING", 0],
  [A, 30, 15, "Wedding reception", 400, "13:00", 8, "CONFIRMED", 0.5], [S, 37, 16, "Engagement", 135, "10:00", 6, "CANCELLED", 0],
  [J, 44, 17, "Wedding", 420, "10:00", 9, "PENDING", 0], [P, 51, 1, "Corporate gathering", 410, "09:00", 8, "CONFIRMED", 0.5],
];

export async function seed() {
  await db.settings.create({
    data: {
      id: 1, businessName: "The Word Events Centre", tagline: "Make Memories Last a Lifetime.", phone: "+233249323268", whatsapp: "+233249323268",
      address: "Doblo-Gonno Road, Achiaman, Amasaman, Greater Accra, Ghana", plusCode: "MMX2+7X Achiaman", directionsUrl: "https://maps.app.goo.gl/zBC53q46NHRieMiz6",
      openingInfo: "Open 24/7, including public holidays",
      paymentInstructions: "Call reception on 024 932 3268 to arrange your deposit. This is a demonstration, so no payment details are shown and no money is collected.",
    },
  });
  for (const [sortOrder, { photos, ...hall }] of HALLS.entries()) {
    await db.hall.create({ data: { ...hall, sortOrder, photos: { create: photos.map(([file, alt], i) => ({ url: `${IMG}/${file}`, alt: alt!, sortOrder: i })) } } });
  }
  await db.service.createMany({ data: SERVICES.map(([name, description], sortOrder) => ({ name, description, sortOrder })) });
  await db.galleryImage.createMany({ data: GALLERY.map(([file, caption, category], sortOrder) => ({ url: `${IMG}/${file}`, caption, category, sortOrder })) });

  const password = process.env.DEMO_PASSWORD ?? "WordDemo-2026";
  const passwordHash = await bcrypt.hash(password, 12);
  const [admin, manager, reception] = await Promise.all([
    db.user.create({ data: { name: "Demo Owner", email: "owner@wordevents.demo", role: "SUPER_ADMIN", passwordHash, isDemo: true } }),
    db.user.create({ data: { name: "Demo Manager", email: "manager@wordevents.demo", role: "MANAGER", passwordHash, isDemo: true } }),
    db.user.create({ data: { name: "Demo Receptionist", email: "reception@wordevents.demo", role: "RECEPTIONIST", passwordHash, isDemo: true } }),
  ]);

  const customers = [];
  for (const [i, fullName] of PEOPLE.entries()) {
    const email = `${fullName.toLowerCase().replace(/[^a-z]+/g, ".")}@example.com`;
    customers.push(await db.customer.create({ data: { fullName, email, phone: `+2332000000${String(i + 1).padStart(2, "0")}`, isDemo: true } }));
  }

  const halls = new Map((await db.hall.findMany()).map((h) => [h.slug, h]));
  const services = new Map((await db.service.findMany()).map((s) => [s.name, s.id]));
  const now = new Date();
  const recent = (d: Date) => (d > now ? new Date(now.getTime() - 3 * 3_600_000) : d);
  const methods: PaymentMethod[] = ["MOBILE_MONEY", "CASH", "BANK_TRANSFER"];

  for (const [i, [slug, offset, person, eventType, guestCount, start, hours, status, paidShare, extras = []]] of PLAN.entries()) {
    const hall = halls.get(slug)!;
    const customer = customers[person]!;
    const startsAt = at(toDay(addDays(today(), offset)), start);
    const price = priceBooking(hall.venuePrice, hall.cleaningFee, extras.map(([, p]) => ({ price: ghs(p) })));
    const createdAt = offset > 0 ? new Date(now.getTime() - (2 + ((i * 7) % 11)) * 86_400_000 - i * 540_000) : addDays(startsAt, -32);
    const paid = Math.round((price.total * paidShare) / 10000) * 10000;
    const deposit = paidShare === 1 ? Math.round(price.total / 2 / 10000) * 10000 : paid;
    const payments = paid
      ? [
          { amount: deposit, receivedAt: recent(offset > 0 ? addDays(createdAt, 1) : addDays(startsAt, -24)), note: "Demo deposit" },
          ...(paidShare === 1 ? [{ amount: price.total - deposit, receivedAt: recent(addDays(startsAt, -2)), note: "Demo balance" }] : []),
        ].map((p, k) => ({ ...p, method: methods[(i + k) % 3]!, isDemo: true, recordedById: manager.id }))
      : [];
    await db.booking.create({
      data: {
        reference: newReference(), accessToken: newToken(), hallId: hall.id, customerId: customer.id, contactName: customer.fullName, contactPhone: customer.phone, contactEmail: customer.email,
        eventType, guestCount, startsAt, endsAt: addHours(startsAt, hours), status, source: i % 3 === 0 ? "STAFF" : "WEBSITE", isDemo: true, createdAt, ...price,
        cancelReason: status === "CANCELLED" ? "Demo: customer changed plans" : null,
        services: { create: extras.map(([name, p]) => ({ name, price: ghs(p), serviceId: services.get(name) })) },
        payments: { create: payments },
        activities: {
          create: [
            { message: i % 3 === 0 ? "Booking created by staff" : "Booking request sent from the website", createdAt, userId: i % 3 === 0 ? reception.id : null },
            ...(status === "PENDING" ? [] : [{ message: { AWAITING_PAYMENT: "Marked awaiting payment", CONFIRMED: "Marked confirmed", COMPLETED: "Marked confirmed", CANCELLED: "Marked cancelled" }[status], createdAt: recent(addDays(createdAt, 1)), userId: manager.id }]),
          ],
        },
        ...(i % 6 === 2 ? { notes: { create: { body: "Demo note: asked for the hall to be open two hours early for decoration.", authorId: reception.id } } } : {}),
      },
    });
  }

  const expenses: [number, number, ExpenseCategory, string, number][] = [];
  for (let m = -5; m <= 0; m++) {
    expenses.push([m, 4, "CLEANING", "Cleaning crew and supplies", 1250 + ((m + 5) * 130) % 420], [m, 11, "UTILITIES", "Generator fuel", 1900 + ((m + 5) * 310) % 700]);
    if (m % 2 === 0) expenses.push([m, 17, "MAINTENANCE", "Fan and lighting repairs", 860 - m * 40]);
    if (m % 3 === 0) expenses.push([m, 21, "OTHER", "Garden upkeep", 540]);
  }
  await db.expense.createMany({
    data: expenses
      .map(([m, d, category, description, amount]) => ({ category, description: `${description} (demo)`, amount: ghs(amount), spentOn: addDays(monthStart(today(), m), d - 1), isDemo: true, recordedById: admin.id }))
      .filter((e) => e.spentOn <= today()),
  });
  const block = addDays(today(), 26);
  await db.hallBlock.create({ data: { hallId: halls.get(A)!.id, startDate: block, endDate: addDays(block, 1), reason: "Repainting (demo)", isDemo: true } });
  await db.enquiry.createMany({
    data: [
      { name: "Josephine Addo", phone: "+233200000041", email: "josephine.addo@example.com", message: "Good afternoon. Can we see Abraham Arena this weekend before we decide on a date?", isDemo: true, createdAt: new Date(now.getTime() - 5 * 3_600_000) },
      { name: "Michael Osei", phone: "+233200000042", message: "Do you allow outside caterers for a wedding of about 350 people?", isDemo: true, createdAt: new Date(now.getTime() - 28 * 3_600_000) },
      { name: "Grace Kumi", phone: "+233200000043", email: "grace.kumi@example.com", message: "Please send me the cost of the air-conditioned hall for a two-day conference.", isDemo: true, status: "REPLIED", createdAt: new Date(now.getTime() - 76 * 3_600_000) },
    ],
  });

}
