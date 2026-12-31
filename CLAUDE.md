# shikumi-cli — working rules

The Shikumi CLI, engine and viewer, published to npm as `@shikumi-xyz/cli`, `@shikumi-xyz/core`
and `@shikumi-xyz/viewer`. The hosted service (API, web app) lives elsewhere and consumes the
last two from npm. Read `README.md` and `docs/ontology.md` before changing the ontology.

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
