// Replaces the preview photographs with the full-size originals from the centre's own website.
// Run it once on a normal internet connection:  npm run photos
// A photo that cannot be downloaded keeps its current file, so nothing on the site breaks.
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const HOST = process.env.PHOTO_HOST ?? "https://img1.wsimg.com";
const SITE = "876f413a-4934-4ca6-9619-31db5b7d22ca";
const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../client/public/images/word-events-centre");
const wa = (time, copy = "") => `WhatsApp Image 2026-01-04 at ${time} PM${copy}.jpeg`;

const PHOTOS = {
  "branding/logo.jpg": "THE WORD LOGO.jpg",
  "hero/courtyard.jpg": "0Z8A9067-84930c8.jpg",
  "hero/street-front.jpg": "WhatsApp Image 2024-04-12 at 2.51.19 PM (1).jpeg",
  // The website itself captions these five with the hall names.
  "halls/joseph-price.jpg": "0Z8A9083.jpg",
  "halls/prophet-tb-joshua.jpg": "0Z8A9033.jpg",
  "halls/abraham-arena.jpg": "0Z8A9054.jpg",
  "halls/simon-peters-pillar.jpg": "0Z8A9195.jpg",
  "halls/dorcas-reward.jpg": "1-70b5d5f.jpg",
  // The same room as the captioned Prophet TB Joshua photo: matching curtains, chairs and projector.
  "halls/prophet-tb-joshua-aisle.jpg": "0Z8A9032.jpg",
  "halls/prophet-tb-joshua-stage.jpg": "0Z8A9035.jpg",
  "halls/prophet-tb-joshua-lectern.jpg": wa("9.56.26"),
  "interiors/pillared-hall.jpg": "0Z8A9055.jpg",
  "interiors/chandelier-hall.jpg": "16.jpg",
  "interiors/white-chairs.jpg": wa("9.45.40"),
  "interiors/window-hall.jpg": wa("9.45.40", " (1)"),
  "interiors/open-hall.jpg": wa("9.56.26", " (2)"),
  "interiors/red-chairs.jpg": wa("9.56.28"),
  "interiors/gold-chairs.jpg": wa("9.56.28", " (2)"),
  "facilities/nail-studio.jpg": "0Z8A9108.jpg",
  "facilities/treatment-room.jpg": "0Z8A9125.jpg",
  "facilities/salon.jpg": "0Z8A8959.jpg",
  "gallery/courtyard-conference-room.jpg": "0Z8A9026.jpg",
  "gallery/courtyard-simon-dorcas.jpg": "0Z8A8907.jpg",
  "gallery/striped-block.jpg": "0Z8A8896.jpg",
  "gallery/turf-staircase.jpg": "0Z8A9080.jpg",
};
// Three photos exist only inside the brochure PDF, in this order.
const BROCHURE = ["facilities/washroom.jpg", "facilities/generators.jpg", "facilities/printing-shop.jpg"];

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`the server answered ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
async function save(file, bytes) {
  const out = await sharp(bytes).rotate().resize({ width: 2400, withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  await fs.mkdir(path.dirname(path.join(OUT, file)), { recursive: true });
  await fs.writeFile(path.join(OUT, file), out.data);
  console.log(`  ${file}  ${out.info.width} x ${out.info.height}`);
}
/** Pulls complete JPEG files out of a PDF. */
function jpegsIn(pdf) {
  const found = [];
  for (let i = pdf.indexOf("ffd8ff", 0, "hex"); i !== -1; i = pdf.indexOf("ffd8ff", i + 3, "hex")) {
    const stop = pdf.indexOf("endstream", i);
    const end = stop === -1 ? -1 : pdf.lastIndexOf("ffd9", stop, "hex");
    if (end - i > 5000) { found.push(pdf.subarray(i, end + 2)); i = end; }
  }
  return found;
}

const failed = [];
console.log("Downloading photographs from thewordeventscentre.com");
for (const [file, name] of Object.entries(PHOTOS)) {
  try { await save(file, await download(`${HOST}/isteam/ip/${SITE}/${encodeURIComponent(name)}`)); }
  catch (e) { failed.push(`${file}: ${e.message}`); }
}
try {
  const images = jpegsIn(await download(`${HOST}/blobby/go/${SITE}/1234.pdf`));
  if (images.length !== BROCHURE.length) throw new Error(`expected ${BROCHURE.length} photos in the brochure, found ${images.length}`);
  for (const [i, file] of BROCHURE.entries()) await save(file, images[i]);
} catch (e) { failed.push(`brochure photos: ${e.message}`); }

if (failed.length) {
  console.log(`\n${failed.length} could not be updated and kept their preview copy:`);
  for (const f of failed) console.log(`  ${f}`);
  process.exitCode = 1;
} else console.log("\nAll photographs are now the full-size originals.");
