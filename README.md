# Shikumi 仕組み

**See how your software really works.**

A map of what your business does: its processes, the decisions inside them and the situations
they handle. Your coding agent writes it from the code, every step is anchored to the code that
carries it out, and a check proves the map still matches.

[![npm](https://img.shields.io/npm/v/@shikumi-xyz/cli?label=%40shikumi-xyz%2Fcli)](https://www.npmjs.com/package/@shikumi-xyz/cli)
[![CI](https://github.com/Shikumi-xyz/shikumi-cli/actions/workflows/ci.yml/badge.svg)](https://github.com/Shikumi-xyz/shikumi-cli/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

![The checkout of a demo web shop in the Shikumi viewer: one lane per actor, the "Paid at once" scenario highlighted, and the selected step's gate, entity write and code on the right](docs/images/viewer-process.png)

_Shikumi_ (仕組み) is Japanese for how a thing is put together and how it works.

## Why

Code shows how something is built, not what the business does with it. To see what happens when
a card is declined, a parcel comes back or a webhook arrives late, you'd normally read code
across a dozen files, or ask the one person who knows. Shikumi gives you a map you can look at
instead:

- **Business first.** Steps, decisions, actors, switches, rules and the states things go through.
  Imports, packages and file trees are never modelled.
- **Anchored to the code.** Every step links to the function, endpoint, table or job that does
  it, as `path:line`.
- **Checked, not trusted.** `shikumi check` proves every link still exists at the model's
  commit, that every scenario is a real path, and that every state change follows the lifecycle
  you declared. After a code change it lists what needs reading again.
- **Written by your agent.** Skills for Claude Code, Codex, Cursor, GitHub Copilot and Gemini
  CLI read the code and write the model. You ask for a process ("model the checkout") and review
  what comes back, including the questions it couldn't answer from the code.
- **It finds things.** Modelling turns up cases nothing handles and places where the code
  contradicts itself. They're kept as findings, each with its evidence in the code.

## Try the demo

The repo includes a small, made-up web shop and its model: checkout, card payment, fulfilment,
and returns and refunds.

```bash
git clone https://github.com/Shikumi-xyz/shikumi-cli && cd shikumi-cli
npx @shikumi-xyz/cli view examples/web-shop/model     # open http://127.0.0.1:5188/
npx @shikumi-xyz/cli check examples/web-shop/model    # the model still matches the code?
```

See [`examples/web-shop`](examples/web-shop) for what's in it.

## Model your own code

You need Node 20.11 or later, `git`, and a coding agent.

```bash
# beside your code repo ../shop:
npx @shikumi-xyz/cli init shikumi --repo shop          # a model of shop's current branch
npx @shikumi-xyz/cli skills install --project shikumi  # the skills, for Claude Code
```

Then, in your agent, in `shikumi/`:

> model the checkout process

The agent reads the code, writes `processes/checkout.json`, and runs the check until it passes.
Then look at it:

```bash
npx @shikumi-xyz/cli view shikumi      # http://127.0.0.1:5188/, reloads on every change
```

A model lives in its own folder or repo, usually next to the code it describes. It stays on your
machine unless you push it to the hosted app.

Always write `npx @shikumi-xyz/cli`, never `npx shikumi`: the unscoped name belongs to another
package. Installed (`npm i -g @shikumi-xyz/cli`, or into a project), the command is `shikumi`.

## What you see

| | |
| --- | --- |
| ![A process step's inspector: its branches with their conditions in code, the gate that decides them, and the code it runs](docs/images/viewer-step.png) | ![The Order entity's state machine: every state, which step moves it there, and the CANCELLED state no modelled step reaches](docs/images/viewer-entity.png) |
| **Processes.** A flowchart per process, one lane per actor. Pick a scenario to follow its path. Click a step for its branches, gates, rules, data and code. | **Entities.** Each table's state machine, built from the steps that write it. States nothing reaches stand out. |
| ![The Order concept's lifecycle: allowed moves, solid when a step makes them and dashed when none does, with its glossary definition and relations](docs/images/viewer-concept.png) | ![A finding: a late payment revives a cancelled order, a contradiction with money at risk, with the model elements it concerns and its evidence in code](docs/images/viewer-findings.png) |
| **Concepts.** What the business deals in, named by your glossary: relations, and lifecycles that every write must follow. | **Findings.** Suspects found while modelling: contradictions and gaps, the risk, the evidence in code, and the GitHub issues about them. |

The **Catalogue** lists every flow and entity in the code, modelled or not, with coverage per
domain:

![The catalogue: totals, coverage per domain, and a table of every flow with where it starts in the code](docs/images/viewer-catalogue.png)

## Commands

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

`<model>` is a model directory (`.` works inside one) or the id of a registered model.
Settings live in `~/.config/shikumi/config.json`; `SHIKUMI_MODELS`, `SHIKUMI_API_KEY` and
`SHIKUMI_API_URL` override it.

Skills go where each agent looks for them ([ADR-0009](docs/adr/ADR-0009-skills-for-several-agents.md)):
`claude` (the default) `.claude/skills`, `agents` or `codex` `.agents/skills` (the shared folder
Cursor, Copilot and Gemini CLI read too), `cursor` `.cursor/skills`, `copilot` `.github/skills`
(`~/.copilot/skills` for the user), `gemini` `.gemini/skills`.

## How a model is made

A model is a folder of JSON files: the project and its repo, a catalogue of domains, actors,
gates and rules, the entities and their states, and one file per process. What each holds, what
the check proves and the rules for writing one are in [`docs/ontology.md`](docs/ontology.md).
The exact shape of every file is the JSON Schema in
[`schema/shikumi.schema.json`](schema/shikumi.schema.json).

```
Domain ── Process ── Step (start | action | decision | wait | external | error | end)
                      ├─ Branch: condition → next step
                      ├─ Actor, Gate, Rule
                      ├─ reads/writes Entity (with state change)
                      ├─ subprocess → another Process (drill-down)
                      └─ Anchors (path + symbol, checked against the repo)
           └─ Scenario: a named situation = one path through the steps
```

## Packages

This repo holds what runs on your machine:

| Package                                     | What                                                                       |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| [`@shikumi-xyz/cli`](packages/cli)          | The `shikumi` command: check, view, sync, and the agent skills             |
| [`@shikumi-xyz/core`](packages/core)        | The ontology (Zod), the check, the model registry, the sync client         |
| [`@shikumi-xyz/viewer`](packages/viewer)    | The model viewer, as React components                                      |

The hosted app (sign-in, teams, model versions) is a separate service that uses
`@shikumi-xyz/core` and `@shikumi-xyz/viewer` from npm.

## Developing

```
packages/core/     @shikumi-xyz/core: src/schema.ts is the only source of the ontology
packages/viewer/   @shikumi-xyz/viewer
packages/cli/      @shikumi-xyz/cli: src/ the commands, viewer-app/ what `shikumi view` serves
skills/            the agent skills the CLI installs
examples/          the demo web shop and its model
docs/              the ontology, the ADRs, the README's screenshots
schema/            the generated JSON Schema
```

```bash
pnpm install
pnpm shikumi <command>     # the CLI from source
pnpm test                  # core and cli tests (node:test)
pnpm type-check
pnpm build                 # core and viewer to dist/, the cli bundle and its viewer app
pnpm smoke                 # pack the cli, install it outside the repo, run it
pnpm schema                # after a change to packages/core/src/schema.ts
```

Decisions with lasting impact are in [`docs/adr/`](docs/adr/README.md); releasing is in
[`RELEASING.md`](RELEASING.md).

## Licence

[Apache-2.0](LICENSE).
