// The demo's "backend". api() in src/lib/api.ts sends every request here instead of to a server.
import { ZodError } from "zod";
import { dispatch, newRes, type Req } from "./http";
import { HttpError } from "./lib/errors";
import { seed } from "./lib/seed";
import { currentUser } from "./lib/session";
import { openStore, resetStore, save, undo } from "./lib/store";
import { authRoutes } from "./routes/auth";
import { bookingRoutes } from "./routes/admin-bookings";
import { insightRoutes } from "./routes/admin-insights";
import { manageRoutes } from "./routes/admin-manage";
import { publicRoutes } from "./routes/public";

/** One request at a time, across every open tab, so two tabs can never book the same slot. */
const inTurn = <T>(work: () => Promise<T>): Promise<T> =>
  typeof navigator !== "undefined" && navigator.locks ? (navigator.locks.request("twec-demo", work) as Promise<T>) : (queue = queue.then(work, work));
let queue: Promise<any> = Promise.resolve();

export const handle = (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) =>
  inTurn(async (): Promise<{ status: number; data: any }> => {
    const res = newRes();
    try {
      await openStore(seed);
      const [path = "", search = ""] = url.split("?");
      const req: Req = { method, params: {}, query: Object.fromEntries(new URLSearchParams(search)), body: {}, headers: Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) };
      if (body instanceof FormData) {
        req.files = body.getAll("photos").filter((f): f is File => f instanceof File);
        req.body = Object.fromEntries([...body.entries()].filter(([, v]) => typeof v === "string"));
      } else if (body !== undefined) req.body = JSON.parse(JSON.stringify(body));

      let found = false;
      if (path.startsWith("/public/")) found = await dispatch(publicRoutes, path.slice(7), req, res);
      else if (path.startsWith("/auth/")) found = await dispatch(authRoutes, path.slice(5), req, res);
      else if (path === "/demo/reset" && method === "POST") { await resetStore(seed); res.json({ ok: true }); found = true; }
      else if (path.startsWith("/admin/")) {
        req.user = (await currentUser()) ?? undefined;
        if (!req.user) throw new HttpError(401, "Sign in to continue.");
        for (const r of [bookingRoutes, manageRoutes, insightRoutes]) if (!found) found = await dispatch(r, path.slice(6), req, res);
      }
      if (!found) throw new HttpError(404, "That address does not exist.");
      if (!save()) {
        undo();
        throw new HttpError(507, "This browser's storage is full. Remove some uploaded photos, or reset the demo.");
      }
      return { status: res.code, data: typeof res.data === "string" ? res.data : JSON.parse(JSON.stringify(res.data ?? null)) };
    } catch (err: any) {
      if (err instanceof ZodError) {
        const fields: Record<string, string> = {};
        for (const i of err.issues) fields[i.path.join(".") || "form"] ??= i.message;
        return { status: 422, data: { error: "Check the highlighted fields.", fields } };
      }
      if (err instanceof HttpError) return { status: err.status, data: { error: err.message, fields: err.fields } };
      if (err?.code === "P2025") return { status: 404, data: { error: "That record was not found." } };
      if (err?.code === "P2002") return { status: 409, data: { error: "A record with those details already exists." } };
      if (err?.code === "P2003") return { status: 409, data: { error: "Other records still depend on this one." } };
      console.error(err);
      return { status: 500, data: { error: "Something went wrong. Refresh the page and try again." } };
    }
  });
