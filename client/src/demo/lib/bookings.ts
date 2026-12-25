import type { BookingStatus, Hall, HallBlock, Settings } from "./models";
import { addDays, addHours, dayStart, toDay } from "./dates";
import { db, type Tx } from "./store";
import { HttpError } from "./errors";

export const settings = async (tx: Tx | typeof db = db): Promise<Settings> => tx.settings.findUniqueOrThrow({ where: { id: 1 } });

const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
export const newReference = () => `TWE-${Array.from({ length: 6 }, () => ALPHABET[crypto.getRandomValues(new Uint32Array(1))[0]! % ALPHABET.length]).join("")}`;
export const newToken = () => [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");

export function priceBooking(hallPrice: number, cleaningFee: number, services: { price: number | null }[]) {
  const servicesTotal = services.reduce((sum, s) => sum + (s.price ?? 0), 0);
  return { hallPrice, cleaningFee, servicesTotal, total: hallPrice + cleaningFee + servicesTotal };
}

type Busy = { startsAt: Date; endsAt: Date };
export type Diary = { bookings: Busy[]; blocks: Pick<HallBlock, "startDate" | "endDate">[]; rules: Settings };

/** Everything that can occupy a hall between two moments. Cancelled bookings free their slot. */
export async function loadDiary(tx: Tx | typeof db, hallId: number, from: Date, to: Date, rules: Settings, excludeId?: number): Promise<Diary> {
  const [bookings, blocks] = await Promise.all([
    tx.booking.findMany({
      where: { hallId, status: { not: "CANCELLED" }, startsAt: { lt: addDays(to, 2) }, endsAt: { gt: addDays(from, -2) }, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { startsAt: true, endsAt: true },
    }),
    tx.hallBlock.findMany({ where: { OR: [{ hallId }, { hallId: null }], startDate: { lte: to }, endDate: { gte: dayStart(toDay(from)) } } }),
  ]);
  return { bookings, blocks, rules };
}

export type Clash = "blocked" | "booked" | null;
export function findClash(diary: Diary, startsAt: Date, endsAt: Date, opts: { publicRules: boolean }): Clash {
  const first = dayStart(toDay(startsAt)).getTime();
  const last = dayStart(toDay(new Date(endsAt.getTime() - 1))).getTime();
  if (diary.blocks.some((b) => b.startDate.getTime() <= last && b.endDate.getTime() >= first)) return "blocked";
  const gap = diary.rules.turnaroundHours;
  for (const b of diary.bookings) {
    if (opts.publicRules && diary.rules.oneEventPerDay && toDay(b.startsAt) === toDay(startsAt)) return "booked";
    if (b.startsAt < addHours(endsAt, gap) && addHours(b.endsAt, gap) > startsAt) return "booked";
  }
  return null;
}

export async function assertFree(tx: Tx, hall: Pick<Hall, "id" | "name">, startsAt: Date, endsAt: Date, rules: Settings, opts: { publicRules: boolean; excludeId?: number }) {
  const clash = findClash(await loadDiary(tx, hall.id, startsAt, endsAt, rules, opts.excludeId), startsAt, endsAt, opts);
  if (clash === "blocked") throw new HttpError(409, `${hall.name} is closed on that date. Choose another date.`, { eventDate: "Closed on this date." });
  if (clash === "booked") throw new HttpError(409, `${hall.name} is already booked then. Choose another date or time.`, { eventDate: "Already booked." });
}

const NEXT: Record<BookingStatus, BookingStatus[]> = {
  PENDING: ["AWAITING_PAYMENT", "CONFIRMED", "CANCELLED"],
  AWAITING_PAYMENT: ["CONFIRMED", "PENDING", "CANCELLED"],
  CONFIRMED: ["COMPLETED", "AWAITING_PAYMENT", "CANCELLED"],
  COMPLETED: ["CONFIRMED"],
  CANCELLED: ["PENDING"],
};
export const nextStatuses = (s: BookingStatus) => NEXT[s];
export const STATUS_LABEL: Record<BookingStatus, string> = {
  PENDING: "Pending", AWAITING_PAYMENT: "Awaiting payment", CONFIRMED: "Confirmed", CANCELLED: "Cancelled", COMPLETED: "Completed",
};

export const paidOf = (payments: { amount: number; voidedAt: Date | null }[]) => payments.reduce((s, p) => (p.voidedAt ? s : s + p.amount), 0);
/** Only bookings the centre has accepted can owe money. */
export const OWING: BookingStatus[] = ["AWAITING_PAYMENT", "CONFIRMED", "COMPLETED"];
export const balanceOf = (b: { total: number; status: BookingStatus; payments: { amount: number; voidedAt: Date | null }[] }) =>
  OWING.includes(b.status) ? Math.max(0, b.total - paidOf(b.payments)) : 0;

/** One customer per phone number. A public form never edits a record that already exists. */
export async function customerFor(tx: Tx, c: { fullName: string; phone: string; email: string | null }) {
  return (
    (await tx.customer.findUnique({ where: { phone: c.phone } })) ??
    tx.customer.create({ data: { fullName: c.fullName, phone: c.phone, email: c.email } })
  );
}
