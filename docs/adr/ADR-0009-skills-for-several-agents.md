# ADR-0009: The skills install for several agents, each into its own folder

Status: accepted · 2026-12-31 · origin: the first test on a real project, before 0.1.0

## Context

The skills are plain `SKILL.md` folders (the Agent Skills format). Claude Code is not the only
agent that reads them, but each agent looks in its own folders, and a project may want its own
copy rather than the user's. ADR-0006 installed for Claude Code only, into the user's folder or
`./.claude/skills`.

## Decision

- `shikumi skills install [--agent <name>[,<name>…] | --all] [--project [<dir>]] [--force]`.
  Claude Code stays the default; `--project` takes a directory (default `.`).
- The agents and their folders live in one table, `AGENTS` in `packages/cli/src/skills.ts`:

  | `--agent`           | Project          | User                                     |
  | ------------------- | ---------------- | ---------------------------------------- |
  | `claude`            | `.claude/skills` | `$CLAUDE_CONFIG_DIR/skills`, `~/.claude/skills` |
  | `agents` (`codex`)  | `.agents/skills` | `~/.agents/skills`                       |
  | `cursor`            | `.cursor/skills` | `~/.cursor/skills`                       |
  | `copilot`           | `.github/skills` | `~/.copilot/skills`                      |
  | `gemini`            | `.gemini/skills` | `~/.gemini/skills`                       |

  `.agents/skills` is the shared folder: Codex reads it, and Cursor, Copilot and Gemini CLI read
  it too, so `--agent agents` alone reaches most of them.
- The same copy goes to every agent; ADR-0006's marker rule holds in each folder, and a refused
  folder fails that agent only.

## Consequences

- The folders were taken from the agents' published conventions as of 2026-12; when one moves,
  the table changes in one place.
- The skills' text must stay agent-neutral: tools named by what they do, not by one agent's tool
  names.
