import { createHash } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import { BRAND_FAVICON, BRAND_NAME, BRAND_TOUCH_ICON } from "./src/brand.js";

const backend = process.env.QUEST_API_TARGET || "http://127.0.0.1:8080";
const checkout = fileURLToPath(new URL(".", import.meta.url));
const cacheKey = createHash("sha256").update(checkout).update("\0").update(homedir()).digest("hex").slice(0, 16);
// Keep Windows dependency caches separate from copied workspaces and other users.
const cacheDir = process.platform === "win32" ? join(tmpdir(), "little-english-quest-vite-" + cacheKey) : ".vite-cache";

export default defineConfig({
  plugins: [{
    name: "brand-metadata",
    transformIndexHtml: {
      order: "pre",
      handler: html => html.replaceAll("%APP_BRAND_NAME%", BRAND_NAME)
        .replaceAll("%APP_BRAND_FAVICON%", BRAND_FAVICON).replaceAll("%APP_BRAND_TOUCH_ICON%", BRAND_TOUCH_ICON),
    },
  }],
  // Found only when sharpening starts; bundling them up front avoids a page reload in the middle of editing.
  optimizeDeps: { include: ["@tensorflow/tfjs-core", "@tensorflow/tfjs-layers", "@tensorflow/tfjs-backend-webgl"] },
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: {
      "/api": { target: backend },
      "/ws": { target: backend, ws: true },
      "/demo/api": { target: backend },
      "/demo/ws": { target: backend, ws: true },
    },
  },
  cacheDir,
});
