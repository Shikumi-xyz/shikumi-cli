#!/usr/bin/env node
// The `shikumi` command. A published package holds dist/ (the bundle) and no src/; in the Shikumi
// repo src/ is there, so this runs the TypeScript through tsx and never a stale build.
import { existsSync } from "node:fs";

const src = new URL("../src/main.ts", import.meta.url);
let run;
if (existsSync(src)) {
  const { register } = await import("tsx/esm/api");
  register();
  ({ run } = await import(src.href));
} else {
  ({ run } = await import(new URL("../dist/shikumi.js", import.meta.url).href));
}
process.exitCode = await run(process.argv.slice(2));
