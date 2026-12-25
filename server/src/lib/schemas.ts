import { z } from "zod";
import { isDay } from "./dates.js";

export const EVENT_TYPES = [
  "Wedding",
  "Wedding reception",
  "Engagement",
  "Birthday celebration",
  "Conference",
  "Corporate gathering",
  "Church or religious programme",
  "Private celebration",
] as const;

/** Accepts 024 932 3268, 0249323268, +233249323268 or 233249323268. Stores +233249323268. */
export const phone = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const digits = v.replace(/[^\d+]/g, "");
    const local = digits.match(/^(?:\+?233|0)(\d{9})$/);
    if (local) return `+233${local[1]}`;
    if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
    ctx.addIssue({ code: "custom", message: "Enter a valid phone number, for example 024 932 3268." });
    return z.NEVER;
  });

export const optionalEmail = z
  .union([z.literal(""), z.null(), z.email("Enter a valid email address.")])
  .optional()
  .transform((v) => (v ? v.toLowerCase() : null));

export const day = z.string().refine(isDay, "Choose a valid date.");
export const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a valid time.");
export const pesewas = z.number("Enter an amount.").int().min(0, "Amount cannot be negative.").max(1_000_000_000);
export const id = z.coerce.number().int().positive();
export const text = (label: string, max: number, min = 1) =>
  z.string(`${label} is required.`).trim().min(min, min > 1 ? `${label} is too short.` : `${label} is required.`).max(max, `${label} must be ${max} characters or fewer.`);
export const optionalText = (max: number) =>
  z.string().trim().max(max, `Keep this under ${max} characters.`).nullish().transform((v) => v || null);

const bookingCore = {
  hallId: id,
  eventType: z.enum(EVENT_TYPES, "Choose an event type."),
  eventDate: day,
  startTime: time,
  durationHours: z.number().int().min(1).max(24),
  guestCount: z.number("Enter the number of guests.").int("Enter a whole number.").min(1, "Enter at least 1 guest.").max(100_000),
  fullName: text("Full name", 100, 2),
  phone,
  specialRequests: optionalText(1500),
};

export const publicBooking = z.object({
  ...bookingCore,
  email: z.email("Enter a valid email address.").transform((v) => v.toLowerCase()),
  serviceIds: z.array(id).max(30).default([]),
});

export const staffBooking = z.object({
  ...bookingCore,
  email: optionalEmail,
  hallPrice: pesewas.optional(),
  cleaningFee: pesewas.optional(),
  services: z
    .array(z.object({ serviceId: id.nullable().default(null), name: text("Service name", 80), price: pesewas.nullable() }))
    .max(30)
    .default([]),
});
