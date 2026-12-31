# @shikumi-xyz/core

The engine behind [Shikumi](https://github.com/Shikumi-xyz/shikumi-cli), which keeps a map of what
a business does, anchored to its code and checked against it. Use it to read, validate or check
Shikumi models from your own tools. To model a codebase, use the CLI,
[`@shikumi-xyz/cli`](https://www.npmjs.com/package/@shikumi-xyz/cli), which is built on this
package.

```bash
npm i @shikumi-xyz/core
```

```ts
import { Process } from "@shikumi-xyz/core/schema";
import { checkModel } from "@shikumi-xyz/core/check";

const process = Process.parse(json); // a processes/<id>.json file, with its defaults
const report = checkModel("./shikumi"); // { ok, errors, warnings, … }
```

| Export | What |
| --- | --- |
| `./schema` | the ontology in Zod: project, catalog, entities, concepts, findings, processes, inventory, branches. The only source of every model file's shape |
| `./schema.json` | the JSON Schema generated from it |
| `./check` | the check: schema, references, scenario paths, reachability, lifecycles, and every anchor's file and symbol at the model's ref (through `git`) |
| `./models`, `./settings` | the models registered on the machine, and the user config |
| `./issues` | the GitHub issues a model tracks, and what in it each one touches (through `gh`) |
| `./sync/*` | the client for the hosted app: push and watch |

What a model is made of and what the check proves:
[the ontology](https://github.com/Shikumi-xyz/shikumi-cli/blob/main/docs/ontology.md).

Node 20.11 or later. Apache-2.0.
