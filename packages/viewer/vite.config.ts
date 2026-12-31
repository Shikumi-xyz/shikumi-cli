/**
 * The library build (ADR-0008): dist/index.js with React and the other dependencies left to the
 * host, so it has one React; the CSS in dist/style.css; the brand SVGs inlined.
 */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import pkg from "./package.json" with { type: "json" };

const external = [...Object.keys(pkg.dependencies), ...Object.keys(pkg.peerDependencies)];

export default defineConfig({
  plugins: [react()],
  build: {
    lib: { entry: "src/index.ts", formats: ["es"], fileName: "index", cssFileName: "style" },
    rollupOptions: { external: (id) => external.some((d) => id === d || id.startsWith(`${d}/`)) || id.startsWith("react/") },
    sourcemap: true,
    minify: false,
  },
});
