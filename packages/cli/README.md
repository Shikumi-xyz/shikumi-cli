# @shikumi-xyz/cli

**See how your software really works.**

[Shikumi](https://github.com/Shikumi-xyz/shikumi-cli) keeps a map of what your business does:
its processes, the decisions inside them and the situations they handle. Your coding agent
writes it from the code, every step is anchored to the code that carries it out, and
`shikumi check` proves the map still matches.

![The checkout of a demo web shop in the Shikumi viewer: one lane per actor, a scenario highlighted, and the selected step's gate, entity write and code](https://raw.githubusercontent.com/Shikumi-xyz/shikumi-cli/main/docs/images/viewer-process.png)

This package is the `shikumi` command. It starts a model, installs the skills that let your
agent write it (Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI), checks it against the
code, shows it in a local viewer, and syncs it to the hosted app.

## Quick start

You need Node 20.11 or later, `git`, and a coding agent.

```bash
# beside your code repo ./shop:
npx @shikumi-xyz/cli init ./shikumi --repo ./shop         # start a model of ./shop
npx @shikumi-xyz/cli skills install --project ./shikumi   # the skills, for Claude Code
```

Then ask your agent, in `shikumi/`, to "model the checkout process". It reads the code, writes
the process, and runs the check until it passes. Then:

```bash
npx @shikumi-xyz/cli view ./shikumi     # http://127.0.0.1:5188/, reloads on every change
npx @shikumi-xyz/cli check ./shikumi    # does the model still match the code?
```

To try it without modelling anything first, clone the repo and open its demo web shop:
`npx @shikumi-xyz/cli view examples/web-shop/model`.

Write `npx @shikumi-xyz/cli`, not `npx shikumi`: that is another package's name. Installed
(`npm i -g @shikumi-xyz/cli`, or into a project) the command is `shikumi`.

## What the viewer shows

| | |
| --- | --- |
| ![A step's branches, gate and code](https://raw.githubusercontent.com/Shikumi-xyz/shikumi-cli/main/docs/images/viewer-step.png) | ![The Order entity's state machine](https://raw.githubusercontent.com/Shikumi-xyz/shikumi-cli/main/docs/images/viewer-entity.png) |
| **Processes**: one lane per actor, scenarios as paths, and each step's branches, gates, rules, data and code. | **Entities**: each table's states and the steps that move it between them. |
| ![The Order concept's lifecycle](https://raw.githubusercontent.com/Shikumi-xyz/shikumi-cli/main/docs/images/viewer-concept.png) | ![A finding with its evidence in code](https://raw.githubusercontent.com/Shikumi-xyz/shikumi-cli/main/docs/images/viewer-findings.png) |
| **Concepts**: what the business deals in, from your glossary, with lifecycles every write must follow. | **Findings**: contradictions and gaps found while modelling, with the evidence in code. |

## Commands

| Command | Does |
| --- | --- |
| `shikumi init [<dir>] [--repo <path>] [--ref <branch>]` | start a model of a code repo, or connect the one in `<dir>` |
| `shikumi skills install [--agent <names> \| --all] [--project [<dir>]]` | install the agent skills, for you or into a project |
| `shikumi check <model> [--branch <slug>] [--stamp] [--json]` | validate a model against the schema and the code |
| `shikumi view [<model>…] [--port <n>]` | the viewer on local models, on 127.0.0.1 only (5188, or the next free port) |
| `shikumi models [add <dir> \| remove <model>]` | the models registered on this machine |
| `shikumi issues <model> [<number>…]` | sync the GitHub issues the model tracks (needs `gh`) |
| `shikumi key set` · `shikumi whoami` | save the hosted app's API key (from stdin) · test it |
| `shikumi push <model>` · `shikumi watch <model>` | upload the model to the hosted app · after every passing change |

`shikumi help` lists every option. The CLI has no runtime dependencies.

## Learn more

- [The ontology](https://github.com/Shikumi-xyz/shikumi-cli/blob/main/docs/ontology.md):
  what a model is made of, what the check proves, the rules for writing one
- [The demo web shop](https://github.com/Shikumi-xyz/shikumi-cli/tree/main/examples/web-shop)
- [@shikumi-xyz/core](https://www.npmjs.com/package/@shikumi-xyz/core), the engine, and
  [@shikumi-xyz/viewer](https://www.npmjs.com/package/@shikumi-xyz/viewer), the viewer as React
  components

Apache-2.0.
