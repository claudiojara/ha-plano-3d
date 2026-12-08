import { defineConfig } from "vitest/config";

// Library build: one self-contained ES module (Three.js and Lit bundled, no CDN at runtime). `assets/` (the
// sleigh's model) is copied next to it: a second release asset (HACS downloads every asset of the release into the
// card's folder; the card fetches the model from its own address only when the Christmas moment launches).
export default defineConfig({
  publicDir: "assets",
  build: {
    lib: {
      entry: "src/ha-plano-3d-card.ts",
      formats: ["es"],
      fileName: () => "ha-plano-3d-card.js",
    },
    outDir: "dist",
    emptyOutDir: true,
    copyPublicDir: true,
    target: "es2020",
    sourcemap: false,
    minify: true,
    rolldownOptions: { output: { minify: true, inlineDynamicImports: true } },
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
});
