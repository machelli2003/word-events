import { z } from "zod";
import { Router } from "../http";
import { HttpError } from "../lib/errors";
import type { User } from "../lib/models";
import { ROLE_PERMISSIONS } from "../lib/permissions";
import { currentUser, endSession, hash, matches, startSession } from "../lib/session";
import { db } from "../lib/store";

export const authRoutes = Router();
export const password = z.string().min(10, "Use at least 10 characters.").max(72, "Use 72 characters or fewer.");
const me = (u: User) => ({ id: u.id, name: u.name, email: u.email, role: u.role, permissions: ROLE_PERMISSIONS[u.role] });

authRoutes.post("/login", async (req, res) => {
  const input = z.object({ email: z.string().trim().toLowerCase(), password: z.string().max(200) }).parse(req.body);
  const user = await db.user.findUnique({ where: { email: input.email } });
  if (!user || !user.active || !(await matches(input.password, user.passwordHash))) throw new HttpError(401, "That email and password do not match.");
  startSession(await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }));
  res.json(me(user));
});
authRoutes.post("/logout", (_req, res) => {
  endSession();
  res.json({ ok: true });
});
authRoutes.get("/session", async (_req, res) => {
  const user = await currentUser();
  res.json(user ? me(user) : null);
});
authRoutes.post("/password", async (req, res) => {
  const user = await currentUser();
  if (!user) throw new HttpError(401, "Sign in to continue.");
  const input = z.object({ current: z.string().max(200), next: password }).parse(req.body);
  if (!(await matches(input.current, user.passwordHash))) throw new HttpError(422, "Your current password is not right.", { current: "Not right." });
  startSession(await db.user.update({ where: { id: user.id }, data: { passwordHash: await hash(input.next), tokenVersion: { increment: 1 } } }));
  res.json({ ok: true });
});
