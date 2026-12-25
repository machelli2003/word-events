import "dotenv/config";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { z } from "zod";

const parsed = z
  .object({
    NODE_ENV: z.string().default("development"),
    // Optional. Without it, everyone is signed out when the API restarts.
    JWT_SECRET: z.string().min(32, "JWT_SECRET must be at least 32 characters").default(() => randomBytes(48).toString("hex")),
    PORT: z.coerce.number().default(4000),
    CLIENT_ORIGIN: z.string().default("http://localhost:5173"),
    DATA_FILE: z.string().default("./data/demo.json"),
    UPLOAD_DIR: z.string().default("./uploads"),
  })
  .safeParse(process.env);

if (!parsed.success) {
  console.error("Check server/.env:");
  for (const issue of parsed.error.issues) console.error(` - ${issue.path.join(".")}: ${issue.message}`);
  process.exit(1);
}
if (parsed.data.NODE_ENV === "production" && /change-me|local-dev/.test(parsed.data.JWT_SECRET)) {
  console.error("Set a real JWT_SECRET before running in production.");
  process.exit(1);
}

export const env = {
  ...parsed.data,
  isProd: parsed.data.NODE_ENV === "production",
  isTest: parsed.data.NODE_ENV === "test",
  origins: parsed.data.CLIENT_ORIGIN.split(",").map((o) => o.trim().replace(/\/$/, "")),
  dataFile: parsed.data.NODE_ENV === "test" ? null : path.resolve(parsed.data.DATA_FILE),
  uploadDir: path.resolve(parsed.data.UPLOAD_DIR),
};
