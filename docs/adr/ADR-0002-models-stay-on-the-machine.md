# ADR-0002: Models are made and checked on the user's machine; only the model leaves it

Status: accepted · 2026-12-31 · origin: the service's ADR-0005 and ADR-0006, before the split

## Context

A model is written by Claude Code skills that read the code, and the check proves it against the
code at the model's git ref. Source code is a customer's most sensitive asset; the hosted app
needs the model, not the code.

## Decision

- Writing and checking happen locally: the skills, `shikumi check` (which reads the modelled
  repo through `git show <ref>:<path>`, read-only) and `shikumi view`.
- `shikumi push` sends the model folder's `.json` files and the check's summary, nothing else:
  dot-directories and `node_modules` are skipped, and no source file is ever read into a push.
  The API keeps the files whose path belongs to a model and lists the rest as ignored.

## Consequences

- A model still names paths and symbols and paraphrases logic: it is sensitive, and `shikumi
  view` serves it on 127.0.0.1 only (ADR-0007).
- The hosted app can't re-run the check; the summary that travels with a push is the local one.
