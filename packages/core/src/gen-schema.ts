/**
 * pnpm schema — emits the JSON Schema of the model files from the Zod source (schema.ts), for
 * Claude and editors to write against, and refreshes the add-process skill's reference copies.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { BranchModel, Catalog, Concepts, Entities, Findings, Inventory, Process, Project, TrackedIssues } from "./schema.ts";

const schema = {
  $schema: "https://json-schema.org/draft/2020-12/schema",
  title: "Shikumi model files",
  $defs: {
    Project: z.toJSONSchema(Project, { io: "input" }),
    Catalog: z.toJSONSchema(Catalog, { io: "input" }),
    Entities: z.toJSONSchema(Entities, { io: "input" }),
    Concepts: z.toJSONSchema(Concepts, { io: "input" }),
    Findings: z.toJSONSchema(Findings, { io: "input" }),
    TrackedIssues: z.toJSONSchema(TrackedIssues, { io: "input" }),
    Process: z.toJSONSchema(Process, { io: "input" }),
    Inventory: z.toJSONSchema(Inventory, { io: "input" }),
    BranchModel: z.toJSONSchema(BranchModel, { io: "input" }),
  },
};
// schema/ is what a model file's $schema points at; packages/core/schema.json ships in
// @shikumi-xyz/core (the hosted API validates uploads against it, ADR-0001); the add-process
// skill carries a copy, with docs/ontology.md, so it works wherever it is installed. CI fails
// when any copy is stale.
const root = resolve(import.meta.dirname, "..", "..", "..");
const reference = resolve(root, "skills", "add-process", "reference");
for (const out of [
  resolve(root, "schema", "shikumi.schema.json"),
  resolve(root, "packages", "core", "schema.json"),
  resolve(reference, "shikumi.schema.json"),
]) {
  mkdirSync(resolve(out, ".."), { recursive: true });
  writeFileSync(out, JSON.stringify(schema, null, 2) + "\n");
  console.log(`wrote ${out}`);
}
copyFileSync(resolve(root, "docs", "ontology.md"), resolve(reference, "ontology.md"));
console.log(`wrote ${resolve(reference, "ontology.md")}`);
