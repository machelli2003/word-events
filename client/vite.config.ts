import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // While developing, the API runs beside the site. On Vercel, vercel.json does the same job.
  server: { proxy: { "/api": "http://127.0.0.1:8000" } },
});
