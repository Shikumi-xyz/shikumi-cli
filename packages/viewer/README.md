# @shikumi-xyz/viewer

The model viewer of [Shikumi](https://github.com/Shikumi-xyz/shikumi-cli), as React components.
It's what `shikumi view` serves locally and what the hosted app shows: processes as flowcharts,
entities as state machines, concepts, findings and the catalogue of a model.

![A process in the viewer: one lane per actor, a scenario highlighted, and the selected step's gate, entity write and code](https://raw.githubusercontent.com/Shikumi-xyz/shikumi-cli/main/docs/images/viewer-process.png)

```bash
npm i @shikumi-xyz/viewer react react-dom
```

```tsx
import { App, setModelFiles } from "@shikumi-xyz/viewer";
import "@shikumi-xyz/viewer/style.css";

setModelFiles(files); // { "<project id>/<path in the model>": parsed JSON, … }
root.render(<App key={version} />); // a new key after new files
```

It draws with React Flow, laid out with elkjs. Every model file is parsed through the Zod
ontology of [`@shikumi-xyz/core`](https://www.npmjs.com/package/@shikumi-xyz/core), so the
viewer sees the same defaults as the check. React 19 is a peer dependency.

## What it shows

- **Navigator** (left pane) — every flow by domain, or every entity by DB schema, from
  `inventory.json` and the modelled files: a filled dot is modelled, a hollow one an outline.
  A sub-process sits under the process that calls it. Filter box and a coverage bar on top.
- **Processes** — the flowchart, one lane per actor (catalog order), a shape per step kind. ELK
  orders the steps top to bottom; lanes are placed by the viewer (ELK has no swimlanes). Above it,
  a breadcrumb (domain, then each calling process) and the scenarios as chips: pick one to number
  and highlight its path and dim the rest. Click a step for the inspector: summary, details
  (markdown), branches with conditions, gates (with risk), rules (with sources), entity
  reads/writes and state changes, anchors as `path:line` (click to copy). Double-click a step with
  a modelled `subprocess` to drill down. The wheel or trackpad scrolls the chart (pinch or
  Ctrl+wheel zooms); once the lane headers scroll away they stay pinned to the top.
- **Outline pages** — a flow or entity known only from the inventory: summary, who takes part,
  where it starts in the code, modelled steps in the same files, and the request that models it.
- **Catalogue** — totals, one card per domain with its coverage, and a filterable table of flows
  or entities.
- **Entities** — each entity's state machine: states as nodes, transitions from every step write
  that names `to`. A write without `from` is a create (drawn from the start dot); `from: "*"` is an
  update with no state guard (drawn from an "any state" node); a write with `fields` and no `to`
  changes columns, not the state.
- **Concepts** (when `concepts.json` exists) — the concept map, one row per kind, relations as
  edges (verb on hover; a role's party dashed). A concept's page shows its lifecycle as a state
  chart: every allowed move, solid when a modelled step makes it and dashed when none does; click
  a move for the steps behind it. Without a lifecycle, it shows the concept's neighbourhood with
  each verb. The inspector holds the glossary's definition (`glossary.json`), relations both
  ways, and the entities that hold it.
- **Findings** (when `findings.json` or `issues.json` exists) — every suspect by status, its
  statement, the elements it is about (each opens in the model), the code evidence, its linked
  issues and the other issues touching the same elements. **Issues** lists the tracked issues
  (never the whole tracker), filterable by element, with the elements most touched by open issues on top. A concept's
  inspector shows its findings and open issues; a selected lifecycle move shows its suspects.
- Anything below `confirmed` is dashed and badged (amber `inferred`, red `unknown`), and listed in
  the process overview.
- The view lives in the URL hash (`#scenario=…&step=…`), so it can be linked.
