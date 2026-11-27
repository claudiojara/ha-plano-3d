import { defineConfig } from "vite";

// Dev harness: a page with a mock `hass` object. Never talks to the real Home Assistant.
export default defineConfig({
  root: "harness",
  server: { port: 5178, host: "127.0.0.1" },
  build: { outDir: "../harness-dist", emptyOutDir: true },
});
