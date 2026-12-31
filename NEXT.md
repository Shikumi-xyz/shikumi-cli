# Next — session handoff

Rewrite this file at the end of each session. It must stand alone: the next session sees nothing
else.

_Last updated: 2026-12-31._

## Where things stand

- This repo, `Shikumi-xyz/shikumi-cli` (private on GitHub for now, Apache-2.0), holds the
  Shikumi engine: `@shikumi-xyz/core`, `@shikumi-xyz/viewer`, `@shikumi-xyz/cli` (binary
  `shikumi`), the Claude Code skills (`skills/`) and `docs/ontology.md`. Read `CLAUDE.md`,
  `README.md` and `docs/adr/` first.
- It was split out of the hosted service's repo on 2026-12-31 with fresh history. The decisions
  that shaped it are ADR-0001..0008 here. The service (API and web app, private) now consumes
  `@shikumi-xyz/core` and `@shikumi-xyz/viewer` from npm at an exact version; it keeps its own
  copy of `schema.json` for upload validation.
- Built and checked: 36 core and 14 cli tests, type-check, build, and `pnpm smoke` (the packed
  CLI installed outside the repo: check, models, key set, whoami, skills install, view) pass
  locally and in CI. `shikumi view` renders in Chromium with no console errors. Against a local
  copy of the hosted stack, `shikumi key set` + `shikumi push` made a version that the hosted
  app showed through the packaged viewer.
- **Nothing is published.** The three packages are still `"private": true`, version `0.1.0`.
  On npm only a `0.0.1` placeholder of `@shikumi-xyz/cli` exists.

## Open items

- **T0: the first publish of 0.1.0**, by hand, following `RELEASING.md` ("The first release").
  Needs the user's OK and their npm login. Then link each package to `release.yml` for trusted
  publishing.
- **T1: then, in the service repo** (not this one): take 0.1.0 (lockfile, `pnpm schema`, tests)
  and open its PR. Its CI fails until 0.1.0 is on npm.
- **R1: make this repo public** when the user wants; then add npm provenance (`RELEASING.md`).
- **R2: a Claude Code plugin marketplace** served from `skills/` (ADR-0006), once public.
- **R3: tests for `shikumi issues`** (it calls `gh`; none yet), and an end-to-end push test
  against a stub API in the smoke.

## Commands

```bash
pnpm install
pnpm shikumi <command>      # the CLI from source
pnpm test && pnpm type-check
pnpm build && pnpm smoke
pnpm schema                 # after a change to packages/core/src/schema.ts
```

## Watch out

- No customer data in this repo, ever (it is going public): neutral examples only.
- npm names: always `@shikumi-xyz/...`; `shikumi` and the `@shikumi` scope are not ours.
- `pnpm smoke` uses a temp `HOME`; tests never touch the real `~/.config/shikumi`.

## First step

Ask the user for the OK to publish 0.1.0 (T0), then follow `RELEASING.md`.
