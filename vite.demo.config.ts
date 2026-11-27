import { defineConfig } from "vite";

// Public demo (README «Probar sin instalar»): the generic room on a simulated Home Assistant, with relative paths so
// it works from any folder (GitHub Pages serves it under /ha-plano-3d/). Never talks to a real Home Assistant.
export default defineConfig({
  root: "demo",
  base: "./",
  server: { port: 5182, host: "127.0.0.1" },
  build: { outDir: "../demo-dist", emptyOutDir: true },
});
