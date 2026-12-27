import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  // The folder the site is served from: "/" on its own domain, "/online/" on GitHub Pages.
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 5174,
    // Same-origin in dev: proxy /api to Spring so there is no CORS.
    proxy: {
      // API_PROXY lets a second backend (e.g. a test instance) be targeted.
      "/api": process.env.API_PROXY ?? "http://127.0.0.1:8001",
    },
  },
});
