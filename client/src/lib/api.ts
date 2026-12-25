import { QueryClient, useQuery } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) { super(message); }
}

/** Every request is answered inside the browser by src/demo. To add a real backend later, swap this for fetch(). */
export async function api<T = any>(path: string, opts: { method?: string; body?: unknown; headers?: Record<string, string> } = {}): Promise<T> {
  const { handle } = await import("@/demo");
  const { status, data } = await handle(opts.method ?? "GET", path, opts.body, opts.headers);
  if (status >= 400) {
    if (status === 401 && path.startsWith("/admin")) queryClient.setQueryData(["me"], null);
    throw new ApiError(status, data?.error ?? "Something went wrong. Try again.", data?.fields);
  }
  return data;
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, refetchOnWindowFocus: false, retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2 } },
});

// A booking made in one tab shows up in the others straight away.
addEventListener("storage", (e) => { if (e.key?.startsWith("twec-demo")) void queryClient.invalidateQueries(); });

export type Photo = { id: number; url: string; alt: string };
export type Hall = { id: number; slug: string; name: string; summary: string; description: string; capacityMin: number; capacityMax: number; venuePrice: number; cleaningFee: number; facilities: string[]; active: boolean; sortOrder: number; photos: Photo[] };
export type Service = { id: number; name: string; description: string; price: number | null; active: boolean; sortOrder: number };
export type GalleryImage = { id: number; url: string; caption: string; category: keyof typeof CATEGORY; published: boolean };
export type Business = { businessName: string; tagline: string; phone: string; whatsapp: string; email: string | null; address: string; plusCode: string; directionsUrl: string; openingInfo: string; defaultDurationHrs: number; minNoticeDays: number; maxAdvanceMonths: number; oneEventPerDay: boolean };
export type Site = { business: Business; halls: Hall[]; services: Service[]; gallery: GalleryImage[] };
export type Status = "PENDING" | "AWAITING_PAYMENT" | "CONFIRMED" | "CANCELLED" | "COMPLETED";

export const useSite = () => useQuery({ queryKey: ["site"], queryFn: () => api<Site>("/public/site"), staleTime: 60_000 });

export const CATEGORY = { EVENT_HALLS: "Event halls", WEDDINGS: "Weddings", CELEBRATIONS: "Celebrations", CONFERENCES: "Conferences", FACILITIES: "Facilities", PREMISES: "Premises" } as const;
export const STATUS: Record<Status, string> = { PENDING: "Pending", AWAITING_PAYMENT: "Awaiting payment", CONFIRMED: "Confirmed", CANCELLED: "Cancelled", COMPLETED: "Completed" };
export const EVENT_TYPES = ["Wedding", "Wedding reception", "Engagement", "Birthday celebration", "Conference", "Corporate gathering", "Church or religious programme", "Private celebration"];
