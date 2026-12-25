// A very small stand-in for a web server. Requests are answered inside the browser, so the demo needs no backend.
import type { User } from "./lib/models";

export type Req = { method: string; params: Record<string, string>; query: Record<string, string>; body: any; headers: Record<string, string>; user?: User; files?: File[] };
export type Res = { code: number; data: unknown; sent: boolean; status(code: number): Res; json(data: unknown): void; send(data: unknown): void };
export type Handler = (req: Req, res: Res, next: () => void) => unknown;
type Route = { method: string; pattern: RegExp; keys: string[]; handlers: Handler[] };

export function Router() {
  const routes: Route[] = [];
  const add = (method: string) => (path: string, ...handlers: Handler[]) => {
    const keys: string[] = [];
    const pattern = new RegExp(`^${path.replace(/:(\w+)/g, (_m, k) => { keys.push(k); return "([^/]+)"; })}$`);
    routes.push({ method, pattern, keys, handlers });
  };
  return { routes, get: add("GET"), post: add("POST"), put: add("PUT"), patch: add("PATCH"), delete: add("DELETE") };
}
export type RouterT = ReturnType<typeof Router>;

export function newRes(): Res {
  return {
    code: 200, data: null, sent: false,
    status(code) { this.code = code; return this; },
    json(data) { this.data = data; this.sent = true; },
    send(data) { this.data = data; this.sent = true; },
  };
}
/** Runs the matching route. Returns false when nothing matches. */
export async function dispatch(router: RouterT, path: string, req: Req, res: Res): Promise<boolean> {
  for (const r of router.routes) {
    const m = r.method === req.method && path.match(r.pattern);
    if (!m) continue;
    req.params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1]!)]));
    for (const h of r.handlers) {
      await h(req, res, () => {});
      if (res.sent) break;
    }
    return true;
  }
  return false;
}
