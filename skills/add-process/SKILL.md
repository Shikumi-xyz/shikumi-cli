---
name: add-process
description: Add one business process to a Shikumi model — read the modelled codebase, write <model>/processes/<id>.json against the bundled JSON Schema, extend the shared catalog and entities, run `npx @shikumi-xyz/cli check <model>` until it passes, push it when sync is set up, and report open questions. Use when asked to "model <process>", "add a process", "drill down into <step>", or to fill in a `subprocess` the check reports as "not modelled yet".
---

# Add a process to a Shikumi model

A process is **what the business does**, step by step, with each step anchored to the code that
does it. Code is the evidence, not the subject: never model imports, packages, files or classes
for their own sake.

Commands go through the Shikumi CLI: `npx @shikumi-xyz/cli <command>` (or `shikumi <command>`
when it is installed). Never `npx shikumi`: that is someone else's package name. This skill's own
folder holds `reference/ontology.md` (what a model is made of, what the check proves, the rules)
and `reference/shikumi.schema.json` (the exact shape of every file).

## 0. Ground rules

- **The modelled repo is read-only.** Read it only through git at the model's ref:
  `git -C <repo.path> show <repo.ref>:<path>` (and `git grep <pattern> <repo.ref> -- <dir>`). Never
  check out, fetch, edit or build in it. Its working tree may be on another branch; the ref is the
  truth, and it is what the check reads. In zsh, write the ref literally or as `"${REF}:path"`:
  `$REF:apps/…` is read as the `:a` modifier and mangles the path.
- **No secrets, no real people.** Never copy a credential value, a real person's data or a card
  number into a model — not even from a test fixture.
- **Confidence is honest.** `confirmed` = you read the line in the code at the ref. `inferred` =
  deduced (a comment, a doc, a name, a neighbouring code path). `unknown` = a known gap. Anything
  not read in code is `inferred` at best. Confidence defaults to `confirmed`, so set it explicitly
  on everything else — steps, gates, rules, entities.

## 1. Scope it

1. Find the model's directory, `<model>` below: the one the user named, the current directory if
   it holds `project.json`, or one of `npx @shikumi-xyz/cli models` (registered models,
   `<id>\t<dir>`). Ask if it is unclear. **No model yet?** Start one beside the code:
   `npx @shikumi-xyz/cli init <model dir> --repo <code repo> [--ref <branch>]` (asks nothing;
   the branch defaults to the repo's current one, so name the one the model should describe),
   then write `project.json` → `summary` in one sentence. A model whose `repo.path` is not on
   this machine (moved, or shared): `npx @shikumi-xyz/cli init <model> --repo <code repo>`
   connects it, keeping every file. Always pass the directory to the CLI; it works whether or
   not the model is registered. Read `reference/ontology.md` and `reference/shikumi.schema.json`
   from this skill's folder, then the model: `<model>/project.json`, `catalog.json`,
   `entities.json`, and the process that links to this one (a step whose
   `subprocess` names it). That parent step fixes the boundary: the new process starts where the
   parent hands over and ends with the outcomes the parent's next step distinguishes.
2. Pick the id: the parent's `subprocess` value if there is one, else a kebab-case business name
   (`order-fulfilment`, not `warehouse-adapter`).
3. Write down, before reading code: trigger, start, the outcomes (each will be an `end` step or a
   hand-back), and the actors. Keep it to what a business person would recognise.

## 2. Read the code

Follow the real call path at the ref, entry point to the last external call and back. For each
hop note: the function or handler (`path` + `symbol`), every branch that changes the business
outcome, every switch read (env, admin flag, toggle), every entity row written and its state
change, and every error class that changes what happens next.

- Read the code, not the comments' claims about other files: a comment is a lead to verify.
- Do not model a branch the business never sees (logging, retries inside one call, DTO mapping),
  unless it changes the outcome — e.g. "failed before the request left" vs "may have reached the
  provider" is a business distinction; "JSON decode failed" usually folds into one of those.
- A wide search across many files can go to a read-only subagent; keep the decisions yourself.

## 3. Write the model

**Catalog and entities are shared.** Reuse existing actors, gates, rules, sources and entities;
add new ones only when none fits, in `catalog.json` / `entities.json`. Never rename or delete an
existing id another process uses. Extend an entity's `states` only with values read in code.

**`<model>/processes/<id>.json`**, with the same `"$schema"` as the model's other process files
(it is for editors only; leave it out when they have none):

| Field         | How                                                                                                                                                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| process       | Required: `id`, `name`, `domain` (a catalog domain), `summary`, `trigger`, `start` (the start step's id), `steps`.                                                                                                                                              |
| steps         | 8–30, each `{id, name, kind, actor, summary}`. Kinds: `start`, `action`, `decision` (≥ 2 branches, no `next`), `wait` (a person or time), `external` (a third-party call), `error`, `end`. Every step but an `end` goes on, by `next` or `branches`: an `error` too, to an `end` (or a recovery step). |
| actor         | Who does the step — a lane in the viewer. A step calling a third party belongs to the third party's actor when the third party does the work.                                                                                                                   |
| summary       | One sentence a business person understands. Mechanics go in `details` (markdown).                                                                                                                                                                               |
| branches      | `{id, label, to, condition?}`: `label` = short edge text, `to` = the next step's id, `condition` = as written in code (codes, constants, predicates).                                                                                                          |
| gates / rules | Ids from the catalog. Add the switch that changes the step, and the invariant it keeps.                                                                                                                                                                         |
| reads/writes  | `{entity, from?, to?, fields?}`, states **as stored**: read the column's type, not just the enum (SQLAlchemy's `Enum(MyEnum)` stores member names, `RECEIVED`, unless `values_callable` is set; then the values, `"received"`). Read the real `from` in code: omit it only for a create, `"*"` for an update with no state guard; several guarded sources are several writes. A write that changes columns but not the state names `fields`. |
| anchors       | `path` + `symbol` + `kind`; `endpoint` for a handler. The symbol must appear in the file at the ref. Prefer the narrowest symbol; `kind: "file"` only when nothing narrower fits. No `line` — `--stamp` computes it.                                            |
| subprocess    | On a step that deserves its own process; the check warns until it exists.                                                                                                                                                                                       |
| returns       | On each end step of a process another one calls: the caller's step where the flow goes on (reachable after the calling step). Write it when you add a subprocess, and when a parent gains a new outcome.                                                        |
| scenarios     | `{id, name, summary, path, outcome}`. 3–8 named situations, each a real path (every pair joined by `next` or a branch), covering every `end` and the riskiest branches (money taken, real booking). `outcome`: success / failure / compensated / pending.                                             |
| questions     | `{id, text, about?}`: everything you could not settle; `about` names the step/gate/rule/entity ids.                                                                                                                                                            |

The smallest process the check accepts, to start from (`reference/shikumi.schema.json` →
`Process` has every field):

```json
{
  "id": "place-order",
  "name": "Place an order",
  "domain": "sales",
  "summary": "A customer buys what is in the cart.",
  "trigger": "The customer presses Buy",
  "start": "buy",
  "steps": [
    { "id": "buy", "name": "Buy", "kind": "start", "actor": "customer", "summary": "Presses Buy", "next": "in-stock" },
    {
      "id": "in-stock", "name": "In stock?", "kind": "decision", "actor": "shop", "summary": "Checks the stock",
      "branches": [
        { "id": "yes", "label": "in stock", "condition": "stock >= qty", "to": "placed" },
        { "id": "no", "label": "sold out", "condition": "stock < qty", "to": "sold-out" }
      ],
      "anchors": [{ "path": "src/orders.ts", "symbol": "createOrder", "kind": "function" }]
    },
    { "id": "sold-out", "name": "Sold out", "kind": "error", "actor": "shop", "summary": "Says it is sold out", "next": "not-placed" },
    { "id": "not-placed", "name": "Not placed", "kind": "end", "actor": "shop", "summary": "Nothing is stored" },
    { "id": "placed", "name": "Placed", "kind": "end", "actor": "shop", "summary": "The order exists", "writes": [{ "entity": "order", "to": "PLACED" }] }
  ],
  "scenarios": [
    { "id": "happy", "name": "Bought", "summary": "In stock, order placed", "path": ["buy", "in-stock", "placed"], "outcome": "success" },
    { "id": "sold-out", "name": "Sold out", "summary": "Nothing placed", "path": ["buy", "in-stock", "sold-out", "not-placed"], "outcome": "failure" }
  ],
  "questions": [{ "id": "reserve", "text": "Is stock reserved before payment?", "about": ["in-stock"] }]
}
```

Then add the id to `project.json` → `processes`. If `inventory.json` already lists the flow, use
its id and keep its entry (refresh its summary and `entry` anchors if the code says otherwise); if
not, add an entry for it.

**Keep diffs small in shared files.** Edit `catalog.json` and `entities.json` as text (the Edit
tool, or appending before the closing `]`), never by loading and re-dumping them: a re-dump
reformats every existing entry. `project.json` keeps the shape `--stamp` writes
(`JSON.stringify(…, null, 2)`). Process files are prettier-formatted: when a script writes one, write it
**compact** (no indent) and run `npx -y prettier@3 --write <file>` — prettier keeps an object
expanded if it was multi-line in its input, so an indented dump turns every one-line
`{ "entity": "order" }` into five lines. Check `git diff --stat` shows only your additions.

## 4. Check

```bash
npx @shikumi-xyz/cli check <model>           # until 0 errors
npx @shikumi-xyz/cli check <model> --stamp   # only after it passes: writes verifiedAt and lines.json
```

Fix every error. Read every warning: "no code anchor" and "confidence …" are expected for what is
honestly inferred; "changed since verifiedAt" means re-read that file before stamping. Do not
stamp just to silence drift warnings for processes you did not re-read — say so instead.

Look at it in a viewer: `npx @shikumi-xyz/cli view <model dir>` (it prints a local URL), or the
pushed version in the web app. Open the process and look at it: one lane per actor, no orphan steps, each scenario highlights a
sensible path.

### Push

When the check passes and sync is set up (`npx @shikumi-xyz/cli whoami` succeeds), push the model:

```bash
npx @shikumi-xyz/cli push <model>   # prints v<n> · … · <url>, or "no changes"
```

Skip it when a `watch` on this model is already running (it pushes on its own), or when `whoami`
finds no key: then mention that the `shikumi-sync` skill sets sync up.

## 5. Report

Reply with:

- the process: steps / scenarios / anchors counts, and what it covers and leaves out;
- what changed in the shared catalog and entities;
- the check result (errors, and the warnings that are not just `inferred` markers);
- the version pushed and its link, or why it wasn't pushed;
- **open questions** — the `questions` in the file, plus anything about the schema itself that the
  process strained (a shape the schema could not express). Propose schema changes; do not make
  them without the developer's OK, since every model and the viewer depend on the schema.
