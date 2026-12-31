# Shikumi 仕組み — the CLI, the engine and the viewer

_Shikumi_: how a thing is put together and how it works.

A Shikumi model describes **what a business does**: its processes, the decisions inside them and
the situations they must handle. Every element is anchored to the code that carries it out. Code
is the evidence, not the subject: imports, packages and file trees are never modelled.

This repo holds what runs on your machine:

| Package                                     | What                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| [`@shikumi-xyz/cli`](packages/cli)          | The `shikumi` command: check, view, sync, and the Claude Code skills       |
| [`@shikumi-xyz/core`](packages/core)        | The ontology (Zod), the check, the model registry, the sync client         |
| [`@shikumi-xyz/viewer`](packages/viewer)    | The model viewer, as React components                                      |

A model lives in its own repo, usually next to the code it describes, never in this one.

## Quick start

```bash
# beside your code repo ../shop:
npx @shikumi-xyz/cli init shikumi --repo shop          # a model of shop's current branch
npx @shikumi-xyz/cli skills install --project shikumi  # the skills, for Claude Code
# in your agent, in shikumi/: "model the checkout process"
npx @shikumi-xyz/cli check shikumi     # the model still matches the code?
npx @shikumi-xyz/cli view shikumi      # look at it: http://127.0.0.1:5188/
```

Always write `npx @shikumi-xyz/cli`, not `npx shikumi`: the unscoped name belongs to another
package. Once installed (`npm i -g @shikumi-xyz/cli`), the command is `shikumi`.

| Command                                   | Does                                                                |
| ----------------------------------------- | ------------------------------------------------------------------- |
| `shikumi init [<dir>] [--repo <path>] [--ref <branch>]` | start a model of a code repo, or connect the one in `<dir>` |
| `shikumi check <model> [--branch <slug>] [--stamp] [--json]` | validate a model against the schema and the code |
| `shikumi view [<model>…] [--port <n>]`    | the viewer on local models, reloaded on every change (5188, or the next free port) |
| `shikumi models [add <dir> \| remove <model>]` | the models registered on this machine                          |
| `shikumi issues <model> [<number>…]`      | sync the GitHub issues the model tracks (needs `gh`)                |
| `shikumi push <model> [--no-check]`       | upload the model to the hosted Shikumi app as its next version      |
| `shikumi watch <model>`                   | push again after each change whose check passes                     |
| `shikumi key set` · `shikumi whoami`      | save the hosted app's API key (from stdin) · test it                |
| `shikumi skills install [--agent <names> \| --all] [--project [<dir>]]` | install the skills for an agent, globally or into a project |

Skills go where each agent looks for them ([ADR-0009](docs/adr/ADR-0009-skills-for-several-agents.md)):
`claude` (the default) `.claude/skills`, `agents` or `codex` `.agents/skills` (the shared folder
Cursor, Copilot and Gemini CLI read too), `cursor` `.cursor/skills`, `copilot` `.github/skills`
(`~/.copilot/skills` for the user), `gemini` `.gemini/skills`.

`<model>` is a model directory (`.` works inside one) or the id of a registered model.
Settings live in `~/.config/shikumi/config.json`; `SHIKUMI_MODELS`, `SHIKUMI_API_KEY` and
`SHIKUMI_API_URL` override it.

What a model is made of, what the check proves and the rules for writing one:
[`docs/ontology.md`](docs/ontology.md). The JSON Schema of every model file is
[`schema/shikumi.schema.json`](schema/shikumi.schema.json).

## Layout

```
packages/core/     @shikumi-xyz/core: src/schema.ts is the only source of the ontology
packages/viewer/   @shikumi-xyz/viewer
packages/cli/      @shikumi-xyz/cli: src/ the commands, viewer-app/ what `shikumi view` serves
skills/            the Claude Code skills the CLI installs
docs/ontology.md   the ontology (copied into the add-process skill)
schema/            the generated JSON Schema
```

## Developing

```bash
pnpm install
pnpm shikumi <command>     # the CLI from source
pnpm test                  # core and cli tests (node:test)
pnpm type-check
pnpm build                 # core and viewer to dist/, the cli bundle and its viewer app
pnpm smoke                 # pack the cli, install it outside the repo, run it
pnpm schema                # after a change to packages/core/src/schema.ts
```

The hosted app (sign-in, teams, model versions) is a separate service that uses
`@shikumi-xyz/core` and `@shikumi-xyz/viewer` from npm.

## Licence

[Apache-2.0](LICENSE).
