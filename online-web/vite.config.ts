import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";
import { writeFileSync } from "node:fs";

// A stamp for this build (__BUILD_ID__ + dist/version.json). The running app
// polls version.json; when the id differs from the one it was built with it
// knows a newer build is live and prompts a refresh, instead of silently
// throwing on stale chunks after a redeploy.
const BUILD_ID = Date.now().toString(36);

function versionStamp(): Plugin {
  return {
    name: "version-stamp",
    apply: "build",
    writeBundle(options) {
      const dir = options.dir ?? "dist";
      writeFileSync(`${dir}/version.json`, JSON.stringify({ id: BUILD_ID }));
    },
  };
}

export default defineConfig({
  // The folder the site is served from: "/" on its own domain, "/online/" on GitHub Pages.
  base: process.env.BASE_PATH ?? "/",
  plugins: [react(), tailwindcss(), versionStamp()],
  define: {
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },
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
