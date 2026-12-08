import { defineConfig } from "vite";

// Dev harness: a page with a mock `hass` object. Never talks to the real Home Assistant.
export default defineConfig({
  root: "harness",
  publicDir: "../assets",
  server: { port: 5178, host: "127.0.0.1" },
  build: { outDir: "../harness-dist", emptyOutDir: true },
  plugins: [
    {
      // the card asks for the sleigh's model next to its own module (in the release: next to the bundle)
      name: "sleigh-asset",
      configureServer(server) {
        server.middlewares.use((req, _res, next) => {
          const r = req as { url?: string };
          if (r.url && r.url !== "/ha-plano-3d-sleigh.glb" && r.url.split("?")[0]!.endsWith("/ha-plano-3d-sleigh.glb")) r.url = "/ha-plano-3d-sleigh.glb";
          next();
        });
      },
    },
  ],
});
