# Next — session handoff

Rewrite this file at the end of each session. It must stand alone: the next session sees nothing
else.

_Last updated: 2026-12-31 (after the first real-project test)._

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
- **0.1.0 is the first release** (2026-12-31): the three packages lost `"private": true` on
  `release/v0.1.0` and were published by hand from `main` (`RELEASING.md`, "The first release").

## Open items

- **T0: trusted publishing.** On npmjs.com, for each of the three packages: Settings → Trusted
  publishing → GitHub Actions, `Shikumi-xyz/shikumi-cli`, workflow `release.yml`. Only the user
  can. From then on a release is a tag (`RELEASING.md`, "Every release"). The tag `v0.1.0`
  marks the published commit; its release run fails at publish (the version exists), as
  expected.
- **Before 0.1.0, a test on a real project** (a Python/FastAPI + Celery backend; the model
  lives beside that backend, never here) led to PR #1: `shikumi init` (starts a model, or
  connects the one in a directory), `skills install --project [<dir>]` and `--agent` / `--all`
  (Claude Code, Codex `.agents/skills`, Cursor, GitHub Copilot, Gemini CLI; ADR-0009), and a
  clearer `add-process` (required fields, a minimal process a test runs through `check`, error
  steps lead on, enum names as stored). Open from it: #2 (nothing builds `inventory.json`),
  #3 (no parallel steps), #4 (glossary must be markdown), #5 (`view` serves every `.json`).
- **GitHub CLI here:** the active `gh` account can't see this repo; use
  `GH_TOKEN=$(gh auth token -u BigRomanov) gh …`.
- **T1: in the service repo** (not this one): take 0.1.0 (lockfile, `pnpm schema`, tests) and
  open its PR.
- **R1: make this repo public** when the user wants; then add npm provenance (`RELEASING.md`).
- **R4: check the agent skills folders** (ADR-0009) against each vendor's own docs; they came
  from third-party guides.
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

Ask whether trusted publishing is set up (T0); then T1 in the service repo, or an issue here.
