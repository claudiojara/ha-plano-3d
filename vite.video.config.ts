import { defineConfig } from "vite";

// Video mode: a page that draws a «Repetir el día» file (plano-3d-dia-*.json) frame by frame for a headless
// renderer (HyperFrames), with no Home Assistant. Its own bundle in video-dist/ (the card's dist/ is untouched).
export default defineConfig({
  root: "video",
  base: "./",
  server: { port: 5181, host: "127.0.0.1" },
  preview: { port: 5181, host: "127.0.0.1" },
  build: { outDir: "../video-dist", emptyOutDir: true, target: "es2020" },
});
