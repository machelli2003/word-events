import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

/** Pesewas to cedis. Whole amounts drop the decimals. */
export const ghs = (pesewas: number) =>
  `${pesewas < 0 ? "-" : ""}GH₵${(Math.abs(pesewas) / 100).toLocaleString("en-GB", { minimumFractionDigits: pesewas % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const toPesewas = (cedis: string | number) => {
  const n = typeof cedis === "number" ? cedis : Number(String(cedis).replace(/,/g, "").trim() || NaN);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};

// Ghana keeps GMT all year, so every date is shown in UTC wherever the visitor is.
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", ...o });
const LONG = fmt({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
const SHORT = fmt({ day: "2-digit", month: "2-digit", year: "numeric" });
const STAMP = fmt({ day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const CLOCK = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "numeric", minute: "2-digit", hour12: true });
const MONTH = fmt({ month: "long", year: "numeric" });
export const longDate = (d: string | Date) => LONG.format(new Date(d));
export const shortDate = (d: string | Date) => SHORT.format(new Date(d));
export const stamp = (d: string | Date) => STAMP.format(new Date(d));
export const clock = (d: string | Date) => CLOCK.format(new Date(d)).replace(":00", "");
export const clockOf = (hhmm: string) => clock(`2000-01-01T${hhmm}:00Z`);
export const monthName = (ym: string) => MONTH.format(new Date(`${ym}-01T00:00:00Z`));
export const isoDay = (d: Date | string = new Date()) => new Date(d).toISOString().slice(0, 10);
export const addDays = (day: string, n: number) => isoDay(new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000));
export const shiftMonth = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y!, m! - 1 + n, 1)).toISOString().slice(0, 7);
};
/** Monday-first cells for a month, with blanks before the 1st. */
export const monthCells = (ym: string): (string | null)[] => {
  const first = new Date(`${ym}-01T00:00:00Z`);
  const count = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return [...Array((first.getUTCDay() + 6) % 7).fill(null), ...Array.from({ length: count }, (_, i) => `${ym}-${String(i + 1).padStart(2, "0")}`)];
};

/** Cloudinary makes the smallest file that still looks right at this width. Other photos pass through. */
export const sized = (url: string, width = 1600) => url.replace("/image/upload/", `/image/upload/f_auto,q_auto,c_limit,w_${width}/`);

/** +233249323268 becomes 024 932 3268. */
export const localPhone = (p: string) => p.replace(/^\+233(\d{2})(\d{3})(\d{4})$/, "0$1 $2 $3");
export const waLink = (p: string, text?: string) => `https://wa.me/${p.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
