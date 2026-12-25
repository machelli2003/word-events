import { createApp } from "./app.js";
import { env } from "./lib/env.js";
import { seed } from "./lib/seed.js";
import { flush, openStore } from "./lib/store.js";

await openStore(env.dataFile, seed);
const server = createApp().listen(env.PORT, (err?: Error) => {
  if (err) {
    console.error((err as NodeJS.ErrnoException).code === "EADDRINUSE" ? `Port ${env.PORT} is already in use. Close the other window running this project.` : err);
    process.exit(1);
  }
  console.log(`API ready on http://localhost:${env.PORT}. Demo sign-in: owner@wordevents.demo`);
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    flush();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  });
}
