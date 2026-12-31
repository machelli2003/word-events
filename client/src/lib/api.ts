import { QueryClient, useQuery } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields: Record<string, string> = {}) { super(message); }
}
type Options = { method?: string; body?: unknown; headers?: Record<string, string> };
export type Role = "SUPER_ADMIN" | "MANAGER" | "RECEPTIONIST" | "ACCOUNTANT" | "STAFF";
export type Me = { id: number; name: string; email: string; role: Role; permissions: string[] };

// The access token lives only in memory. The refresh token is in a cookie that scripts cannot read.
let access: string | null = null;
let restoring: Promise<Me | null> | null = null;
const keep = (s: { token: string; user: Me } | null) => { access = s?.token ?? null; return s?.user ?? null; };

async function send(path: string, { method = "GET", body, headers }: Options = {}) {
  const form = body instanceof FormData;
  const r = await fetch(`/api${path}`, {
    method, body: form ? body : body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(body !== undefined && !form ? { "Content-Type": "application/json" } : {}), ...(access ? { Authorization: `Bearer ${access}` } : {}), ...headers },
  }).catch(() => { throw new ApiError(0, "We could not reach the server. Check your connection and try again."); });
  if (r.ok) return r;
  const e = await r.json().catch(() => null);
  throw new ApiError(r.status, e?.error ?? "The server is not answering. Try again in a minute.", e?.fields);
}

/** Picks up an earlier sign-in. Several callers at once share one request. */
export const restore = () => (restoring ??= send("/auth/refresh", { method: "POST" }).then((r) => r.json()).then(keep).finally(() => { restoring = null; }));
export const signIn = async (form: { email: string; password: string }) => keep(await (await send("/auth/login", { method: "POST", body: form })).json());
export const signOut = async () => { await send("/auth/logout", { method: "POST" }).catch(() => {}); access = null; };
export const changePassword = async (form: { current: string; next: string }) => keep(await (await request("/auth/password", { method: "POST", body: form })).json());

async function request(path: string, opts?: Options) {
  try { return await send(path, opts); }
  catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || path.startsWith("/public")) throw e;
    if (await restore()) return send(path, opts);
    queryClient.setQueryData(["me"], null);
    throw e;
  }
}
export const api = async <T = any>(path: string, opts?: Options): Promise<T> => (await request(path, opts)).json();

/** Saves a report or receipt to the visitor's device. */
export async function download(path: string, name: string, headers?: Record<string, string>) {
  const url = URL.createObjectURL(await (await request(path, { headers })).blob());
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 20_000, refetchOnWindowFocus: false, retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2 } },
});

export type Photo = { id: number; url: string; alt: string };
export type Hall = { id: number; slug: string; name: string; summary: string; description: string; capacityMin: number; capacityMax: number; venuePrice: number; cleaningFee: number; facilities: string[]; active: boolean; sortOrder: number; photos: Photo[] };
export type Service = { id: number; name: string; description: string; price: number | null; isPackage: boolean; includes: string[]; active: boolean; sortOrder: number };
export type GalleryImage = { id: number; url: string; caption: string; category: keyof typeof CATEGORY; published: boolean };
export type Testimonial = { id: number; name: string; event: string; quote: string; published: boolean };
export type Business = {
  businessName: string; phone: string; whatsapp: string; email: string | null; address: string; plusCode: string; directionsUrl: string; openingInfo: string; instagram: string | null; facebook: string | null; tiktok: string | null;
  tagline: string; heroText: string; heroImage: { url: string }; aboutTitle: string; aboutText: string; seoTitle: string; seoDescription: string; privacyText: string; termsText: string;
  requireApproval: boolean; defaultDurationHrs: number; minNoticeDays: number; maxAdvanceMonths: number; oneEventPerDay: boolean; onlinePayment: boolean;
};
export type Site = { business: Business; halls: Hall[]; services: Service[]; gallery: GalleryImage[]; testimonials: Testimonial[] };
export type Status = "PENDING" | "AWAITING_PAYMENT" | "CONFIRMED" | "CANCELLED" | "COMPLETED";

export const useSite = () => useQuery({ queryKey: ["site"], queryFn: () => api<Site>("/public/site"), staleTime: 60_000 });

export const CATEGORY = { EVENT_HALLS: "Event halls", WEDDINGS: "Weddings", CELEBRATIONS: "Celebrations", CONFERENCES: "Conferences", FACILITIES: "Facilities", PREMISES: "Premises" } as const;
export const STATUS: Record<Status, string> = { PENDING: "Pending", AWAITING_PAYMENT: "Awaiting payment", CONFIRMED: "Confirmed", CANCELLED: "Cancelled", COMPLETED: "Completed" };
export const METHODS = { CASH: "Cash", MOBILE_MONEY: "Mobile money", BANK_TRANSFER: "Bank transfer", CARD: "Card" } as const;
export const METHOD: Record<string, string> = { ...METHODS, PAYSTACK: "Paystack" };
export const EVENT_TYPES = ["Wedding", "Engagement", "Funeral", "Birthday", "Graduation", "Conference", "Church programme", "Corporate event", "Other"];
