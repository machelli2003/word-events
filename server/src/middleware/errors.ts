import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";
import { env } from "../lib/env.js";
import { HttpError } from "../lib/errors.js";

export function errorHandler(err: any, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const fields: Record<string, string> = {};
    for (const i of err.issues) fields[i.path.join(".") || "form"] ??= i.message;
    return void res.status(422).json({ error: "Check the highlighted fields.", fields });
  }
  if (err instanceof HttpError) return void res.status(err.status).json({ error: err.message, fields: err.fields });
  if (err instanceof multer.MulterError) {
    return void res.status(400).json({ error: err.code === "LIMIT_FILE_SIZE" ? "Each photo must be 8 MB or smaller." : "That upload could not be read." });
  }
  if (err?.type === "entity.parse.failed" || err?.type === "entity.too.large") return void res.status(400).json({ error: "That request could not be read." });
  if (err?.code === "P2025") return void res.status(404).json({ error: "That record was not found." });
  if (err?.code === "P2002") return void res.status(409).json({ error: "A record with those details already exists." });
  if (err?.code === "P2003") return void res.status(409).json({ error: "Other records still depend on this one." });
  if (!env.isTest) console.error(err);
  res.status(500).json({ error: "Something went wrong on our side. Try again in a moment." });
}
