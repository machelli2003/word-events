// Shows the ready-made demo on this computer and opens it in the browser. Needs Node only.
// It just hands out files: all the demo's logic runs in the browser.
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const client = fileURLToPath(new URL("../client/", import.meta.url));
const folders = [path.join(client, "dist"), path.join(client, "public")];
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".jpg": "image/jpeg", ".png": "image/png", ".woff2": "font/woff2", ".woff": "font/woff" };
const port = Number(process.env.PORT ?? 4000);
const url = `http://localhost:${port}`;
const open = () => { if (process.platform === "win32") spawn("cmd", ["/c", "start", "", url], { stdio: "ignore" }); };

const server = http.createServer((req, res) => {
  let name = "/";
  try { name = decodeURIComponent(new URL(req.url ?? "/", url).pathname); } catch { /* use the homepage */ }
  let file = folders.map((f) => path.join(f, name)).find((f) => folders.some((d) => f.startsWith(d + path.sep)) && fs.existsSync(f) && fs.statSync(f).isFile());
  if (!file && path.extname(name)) return void res.writeHead(404).end("Not found");
  file ??= path.join(folders[0], "index.html");
  const type = path.extname(file);
  res.writeHead(200, { "Content-Type": TYPES[type] ?? "application/octet-stream", "Cache-Control": type === ".html" ? "no-cache" : "max-age=3600" });
  fs.createReadStream(file).pipe(res);
});
server.on("error", (e) => {
  if (e.code === "EADDRINUSE") {
    console.log(`Port ${port} is already in use, so the demo may be running in another window. Close that window (or press Ctrl+C in it), then try again.`);
  } else console.error(e);
  process.exit(1);
});
server.listen(port, () => {
  console.log(`\nREADY: ${url}   Admin: ${url}/admin/login\nLeave this window open while you use the demo. Press Ctrl+C to stop it.`);
  open();
});
