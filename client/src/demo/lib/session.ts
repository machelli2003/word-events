// Demo sign-in. It decides what each role can see, but it runs in the visitor's browser, so it is NOT real security.
import type { Handler } from "../http";
import { HttpError } from "./errors";
import type { User } from "./models";
import { can, type Permission } from "./permissions";
import { db } from "./store";

const KEY = "twec-demo-session";
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) ?? "null") as { id: number; v: number } | null; } catch { return null; } };
export const startSession = (user: User) => localStorage.setItem(KEY, JSON.stringify({ id: user.id, v: user.tokenVersion }));
export const endSession = () => localStorage.removeItem(KEY);

export async function currentUser(): Promise<User | null> {
  const s = read();
  if (!s) return null;
  const user = await db.user.findUnique({ where: { id: s.id } });
  return user && user.active && user.tokenVersion === s.v ? user : null;
}
export const allow = (permission: Permission): Handler => (req) => {
  if (!req.user || !can(req.user.role, permission)) throw new HttpError(403, "Your role does not have access to this.");
};

/** Typed passwords are never stored as they are, even in a demo. */
export async function hash(password: string, salt: string = Math.random().toString(36).slice(2) + Date.now().toString(36)): Promise<string> {
  if (!crypto.subtle) throw new HttpError(400, "Open the demo at localhost or over https to sign in.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: new TextEncoder().encode(salt), iterations: 60_000 }, key, 256);
  return `${salt}$${[...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
export const matches = async (password: string, stored: string) => (await hash(password, stored.split("$")[0])) === stored;
