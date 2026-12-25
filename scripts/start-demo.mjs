// Checks this computer, repairs the installed packages if needed, then starts the demo.
// Windows: double-click start-demo.bat. Anything else: node scripts/start-demo.mjs
// Everything is also written to demo-log.txt in the project folder.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const logFile = path.join(root, "demo-log.txt");
fs.writeFileSync(logFile, "");
const write = (text) => fs.appendFileSync(logFile, text);
const say = (text) => { console.log(text); write(`${text}\n`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function run(command, { background = false } = {}) {
  say(`\n> ${command}`);
  const child = spawn(command, { cwd: root, shell: true, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, FORCE_COLOR: "0", NO_COLOR: "1" } });
  child.stdout.on("data", (d) => { process.stdout.write(d); write(d.toString()); });
  child.stderr.on("data", (d) => { process.stderr.write(d); write(d.toString()); });
  if (background) return child;
  return new Promise((done) => child.on("close", (code) => done(code ?? 1)));
}

/** Names every required package that is missing or only partly copied. */
function brokenPackages() {
  const { packages } = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
  const broken = [];
  for (const [where, info] of Object.entries(packages)) {
    if (!where.includes("node_modules/") || info.link || info.optional) continue;
    const dir = path.join(root, where);
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, "package.json"), "utf8"));
      for (const entry of [pkg.main, pkg.module]) {
        if (typeof entry !== "string" || !entry) continue;
        const file = path.join(dir, entry);
        if (![file, `${file}.js`, `${file}.cjs`, path.join(file, "index.js")].some((f) => fs.existsSync(f))) throw new Error(entry);
      }
    } catch {
      broken.push(where.replace(/^.*node_modules\//, ""));
    }
  }
  return broken;
}
const answers = async (url) => { try { return (await fetch(url, { signal: AbortSignal.timeout(20_000) })).ok; } catch { return false; } };

say(`The Word Events Centre demo, ${new Date().toISOString()}`);
say(`Node ${process.version}, ${os.type()} ${os.release()} ${process.arch}`);
say(`Processor: ${os.cpus()[0]?.model ?? "unknown"}, ${os.cpus().length} threads`);
say(`Memory: ${(os.freemem() / 1e9).toFixed(1)} GB free of ${(os.totalmem() / 1e9).toFixed(1)} GB`);
const disk = fs.statfsSync(root);
const freeGb = (disk.bavail * disk.bsize) / 1e9;
say(`Disk: ${freeGb.toFixed(1)} GB free`);

const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 19) || (major === 22 && minor < 12)) { say("\nSTOPPED: update Node to version 22 or 24 from nodejs.org."); process.exit(1); }
if (freeGb < 1) { say("\nSTOPPED: free up at least 1 GB on this drive, then try again."); process.exit(1); }
if (await answers("http://localhost:4000/api/health")) { say("\nSTOPPED: the demo is already running in another window. Use that one, or close it first."); process.exit(1); }

let broken = brokenPackages();
for (let attempt = 1; broken.length && attempt <= 2; attempt++) {
  say(`\n${broken.length} packages are missing or incomplete (${broken.slice(0, 5).join(", ")}${broken.length > 5 ? ", ..." : ""}).`);
  say(`Installing, attempt ${attempt} of 2. This can take several minutes. Leave this window open.`);
  if (attempt === 2) await run("npm cache verify");
  const code = await run("npm ci --no-audit --no-fund");
  broken = brokenPackages();
  say(`Install finished with code ${code}, ${broken.length} packages still incomplete.`);
}
if (broken.length) { say(`\nSTOPPED: these packages did not install: ${broken.slice(0, 20).join(", ")}`); process.exit(1); }
say("\nAll packages are complete.");

const app = run("npm run dev", { background: true });
app.on("close", (code) => { say(`\nThe demo stopped (code ${code}).`); process.exit(code ?? 0); });
let ready = false;
for (let i = 0; i < 90 && !ready; i++) {
  await wait(2000);
  ready = (await answers("http://localhost:4000/api/public/site")) && (await answers("http://localhost:5173/")) && (await answers("http://localhost:5173/src/main.tsx"));
}
if (ready) {
  say("\nREADY: http://localhost:5173  (admin: http://localhost:5173/admin/login)");
  say("Leave this window open while you use the demo. Press Ctrl+C to stop it.");
  if (process.platform === "win32") spawn("cmd", ["/c", "start", "", "http://localhost:5173"], { stdio: "ignore" });
} else say("\nNOT READY after 3 minutes. The messages above say why.");
