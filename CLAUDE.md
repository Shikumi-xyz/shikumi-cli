# shikumi-cli — working rules

The Shikumi CLI, engine and viewer, published to npm as `@shikumi-xyz/cli`, `@shikumi-xyz/core`
and `@shikumi-xyz/viewer`. The hosted service (API, web app) lives elsewhere and consumes the
last two from npm. Read `README.md` and `docs/ontology.md` before changing the ontology.

## Key documents

| Document                         | What it holds                                                          |
| -------------------------------- | ---------------------------------------------------------------------- |
| `README.md`                      | What Shikumi is, the commands, the layout, developing                  |
| `docs/adr/`                      | Decisions with lasting impact ([index](docs/adr/README.md))            |
| `docs/ontology.md`               | The ontology, the check, the rules for a model                         |
| `RELEASING.md`                   | How a version is published, and the first publish                      |
| `packages/*/README.md`           | Each package's npm page                                                |

## How work goes

- **Only the CLI is worked on here.** A session in this repo changes this repo and nothing else:
  the packages, the skills, the docs. The hosted service is a separate, private repo with its own
  sessions: never edit, commit, push or open a PR there from here. When a change here needs a
  step in the service (a version bump after a release, a new schema copy), say so as a to-do for
  that repo's session.
- One branch per change, from the latest `main` (`<kind>/<slug>`, e.g. `feat/view-port-flag`),
  and a PR to `main`; CI (`ci.yml`) must pass. Merge when the user says so.
- A decision with lasting impact gets an ADR (next number in `docs/adr/README.md`), and code
  cites it only where the why isn't clear from the code: `// ADR-0007: 127.0.0.1 only.`
- **The session handoff is local.** `NEXT.md` (where things stand, open items, the first step)
  and `CLAUDE.local.md` (notes for one machine or account) are gitignored, never committed: the
  repo is public. Rewrite `NEXT.md` at the end of a session; it must stand alone. Work the public
  may see goes in GitHub issues.

## Rules

- **No customer data.** Never commit a business's model, its names, its data or examples from
  it, in files or commit messages. Use neutral examples (a web shop, orders). Tests build a
  throwaway web shop (`packages/core/src/fixture.ts`).
- **Zod is the only source of the ontology** (`packages/core/src/schema.ts`). After a change run
  `pnpm schema`: it writes `schema/`, `packages/core/schema.json` and the add-process skill's
  references. CI fails when they are stale. A schema change is a release, then a version bump in
  the service.
- **The CLI has no runtime dependencies**: `packages/cli` bundles core and zod with esbuild and
  ships the viewer app prebuilt. Keep it that way.
- **`shikumi view` binds to 127.0.0.1 only**, and serves nothing outside the viewer build and
  the model files.
- **The user config is the only settings file** (`~/.config/shikumi/config.json`, `0600`). The
  API key is read from stdin and never written into a model directory.
- **Apache-2.0.** `LICENSE` at the root is copied into each package (npm ships only the package
  folder's); keep the four identical.
- **One version for the three packages**, released together under one tag `v<version>`.
- **Commits** end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Don't push,
  tag or publish unless the user asks.

## Commands

```bash
pnpm shikumi <command>    # the CLI from source
pnpm test && pnpm type-check
pnpm build && pnpm smoke
pnpm schema
```
