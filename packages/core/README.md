# @shikumi-xyz/core

The Shikumi engine: the ontology of a model in Zod (`./schema`, the only source), the check
(`./check`), the model registry and settings (`./models`, `./settings`), the sync client
(`./sync/*`), the GitHub issues sync (`./issues`) and the JSON Schema Zod generates
(`./schema.json`). The `shikumi` command (`@shikumi-xyz/cli`) is built on it.

```ts
import { Process } from "@shikumi-xyz/core/schema";
import { checkModel } from "@shikumi-xyz/core/check";

const report = checkModel("./shikumi"); // { ok, errors, warnings, … }
```

Node 20.11 or later; the check reads the modelled repo through `git`.
