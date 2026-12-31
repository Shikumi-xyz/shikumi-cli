# The Shikumi ontology

What a model is made of, what the check proves, and the rules for writing one. This page ships with
the `add-process` skill (`reference/ontology.md`); the JSON Schema next to it
(`reference/shikumi.schema.json`) is the exact shape of every file. Commands are written as the
published CLI runs them (`npx @shikumi-xyz/cli <command>`, or `shikumi <command>` once installed).

## The model

```
Domain ── Process ── Step (start | action | decision | wait | external | error | end)
                      ├─ Branch: condition → next step
                      ├─ Actor        (person, frontend, service, external, job)
                      ├─ Gate         (switch/flag that changes the step)
                      ├─ Rule         (invariant + why → Source: ADR, plan, memory, issue)
                      ├─ reads/writes Entity (with state change)
                      ├─ subprocess → another Process (drill-down)
                      └─ Anchors      (path + symbol, checked against the repo)
           └─ Scenario: a named situation = one path through the steps
```

Drill-down: domain → process flowchart → step → code.

## A model's files

`shikumi init <dir> --repo <code repo>` starts one: `project.json`, `catalog.json` and
`entities.json`, empty but for the project and its repo. On a directory that already holds a
model it connects it instead: every file is kept, the repo and ref are checked, `--repo` /
`--ref` point it at another checkout (a moved one, or a model shared from someone else's
machine), and a missing `catalog.json` or `entities.json` is added.

| File                          | What                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------- |
| `<model>/project.json`        | Repo path, ref, `verifiedAt`, list of processes                            |
| `<model>/catalog.json`        | Domains, actors, gates, rules, sources                                     |
| `<model>/entities.json`       | Entities and their states                                                  |
| `<model>/concepts.json`       | Business concepts named by the glossary: kind, relations, lifecycle        |
| `<model>/glossary.json`       | Generated (`shikumi check --stamp`) — each concept's glossary entry at the ref |
| `<model>/findings.json`       | Suspects for investigation: what looks wrong, about which elements, issues   |
| `<model>/issues.json`         | Generated (`shikumi issues`) — the tracked GitHub issues and what each touches  |
| `<model>/processes/<id>.json` | One process: steps, branches, scenarios, open questions                    |
| `<model>/inventory.json`      | Every flow and entity at outline depth: name, summary, where it starts     |
| `<model>/lines.json`          | Generated (`shikumi check --stamp`) — each anchor's line at `verifiedAt`      |

## The check

`shikumi check <project>` proves the model still matches the code: schema, every reference, every
scenario is a real path, every step reachable, and every anchor's file and symbol exist **at the
model's ref** (read through git, so the checkout's branch does not matter). `--stamp` records the
SHA it passed against; later runs list anchors whose files changed since, for re-reading.

`--stamp` also writes `lines.json`, so the viewers can show each anchor as `path:line` without
hand-kept line numbers drifting.

`inventory.json` lists everything the project has, modelled or not: each flow with its domain, actors
and entry points in the code, each entity with its table and status values. A process or entity
modelled in depth keeps its inventory id, and the check fails if a modelled process is missing
there. To model an outline flow, ask for it by its inventory id.

`confidence` (`confirmed` / `inferred` / `unknown`) marks what was read in the code versus deduced.
The check warns on everything below `confirmed`, and on every entity state no modelled write
reaches (a process not modelled yet, or a value the code never sets).

## Concepts

A process says what the business **does**; a concept says what it **deals in**. `concepts.json`
names each concept by its term in the project's glossary (`project.json` → `glossary`, read at
the ref): the glossary stays the truth for words and definitions, Shikumi adds the structure.

- **kind**: `party` (a company, a person), `role` (a part a party plays, with `roleOf`),
  `offering`, `commitment`, `document`, `money`, `control`.
- **relations**: `<concept> <verb> <to>`, with a cardinality and, when it does not always hold,
  `when` (e.g. "2nd market").
- **realisedBy**: the entities (modelled or inventory) that hold it. A concept is not a table:
  one concept may span several tables, and one table may hold several concepts.
- **lifecycle**: on one entity of `entities.json`, its initial states and allowed moves, anchored
  where the code defines them.

The check enforces it: a term missing from the glossary is a warning (propose it there); a
relation, role or entity that does not exist is an error; and **every modelled write to a
lifecycle's entity must be one of its moves** — a create writes an initial state, a guarded
write an allowed `from → to`, an unguarded `*` write a state some move reaches. Moves no modelled
step makes are listed: the flows still to model.

## Findings and issues

Modelling surfaces things that look wrong: two places in the code that disagree, a case nothing
handles, a move allowed but never made, a glossary that says otherwise. `findings.json` keeps
them as **suspects** — leads for a later, deeper investigation, not verdicts. Each one has a
kind (`contradiction`, `gap`, `dead`, `drift`, `schema`), a status (`suspected` →
`investigating` → `confirmed` / `dismissed` / `fixed`), a risk, the elements it is about as
refs (`concept:order`, `step:return-item/refund-by-hand`, `move:order/PLACED→CANCELLED`,
`glossary:Refund` …), the code that shows it, and the GitHub issues that report or relate to it.
The check fails on a ref that names nothing.

`shikumi issues <project> [<number>…] [--untrack <number>…]` (read-only, through the `gh` CLI) syncs
**specific** issues of `project.json` → `github` into `issues.json`, never the whole tracker: the
issues findings link, the ones already synced, and the numbers given (minus `--untrack`; a
finding's own links stay). For each it records what in the model it touches: an element is
touched when a PR that closes or mentions the issue (not a release into main, not a PR of more
than 60 files) changed a file the element is anchored in, or when the issue's text names that
file or the entity's table. Files anchored by more than 6 elements, or changed by more than 60
commits in the 6 months before the model's ref (a schema.prisma, a server's main.go — read from
the repo's own git log), say nothing about which element a change is about and are skipped as
hubs. A heuristic: a lead, not a fact.

## Branches

A branch is modelled as a layer on the base model, tied to its repo, branch and commits:
`<model>/branches/<slug>/branch.json` (schema `BranchModel`: branch, ref, merge base,
head, the commits since the merge base, and each change with the commits that made it) plus a
full copy of only the model files the branch changes. A file not copied is the base's.

- `shikumi check <project> --branch <slug>` checks the base with the layer over it, reads every
  anchor at the branch's ref, and checks that each change names a real process, step and commit.
  `--stamp` writes the branch's `verifiedAt` and its own `lines.json`; the base is untouched.
- The viewer's branch picker (top bar; `shikumi view`, or the hosted app) switches between the
  base and each analysed branch. On a branch, it diffs every process against the base: changed and new steps are badged on the
  chart and in the navigator, the process panel lists the changes with their commits, and the
  **Changes** tab shows the branch's summary, every flow change and the commit timeline.
- A branch analysis maps the branch's changed files to the model's anchors, updates the
  affected flows in the branch layer, then checks and stamps it. No skill for it ships yet.

## Rules for a model

- Every step but an `end` goes on (`next` or `branches`), an `error` step too: to an `end`, or
  to the step that recovers. A `decision` has at least two branches and no `next`.
- Model the business first, then anchor it. A step without an anchor is allowed (a warning), an
  anchor without a step is not.
- Never write a credential value, a real person's data or a card number into a model.
- One process per file; expand by adding processes and linking them with `subprocess`. Each end
  step of a called process names, in `returns`, the caller's step where the flow goes on; the check
  proves it is reachable after the calling step.
- Writes say what they change: `from` → `to` with the real `from` (omitted only for a create,
  `"*"` for an unguarded update; several guarded sources are several writes), or `fields`.
- Add a process with the `add-process` skill (`npx @shikumi-xyz/cli skills install`).
