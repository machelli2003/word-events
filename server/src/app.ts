import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import cookieParser from "cookie-parser";
import express from "express";
import helmet from "helmet";
import { env } from "./lib/env.js";
import { HttpError } from "./lib/errors.js";
import { requireUser, sameOrigin } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errors.js";
import { bookingRoutes } from "./routes/admin-bookings.js";
import { insightRoutes } from "./routes/admin-insights.js";
import { manageRoutes } from "./routes/admin-manage.js";
import { authRoutes } from "./routes/auth.js";
import { publicRoutes } from "./routes/public.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", env.isProd ? 1 : false);
  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", "data:", "blob:"], fontSrc: ["'self'", "data:"],
          frameSrc: ["https://www.google.com", "https://www.youtube-nocookie.com"], connectSrc: ["'self'"],
          upgradeInsecureRequests: env.isProd ? [] : null,
        },
      },
    }),
  );
  app.use(express.json({ limit: "200kb" }), cookieParser());
  app.use("/uploads", express.static(env.uploadDir, { index: false, maxAge: "30d", immutable: true }));

  app.use("/api", sameOrigin, (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  app.get("/api/health", (_req, res) => void res.json({ ok: true }));
  app.use("/api/public", publicRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/admin", requireUser, bookingRoutes, manageRoutes, insightRoutes);
  app.use("/api", () => {
    throw new HttpError(404, "That address does not exist.");
  });

  // In production the API also serves the built website, so one service runs everything.
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../client/dist");
  if (fs.existsSync(path.join(dist, "index.html"))) {
    // The built site is shipped without photographs, so they are read from their original folder.
    app.use("/images", express.static(path.resolve(dist, "../public/images"), { maxAge: "1h" }));
    app.use(express.static(dist, { maxAge: "1h", setHeaders: (res, file) => void (file.endsWith(".html") && res.setHeader("Cache-Control", "no-cache")) }));
    app.use((req, res, next) => {
      if (req.method !== "GET" || path.extname(req.path)) return next();
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(dist, "index.html"));
    });
  }
  app.use((_req, res) => void res.status(404).json({ error: "Not found." }));
  app.use(errorHandler);
  return app;
}
