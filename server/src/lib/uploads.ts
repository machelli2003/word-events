import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import multer from "multer";
import { env } from "./env.js";
import { HttpError } from "./errors.js";

export const receivePhotos = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 10 },
}).array("photos", 10);

/**
 * Every upload is decoded and written again as WebP under a random name. A file that is not
 * really a photo fails to decode, and nothing hidden in the original survives.
 */
export async function savePhoto(file: Express.Multer.File): Promise<string> {
  // Loaded on first use, so the ready-made demo runs without any installed packages.
  const sharp = await import("sharp").then((m) => m.default, () => null);
  if (!sharp) throw new HttpError(503, "Photo uploads need the project's packages. Run npm install in the project folder, then restart the demo.");
  let out: Buffer;
  try {
    const image = sharp(file.buffer, { limitInputPixels: 60_000_000 });
    const { format } = await image.metadata();
    if (!format || !["jpeg", "png", "webp", "heif"].includes(format)) throw new Error("type");
    out = await image.rotate().resize({ width: 2200, height: 2200, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer();
  } catch {
    throw new HttpError(422, `"${file.originalname.slice(0, 60)}" is not a photo we can use. Upload a JPG, PNG or WebP.`);
  }
  await fs.mkdir(env.uploadDir, { recursive: true });
  const name = `${randomUUID()}.webp`;
  await fs.writeFile(path.join(env.uploadDir, name), out);
  return `/uploads/${name}`;
}

/** Removes uploaded files only. The site's own photographs are left in place. */
export async function removePhoto(url: string) {
  const m = url.match(/^\/uploads\/([0-9a-f-]{36}\.webp)$/);
  if (m) await fs.rm(path.join(env.uploadDir, m[1]!), { force: true });
}
