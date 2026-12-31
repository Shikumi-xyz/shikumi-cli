# ADR-0001: Zod is the only source of the ontology

Status: accepted · 2026-12-31 · origin: the service's ADR-0001, before the split

## Context

The check, the viewer and the hosted API all read model files. A second hand-written schema (in
JSON Schema, or in the API's language) would drift from the first.

## Decision

- The ontology is `packages/core/src/schema.ts`, in Zod. The check and the viewer parse every
  file with it, so both see the same defaults.
- `pnpm schema` generates the JSON Schema from it into `schema/shikumi.schema.json` (for a
  model file's `$schema` and editors), `packages/core/schema.json` (shipped in
  `@shikumi-xyz/core`; the hosted API validates uploads against it) and the add-process skill's
  `reference/`, with `docs/ontology.md`. CI fails when a copy is stale.

## Consequences

- A schema change is one edit plus `pnpm schema`, then a release; the hosted service takes it
  by bumping `@shikumi-xyz/core` and copying `schema.json`.
- Anything that isn't TypeScript can validate a model's shape, not run the check.
