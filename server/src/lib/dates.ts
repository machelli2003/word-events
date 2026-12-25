// Ghana is on GMT all year, so the wall clock in Accra and UTC are the same.
export const DAY = 86_400_000;
export const HOUR = 3_600_000;

export const toDay = (d: Date) => d.toISOString().slice(0, 10);
export const dayStart = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
export const at = (day: string, time: string) => new Date(`${day}T${time}:00.000Z`);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export const addHours = (d: Date, n: number) => new Date(d.getTime() + n * HOUR);
export const today = () => dayStart(toDay(new Date()));
export const addMonths = (d: Date, n: number) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, d.getUTCDate()));
export const monthStart = (d: Date, offset = 0) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + offset, 1));
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && toDay(dayStart(s)) === s;
