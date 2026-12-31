# ADR-0005: One bundled binary, no runtime dependencies, no CLI framework

Status: accepted · 2026-12-31 · origin: the service's plan P7 D2 and D5, before the split

## Context

`npx @shikumi-xyz/cli` should start in a second or two on any Node 20.11+, from a cold cache.

## Decision

- `packages/cli` is bundled by esbuild into one ESM file, `dist/shikumi.js`, with
  `@shikumi-xyz/core` and `zod` inlined; not minified, so users' stack traces stay readable.
  The package has no `dependencies`. The viewer app ships prebuilt (ADR-0007).
- One binary, `shikumi`, with a subcommand each, dispatched with `node:util` and plain argv
  handling: no commander or yargs.
- `bin/shikumi.js` runs `dist/` in an install and `src/` through tsx inside this repo, so
  development never runs a stale build.

## Consequences

- A new command is a case in `src/main.ts` and a line in its help.
- `pnpm smoke` packs the tarball, installs it offline outside the repo and runs it: it catches a
  dependency that sneaks in.
