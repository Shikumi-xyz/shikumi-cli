# ADR-0008: Three packages, one version, released from a tag

Status: accepted · 2026-12-31 · origin: the service's plan P7 D1, D8, D9, D15 and D17, before the split

## Context

The engine is used three ways: by users through the CLI, and by the hosted app as a library
(the Zod ontology) and as the viewer. npm refused the unscoped `shikumi` (too close to
`shiki`), and the `@shikumi` scope belongs to someone else.

## Decision

- Packages in the npm org `shikumi-xyz`: `@shikumi-xyz/core` (built with tsc: ESM and types,
  depends on zod), `@shikumi-xyz/viewer` (Vite library mode; React and the other dependencies
  external, so a host has one React; CSS in `style.css`), `@shikumi-xyz/cli` (ADR-0005).
  In the workspace, `exports` point at `src/`; `publishConfig.exports` point at `dist/` when
  packed.
- **One version for all three**, released together from a tag `v<version>`. The hosted app pins
  an exact version.
- `release.yml` checks the tag against every `package.json`, tests, builds, smokes, and
  publishes core, viewer, cli in that order with npm trusted publishing (OIDC, no stored token).
- Licence Apache-2.0; `LICENSE` at the root and in each package (npm ships only the package
  folder's).

## Consequences

- A release of one package is a release of all three; that's the price of never asking which
  viewer works with which core.
- See `RELEASING.md` for the steps, including the first publish.
