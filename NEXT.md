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

- **Now: a test on a real project before publishing.** The user wants to see the packed CLI
  (not the source) model a real backend on their machine first. The model lives outside this
  repo, next to that backend, and nothing from it comes into this repo (no customer data).
  What the test shows about the CLI, the skills or the schema goes into issues or fixes here,
  in neutral words, before 0.1.0 is published.
  First run (2026-12-31, a Python/FastAPI + Celery backend, packed CLI 0.1.0): one process of
  30 steps / 45 anchors and an inventory of 73 flows / 42 entities pass `check` and `--stamp`;
  `view` serves them. What it showed:
  - **F1: no way to start a model.** No `shikumi init`; `add-process` assumes `project.json`
    exists. A new user must hand-write `project.json`, `catalog.json`, `entities.json`.
  - **F2: nothing builds `inventory.json`** (the list of every flow). It was done by hand with a
    subagent; it wants its own skill (or a step in `add-process` for a model's first process).
  - **F3: the skill's field table is not the schema.** Branches need `id` and `to` (the table
    says label/condition), scenarios need `summary`, questions use `text`. Mark the required
    fields in the table, or give one complete minimal process.
  - **F4: an `error` step must lead somewhere** (`next` to an end); not said in the skill or
    `docs/ontology.md`.
  - **F5: "states as stored" is a trap with SQLAlchemy:** a plain `Enum(PyEnum)` column stores
    member *names* (`RECEIVED`), not values (`"received"`). Worth a line in the skill.
  - **F6: no parallel steps.** A Celery group (two stages at once) had to be drawn in sequence.
    Schema question, not urgent.
  - **F7: `project.json` → `glossary` takes markdown only;** a project with a JSON glossary
    can't use concepts.
  - **F8: `view` serves every `.json` in the model dir** (a stray draft file showed up in
    `files.json`). Minor.
- **T0: the first publish of 0.1.0**, by hand, following `RELEASING.md` ("The first release"),
  after the test. Needs the user's OK and their npm login (`npm whoami` = `bigromanov`, owner of
  the `shikumi-xyz` org, checked 2026-12-31). The plan agreed so far:
  1. On a branch `release/v0.1.0`: remove `"private": true` from the three `package.json`.
  2. `pnpm install && pnpm schema && pnpm type-check && pnpm test && pnpm build && pnpm smoke`.
  3. Publish core, viewer, cli in that order (`pnpm --filter <pkg> publish --access public`);
     npm asks for a 2FA code each time, so the user pastes it or runs them with `! <command>`.
  4. Check `npx @shikumi-xyz/cli@0.1.0 --version` in an empty directory, and
     `npm view @shikumi-xyz/viewer dependencies` names `@shikumi-xyz/core: 0.1.0`.
  5. The user links each package to `release.yml` on npmjs.com (trusted publishing).
  6. Tag `v0.1.0` on the published commit and push (needs the user's OK); that tag's release run
     fails at publish, as expected.
- **Correction:** the docs say a `0.0.1` placeholder of `@shikumi-xyz/cli` is on npm. On
  2026-12-31 `npm view` gave 404 for it and the org lists no packages. Fix `RELEASING.md` and
  this file in the release PR (if it was unpublished in the last 24 h, the name is blocked
  until then).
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
