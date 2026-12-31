# Architecture decision records

Decisions with lasting impact. Numbers go up by one and are never reused; a reversed decision
keeps its record, marked `superseded by ADR-<nnnn>`. These start at the split from the hosted
service's repo (2026-12-31); their "origin" lines name where each was first decided.

**Next number: 0010**

| ADR                                             | Title                                                                    |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| [0001](ADR-0001-zod-is-the-ontology.md)         | Zod is the only source of the ontology                                   |
| [0002](ADR-0002-models-stay-on-the-machine.md)  | Models are made and checked on the user's machine; only the model leaves |
| [0003](ADR-0003-sync-push-and-watch.md)         | Sync is `shikumi push` and `shikumi watch`                               |
| [0004](ADR-0004-settings-in-the-user-config.md) | Settings live in one user config file                                    |
| [0005](ADR-0005-one-bundled-binary.md)          | One bundled binary, no runtime dependencies, no CLI framework            |
| [0006](ADR-0006-skills-ship-in-the-cli.md)      | The skills ship inside the CLI; installing never overwrites              |
| [0007](ADR-0007-one-viewer-two-hosts.md)        | One viewer, two hosts; `shikumi view` on 127.0.0.1                       |
| [0008](ADR-0008-packages-and-releases.md)       | Three packages, one version, released from a tag                         |
| [0009](ADR-0009-skills-for-several-agents.md)   | The skills install for several agents, each into its own folder          |

## Template: `ADR-<nnnn>-<slug>.md`

```markdown
# ADR-<nnnn>: <title>

Status: accepted · <date> · origin: <where it was decided>

## Context

## Decision

## Consequences
```
