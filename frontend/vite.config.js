import { defineConfig } from "vite";

const backend = process.env.QUEST_API_TARGET || "http://127.0.0.1:8080";

export default defineConfig({
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: {
      "/api": { target: backend },
      "/ws": { target: backend, ws: true },
    },
  },
  cacheDir: ".vite-cache",
});
