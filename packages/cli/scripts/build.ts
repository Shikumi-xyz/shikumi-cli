/**
 * pnpm build (in packages/cli): bundles src/main.ts, with @shikumi-xyz/core and zod inlined, into
 * dist/shikumi.js (ADR-0005), not minified so users' stack traces stay readable; builds the app
 * `shikumi view` serves into dist/viewer/ (ADR-0007); and copies the shipped skills from the repo's
 * skills/ into skills/ (ADR-0006).
 */
import { build } from "esbuild";
import { cpSync, rmSync } from "node:fs";
import { build as viteBuild } from "vite";
import { SHIPPED } from "../src/skills.ts";

const root = new URL("..", import.meta.url).pathname;
rmSync(`${root}dist`, { recursive: true, force: true });
await build({
  entryPoints: [`${root}src/main.ts`],
  outfile: `${root}dist/shikumi.js`,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node20.11",
  // No script's own `main` runs inside the bundle (packages/core/src/entry.ts).
  define: { SHIKUMI_BUNDLE: "true" },
  // Bundled CommonJS (none today) would need require in ESM.
  banner: { js: 'import { createRequire as __cr } from "node:module"; const require = __cr(import.meta.url);' },
  legalComments: "inline",
  logLevel: "info",
});

await viteBuild({ configFile: `${root}viewer-app/vite.config.ts`, logLevel: "warn" });
console.log("  dist/viewer/");

rmSync(`${root}skills`, { recursive: true, force: true });
for (const name of SHIPPED) cpSync(`${root}../../skills/${name}`, `${root}skills/${name}`, { recursive: true });
console.log(`  skills/ ${SHIPPED.join(", ")}`);
