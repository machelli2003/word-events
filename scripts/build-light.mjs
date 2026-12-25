// Packs the API into one file that runs with Node alone. Used by run-demo.bat.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

await build({
  entryPoints: [fileURLToPath(new URL("../server/src/index.ts", import.meta.url))],
  outfile: fileURLToPath(new URL("../server/light/server.mjs", import.meta.url)),
  bundle: true, platform: "node", format: "esm", target: "node20", external: ["sharp"], legalComments: "none", minifySyntax: true,
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
});
console.log("server/light/server.mjs is ready.");
