import bcrypt from "bcryptjs";
import { Router, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { db } from "../lib/store.js";
import { env } from "../lib/env.js";
import { HttpError } from "../lib/errors.js";
import { ROLE_PERMISSIONS } from "../lib/permissions.js";
import { endSession, requireUser, startSession } from "../middleware/auth.js";

export const authRoutes = Router();
export const password = z.string().min(10, "Use at least 10 characters.").max(72, "Use 72 characters or fewer.");
export const hash = (p: string) => bcrypt.hash(p, 12);
// Compared when the email is unknown, so both failures take the same time.
const DUMMY = bcrypt.hashSync("not-a-real-password", 12);

const me = (u: NonNullable<Request["user"]>) => ({ id: u.id, name: u.name, email: u.email, role: u.role, permissions: ROLE_PERMISSIONS[u.role] });

authRoutes.post(
  "/login",
  rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, standardHeaders: "draft-8", legacyHeaders: false, skip: () => env.isTest, message: { error: "Too many attempts. Wait 15 minutes and try again." } }),
  async (req, res) => {
    const input = z.object({ email: z.string().trim().toLowerCase(), password: z.string().max(200) }).parse(req.body);
    const user = await db.user.findUnique({ where: { email: input.email } });
    const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY);
    if (!user || !ok || !user.active) throw new HttpError(401, "That email and password do not match.");
    startSession(res, await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } }));
    res.json(me(user));
  },
);
authRoutes.post("/logout", (_req, res) => {
  endSession(res);
  res.json({ ok: true });
});
authRoutes.get("/me", requireUser, (req, res) => void res.json(me(req.user!)));
/** Same as /me, but a visitor who is not signed in gets null instead of an error. */
authRoutes.get("/session", (req, res, next) => requireUser(req, res, next).catch(() => next()), (req, res) => void res.json(req.user ? me(req.user) : null));
authRoutes.post("/password", requireUser, async (req, res) => {
  const input = z.object({ current: z.string().max(200), next: password }).parse(req.body);
  if (!(await bcrypt.compare(input.current, req.user!.passwordHash))) throw new HttpError(422, "Your current password is not right.", { current: "Not right." });
  const user = await db.user.update({ where: { id: req.user!.id }, data: { passwordHash: await hash(input.next), tokenVersion: { increment: 1 } } });
  startSession(res, user);
  res.json({ ok: true });
});
