/**
 * node scripts/fix-dts.mjs <dist dir>: tsc rewrites relative `.ts` imports to `.js` in the
 * JavaScript it emits (rewriteRelativeImportExtensions) but not in the declarations. Do the same
 * for every .d.ts under the directory, and drop CSS side-effect imports, which the published
 * types can't resolve.
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const walk = (dir) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : d.name.endsWith(".d.ts") ? [join(dir, d.name)] : [],
  );

for (const file of walk(process.argv[2])) {
  const before = readFileSync(file, "utf8");
  const after = before
    .replace(/^import "\.[^"]*\.css";\n/gm, "")
    .replace(/(from\s+|import\()"(\.{1,2}\/[^"]+)\.tsx?"/g, '$1"$2.js"');
  if (after !== before) writeFileSync(file, after);
}
