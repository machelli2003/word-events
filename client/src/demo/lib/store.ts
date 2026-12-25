// Holds all demo data in this browser. There is no server and no database.
// It offers just the query options this project uses.
import type * as M from "./models";

type Row = Record<string, any>;
type Args = { where?: any; include?: any; select?: any; orderBy?: any; skip?: number; take?: number };
type Relation = { model: string; key: string; many: boolean };

const one = (model: string, key: string): Relation => ({ model, key, many: false });
const many = (model: string, key: string): Relation => ({ model, key, many: true });
const RELATIONS: Record<string, Record<string, Relation>> = {
  hall: { photos: many("hallPhoto", "hallId"), bookings: many("booking", "hallId"), blocks: many("hallBlock", "hallId") },
  hallBlock: { hall: one("hall", "hallId") },
  customer: { bookings: many("booking", "customerId") },
  booking: { hall: one("hall", "hallId"), customer: one("customer", "customerId"), services: many("bookingService", "bookingId"), payments: many("payment", "bookingId"), notes: many("bookingNote", "bookingId"), activities: many("bookingActivity", "bookingId") },
  payment: { booking: one("booking", "bookingId"), recordedBy: one("user", "recordedById") },
  bookingNote: { booking: one("booking", "bookingId"), author: one("user", "authorId") },
  bookingActivity: { booking: one("booking", "bookingId"), user: one("user", "userId") },
  expense: { recordedBy: one("user", "recordedById") },
};
const DEFAULTS: Record<string, () => Row> = {
  user: () => ({ phone: null, active: true, tokenVersion: 0, lastLoginAt: null, isDemo: false, createdAt: new Date() }),
  hall: () => ({ facilities: [], active: true, sortOrder: 0, createdAt: new Date(), updatedAt: new Date() }),
  hallPhoto: () => ({ sortOrder: 0 }),
  hallBlock: () => ({ hallId: null, isDemo: false, createdAt: new Date() }),
  customer: () => ({ email: null, notes: null, isDemo: false, createdAt: new Date() }),
  service: () => ({ price: null, active: true, sortOrder: 0 }),
  booking: () => ({ contactEmail: null, specialRequests: null, servicesTotal: 0, status: "PENDING", source: "WEBSITE", cancelReason: null, isDemo: false, createdAt: new Date(), updatedAt: new Date() }),
  bookingService: () => ({ serviceId: null, price: null }),
  payment: () => ({ reference: null, note: null, receivedAt: new Date(), voidedAt: null, recordedById: null, isDemo: false }),
  bookingNote: () => ({ authorId: null, createdAt: new Date() }),
  bookingActivity: () => ({ userId: null, createdAt: new Date() }),
  expense: () => ({ recordedById: null, isDemo: false, createdAt: new Date() }),
  galleryImage: () => ({ sortOrder: 0, published: true, createdAt: new Date() }),
  enquiry: () => ({ email: null, status: "NEW", isDemo: false, createdAt: new Date() }),
  settings: () => ({ email: null, oneEventPerDay: true, defaultDurationHrs: 6, turnaroundHours: 2, minNoticeDays: 1, maxAdvanceMonths: 12, depositPercent: 50, simulatedPayments: true }),
};
const UNIQUE: Record<string, string[]> = { user: ["email"], hall: ["slug"], customer: ["phone"], service: ["name"], booking: ["reference", "accessToken"] };
/** What happens to linked records when their parent is deleted. */
const ON_DELETE: Record<string, [string, string, "remove" | "clear"][]> = {
  hall: [["hallPhoto", "hallId", "remove"], ["hallBlock", "hallId", "remove"]],
  service: [["bookingService", "serviceId", "clear"]],
  user: [["payment", "recordedById", "clear"], ["expense", "recordedById", "clear"], ["bookingNote", "authorId", "clear"], ["bookingActivity", "userId", "clear"]],
  booking: [["bookingService", "bookingId", "remove"], ["payment", "bookingId", "remove"], ["bookingNote", "bookingId", "remove"], ["bookingActivity", "bookingId", "remove"]],
};
const DATE_FIELDS = new Set(["createdAt", "updatedAt", "lastLoginAt", "startsAt", "endsAt", "startDate", "endDate", "receivedAt", "voidedAt", "spentOn"]);

let tables: Record<string, Row[]> = {};
let nextIds: Record<string, number> = {};
const empty = () => {
  tables = Object.fromEntries(Object.keys(DEFAULTS).map((m) => [m, []]));
  nextIds = {};
};
empty();

const fail = (code: string, message: string) => Object.assign(new Error(message), { code });
const val = (v: any) => (v instanceof Date ? v.getTime() : v);
const isPlain = (v: any) => v !== null && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v);

function matches(row: Row, where: any): boolean {
  return Object.entries(where ?? {}).every(([key, want]: [string, any]) => {
    if (want === undefined) return true;
    if (key === "OR") return want.some((w: any) => matches(row, w));
    const have = val(row[key]);
    if (!isPlain(want)) return have === val(want);
    return Object.entries(want).every(([op, raw]: [string, any]) => {
      if (raw === undefined || op === "mode") return true;
      const x = val(raw);
      switch (op) {
        case "not": return have !== x;
        case "in": return raw.includes(have);
        case "lt": return have !== null && have < x;
        case "lte": return have !== null && have <= x;
        case "gt": return have !== null && have > x;
        case "gte": return have !== null && have >= x;
        case "contains": return have !== null && (want.mode === "insensitive" ? String(have).toLowerCase().includes(String(x).toLowerCase()) : String(have).includes(String(x)));
        default: throw new Error(`The demo store does not support "${op}".`);
      }
    });
  });
}

function query(model: string, args: Args = {}): Row[] {
  let rows = tables[model]!.filter((r) => matches(r, args.where));
  const orders = [args.orderBy ?? []].flat().flatMap((o: Row) => Object.entries(o)) as [string, "asc" | "desc"][];
  if (orders.length) {
    rows = [...rows].sort((a, b) => {
      for (const [k, dir] of orders) {
        const x = val(a[k]), y = val(b[k]);
        if (x !== y) return (x < y ? -1 : 1) * (dir === "desc" ? -1 : 1);
      }
      return a.id - b.id;
    });
  }
  rows = rows.slice(args.skip ?? 0, args.take === undefined ? undefined : (args.skip ?? 0) + args.take);
  return rows.map((r) => shape(model, r, args));
}

/** Copies a record out of the store, adding the joins that were asked for. */
function shape(model: string, row: Row, args: Args): Row {
  const picked = args.select;
  const out: Row = {};
  for (const [k, v] of Object.entries(row)) if (!picked || picked[k]) out[k] = structuredClone(v);
  for (const [k, want] of Object.entries((picked ?? args.include ?? {}) as Row)) {
    if (!want) continue;
    if (k === "_count") {
      out._count = Object.fromEntries(Object.keys(want.select).map((c) => { const r = RELATIONS[model]![c]!; return [c, tables[r.model]!.filter((x) => x[r.key] === row.id).length]; }));
      continue;
    }
    const rel = RELATIONS[model]?.[k];
    if (!rel) continue;
    const sub: Args = want === true ? {} : want;
    if (rel.many) out[k] = query(rel.model, { ...sub, where: { ...sub.where, [rel.key]: row.id } });
    else {
      const target = tables[rel.model]!.find((x) => x.id === row[rel.key]);
      out[k] = target ? shape(rel.model, target, sub) : null;
    }
  }
  return out;
}

function checkUnique(model: string, data: Row, id?: number) {
  for (const f of UNIQUE[model] ?? []) if (data[f] !== undefined && tables[model]!.some((r) => r[f] === data[f] && r.id !== id)) throw fail("P2002", `${model}.${f} is already used`);
}
function split(model: string, data: Row) {
  const own: Row = {};
  const children: [Relation, Row[]][] = [];
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    const rel = RELATIONS[model]?.[k];
    if (rel?.many) children.push([rel, [v.create ?? []].flat()]);
    else own[k] = v;
  }
  return { own, children };
}
function insert(model: string, data: Row): Row {
  const { own, children } = split(model, data);
  checkUnique(model, own);
  for (const rel of Object.values(RELATIONS[model] ?? {})) {
    if (!rel.many && own[rel.key] != null && !tables[rel.model]!.some((x) => x.id === own[rel.key])) throw fail("P2003", `${rel.model} ${own[rel.key]} does not exist`);
  }
  const id = own.id ?? nextIds[model] ?? 1;
  nextIds[model] = Math.max(nextIds[model] ?? 1, id + 1);
  const row = structuredClone({ ...DEFAULTS[model]!(), ...own, id });
  tables[model]!.push(row);
  for (const [rel, rows] of children) for (const c of rows) insert(rel.model, { ...c, [rel.key]: id });
  return row;
}
function change(model: string, row: Row, data: Row) {
  const { own, children } = split(model, data);
  checkUnique(model, own, row.id);
  for (const [k, v] of Object.entries(own)) row[k] = isPlain(v) && "increment" in v ? row[k] + v.increment : structuredClone(v);
  if ("updatedAt" in row) row.updatedAt = new Date();
  for (const [rel, rows] of children) for (const c of rows) insert(rel.model, { ...c, [rel.key]: row.id });
}
function drop(model: string, row: Row) {
  for (const [child, key, action] of ON_DELETE[model] ?? []) {
    for (const c of tables[child]!.filter((x) => x[key] === row.id)) action === "remove" ? drop(child, c) : (c[key] = null);
  }
  tables[model] = tables[model]!.filter((r) => r !== row);
}
const find = (model: string, where: any) => {
  const row = tables[model]!.find((r) => matches(r, where));
  if (!row) throw fail("P2025", `${model} was not found`);
  return row;
};

// Changes run one at a time. A booking is checked and saved before the next one is looked at,
// which is what stops two people getting the same slot.
let queue: Promise<unknown> = Promise.resolve();
function inTurn<T>(work: () => T | Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => {});
  return run;
}

export interface Table<T> {
  findMany(args?: Args): Promise<T[]>;
  findFirst(args?: Args): Promise<T | null>;
  findUnique(args: Args): Promise<T | null>;
  findUniqueOrThrow(args: Args): Promise<T>;
  findFirstOrThrow(args: Args): Promise<T>;
  count(args?: Args): Promise<number>;
  sum(field: keyof T, args?: Args): Promise<number>;
  create(args: Args & { data: Row }): Promise<T>;
  createMany(args: { data: Row[] }): Promise<{ count: number }>;
  update(args: Args & { data: Row }): Promise<T>;
  updateMany(args: { where?: any; data: Row }): Promise<{ count: number }>;
  delete(args: Args): Promise<T>;
  deleteMany(args?: { where?: any }): Promise<{ count: number }>;
}
function table<T>(model: string, write: <R>(work: () => R) => Promise<R>): Table<T> {
  const first = (args: Args = {}) => (query(model, { ...args, take: 1 })[0] ?? null) as T | null;
  const must = (args: Args) => { const r = first(args); if (!r) throw fail("P2025", `${model} was not found`); return r; };
  return {
    findMany: async (a) => query(model, a) as T[],
    findFirst: async (a) => first(a),
    findUnique: async (a) => first(a),
    findUniqueOrThrow: async (a) => must(a),
    findFirstOrThrow: async (a) => must(a),
    count: async (a) => tables[model]!.filter((r) => matches(r, a?.where)).length,
    sum: async (f, a) => tables[model]!.filter((r) => matches(r, a?.where)).reduce((s, r) => s + r[f as string], 0),
    create: (a) => write(() => shape(model, insert(model, a.data), a) as T),
    createMany: (a) => write(() => ({ count: a.data.map((d) => insert(model, d)).length })),
    update: (a) => write(() => { const row = find(model, a.where); change(model, row, a.data); return shape(model, row, a) as T; }),
    updateMany: (a) => write(() => { const rows = tables[model]!.filter((r) => matches(r, a.where)); rows.forEach((r) => change(model, r, a.data)); return { count: rows.length }; }),
    delete: (a) => write(() => { const row = find(model, a.where); const copy = shape(model, row, a) as T; drop(model, row); return copy; }),
    deleteMany: (a) => write(() => { const rows = tables[model]!.filter((r) => matches(r, a?.where)); rows.forEach((r) => drop(model, r)); return { count: rows.length }; }),
  };
}
const build = (write: <R>(work: () => R) => Promise<R>) => ({
  user: table<M.User>("user", write), hall: table<M.HallRow>("hall", write), hallPhoto: table<M.HallPhoto>("hallPhoto", write), hallBlock: table<M.BlockRow>("hallBlock", write),
  customer: table<M.CustomerRow>("customer", write), service: table<M.Service>("service", write), booking: table<M.BookingRow>("booking", write), bookingService: table<M.BookingService>("bookingService", write),
  payment: table<M.PaymentRow>("payment", write), bookingNote: table<M.BookingNote>("bookingNote", write), bookingActivity: table<M.ActivityRow>("bookingActivity", write),
  expense: table<M.ExpenseRow>("expense", write), galleryImage: table<M.GalleryImage>("galleryImage", write), enquiry: table<M.Enquiry>("enquiry", write), settings: table<M.Settings>("settings", write),
});

export type Tx = ReturnType<typeof build>;
const inside: Tx = build(async (work) => work());
export const db: Tx & { $transaction<R>(work: (tx: Tx) => Promise<R>): Promise<R> } = {
  ...build((work) => inTurn(work)),
  /** Runs several changes as one. If any step fails, all of them are undone. */
  $transaction: (work) =>
    inTurn(async () => {
      const before = structuredClone({ tables, nextIds });
      try {
        return await work(inside);
      } catch (e) {
        ({ tables, nextIds } = before);
        throw e;
      }
    }),
};

// Saving ------------------------------------------------------------------------------------
export const DATA_KEY = "twec-demo-data";
const VERSION = 1;
let raw: string | null = null;

function load(text: string) {
  const saved = JSON.parse(text, (k, v) => (DATE_FIELDS.has(k) && typeof v === "string" ? new Date(v) : v));
  if (saved.version !== VERSION) throw new Error("older demo");
  empty();
  tables = { ...tables, ...saved.tables };
  nextIds = saved.nextIds;
  raw = text;
  return saved.day as string;
}
/** Picks up changes made in another tab. An untouched demo from an earlier day is refreshed so its dates stay current. */
export async function openStore(seed: () => Promise<void>) {
  const text = localStorage.getItem(DATA_KEY);
  if (text && text === raw) return;
  if (text) {
    try {
      const day = load(text);
      if (day === new Date().toISOString().slice(0, 10) || tables.booking!.some((b) => !b.isDemo)) return;
    } catch {
      /* unreadable or out of date: start again below */
    }
  }
  await resetStore(seed);
}
export async function resetStore(seed: () => Promise<void>) {
  empty();
  raw = null;
  await seed();
  save();
}
/** Returns false if the browser has no room left. */
export function save(): boolean {
  const day = raw ? (JSON.parse(raw).day as string) : new Date().toISOString().slice(0, 10);
  const text = JSON.stringify({ version: VERSION, day, tables, nextIds });
  if (text === raw) return true;
  try {
    localStorage.setItem(DATA_KEY, text);
    raw = text;
    return true;
  } catch {
    return false;
  }
}
/** Goes back to the last saved state. */
export const undo = () => void (raw && load(raw));
