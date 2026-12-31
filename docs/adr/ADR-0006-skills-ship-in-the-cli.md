# ADR-0006: The skills ship inside the CLI, and installing never overwrites someone else's

Status: accepted · 2026-12-31 · origin: the service's plan P7 D6, D7 and D16, before the split

## Context

The Claude Code skills that write models (`add-process`, `shikumi-sync`) call the CLI. If
they ship apart, their versions drift.

## Decision

- `skills/` at the repo root is their only source. The cli build copies them into the package;
  `shikumi skills install` copies them into `$CLAUDE_CONFIG_DIR/skills` (default
  `~/.claude/skills`), or `./.claude/skills` with `--project`. Other agents' folders:
  ADR-0009.
- Skills call `npx @shikumi-xyz/cli …`, never `npx shikumi` (another package's name), and read
  their references from their own folder (`reference/ontology.md`,
  `reference/shikumi.schema.json`, kept current by `pnpm schema`).
- An installed folder holds `.shikumi-version`. Install replaces such a folder (that's how users
  update) and refuses one without it unless `--force`; when one is refused, nothing is installed.

## Consequences

- Edits a user made to an installed skill are lost on reinstall; the command says what it
  replaced.
- A Claude Code plugin marketplace can be served from the same `skills/` once the repo is public.
