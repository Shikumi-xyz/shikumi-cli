/** The build of the app `shikumi view` serves, into the package's dist/viewer/ (ADR-0007). */
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react()],
  build: { outDir: "../dist/viewer", emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  // Dev only (pnpm --filter @shikumi-xyz/cli dev:viewer): `shikumi view` serves the data on 5188.
  server: { port: 5189, proxy: { "/files.json": "http://127.0.0.1:5188", "/events": "http://127.0.0.1:5188" } },
});
