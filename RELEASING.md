# Releasing

The three packages are released together under one version and one tag `v<version>`
(ADR-0008). 0.1.0 (2026-12-31) was the first, published by hand ("The first release" below);
from then on releases go through a tag.

## Every release

1. Set the same `version` in `packages/core`, `packages/viewer` and `packages/cli`
   `package.json`.
2. `pnpm install && pnpm schema && pnpm type-check && pnpm test && pnpm build && pnpm smoke`.
3. Commit (`Release v<version>`), then `git tag v<version> && git push origin main v<version>`.
4. `release.yml` checks the tag against the three versions, runs everything again and publishes
   core, viewer, cli in that order with npm trusted publishing. `pnpm --filter … publish` skips
   a version that is already on npm ("There are no new packages that should be published"), so
   if a run fails halfway, re-running it publishes only what is missing.
5. In the hosted service: bump `@shikumi-xyz/core` and `@shikumi-xyz/viewer` to the exact
   version, `pnpm install`, `pnpm schema`, test, commit.

## The first release (0.1.0)

Trusted publishing is set per package on npmjs.com, so a package must exist first. The first
publish is done by hand from a maintainer's machine:

1. Remove `"private": true` from the three `package.json` (it guarded against an accidental
   publish until then), through a PR: `pnpm publish` runs only on a clean `main` that matches
   `origin/main`.
2. `npm login` (an owner of the `shikumi-xyz` npm org, with 2FA).
3. `pnpm build && pnpm smoke`, then, in this order:
   ```bash
   pnpm --filter @shikumi-xyz/core publish --access public
   pnpm --filter @shikumi-xyz/viewer publish --access public
   pnpm --filter @shikumi-xyz/cli publish --access public
   ```
   pnpm swaps in `publishConfig.exports` and turns `workspace:*` into `0.1.0` in the tarballs.
4. Check: `npx @shikumi-xyz/cli@0.1.0 --version` in an empty directory, and
   `npm view @shikumi-xyz/viewer dependencies` names `@shikumi-xyz/core: 0.1.0`.
5. On npmjs.com, for each package: Settings → Trusted publishing → GitHub Actions,
   `Shikumi-xyz/shikumi-cli`, workflow `release.yml`. From then on, releases go through tags.
6. Tag `v0.1.0` on the published commit (`git tag v0.1.0 && git push origin v0.1.0`). Its
   release run passes without publishing anything: the three versions are already on npm, so
   each publish step says "There are no new packages that should be published".

npm provenance statements need a public repo: add `--provenance` (or `publishConfig.provenance`)
once the GitHub repo is public.
