import { defineConfig } from "vitest/config";

// Library build: one self-contained ES module (Three.js and Lit bundled, no CDN at runtime).
export default defineConfig({
  build: {
    lib: {
      entry: "src/ha-plano-3d-card.ts",
      formats: ["es"],
      fileName: () => "ha-plano-3d-card.js",
    },
    outDir: "dist",
    emptyOutDir: true,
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
