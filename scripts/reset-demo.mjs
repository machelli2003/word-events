// Deletes the saved demo data. The API loads a fresh demo the next time it starts.
import fs from "node:fs";
fs.rmSync(new URL("../server/data/", import.meta.url), { recursive: true, force: true });
console.log("Demo data cleared. If the app is running, stop it (Ctrl+C), run this again, then start it.");
