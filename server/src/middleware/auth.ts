import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { User } from "../lib/models.js";
import { db } from "../lib/store.js";
import { env } from "../lib/env.js";
import { HttpError } from "../lib/errors.js";
import { can, type Permission } from "../lib/permissions.js";

declare global {
  namespace Express {
    interface Request {
      user?: User;
    }
  }
}

const COOKIE = "twec_session";
const HOURS = 12;

export function startSession(res: Response, user: User) {
  const token = jwt.sign({ v: user.tokenVersion }, env.JWT_SECRET, { subject: String(user.id), expiresIn: `${HOURS}h`, algorithm: "HS256" });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "strict", secure: env.isProd, path: "/api", maxAge: HOURS * 3_600_000 });
}
export const endSession = (res: Response) => res.clearCookie(COOKIE, { path: "/api" });

/** Looks the user up again on every request, so a role change or deactivation applies at once. */
export async function requireUser(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE];
  if (!token) throw new HttpError(401, "Sign in to continue.");
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] }) as jwt.JwtPayload;
  } catch {
    throw new HttpError(401, "Your session has ended. Sign in again.");
  }
  const user = await db.user.findUnique({ where: { id: Number(claims.sub) } });
  if (!user || !user.active || user.tokenVersion !== claims.v) throw new HttpError(401, "Your session has ended. Sign in again.");
  req.user = user;
  next();
}

export const allow = (permission: Permission) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user || !can(req.user.role, permission)) throw new HttpError(403, "Your role does not have access to this.");
  next();
};

/** Refuses changes sent from another website. */
export function sameOrigin(req: Request, _res: Response, next: NextFunction) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.headers.origin;
  if (origin && !env.origins.includes(origin) && new URL(origin).host !== req.headers.host) {
    throw new HttpError(403, "This request came from an unknown website.");
  }
  next();
}
