# ADR-0003: Sync is `shikumi push` and `shikumi watch`

Status: accepted · 2026-12-31 · origin: the service's ADR-0008, ADR-0009, ADR-0010 and plan P7 D3, before the split

## Context

The hosted copy of a model has to keep up with the folder on the machine without opening the web
app. A model being written is broken for minutes at a time.

## Decision

- **Push** sends the whole model folder (ADR-0002) to `POST /api/v1/push` with an org API key
  (`Authorization: Bearer shk_…`, `User-Agent: shikumi-cli/<version>`), as the next version
  of its project. The API finds the project by `project.json → id` in the key's org and makes it
  on the first push; a push identical to the latest version creates nothing.
- **The key can only push**: it reaches `/api/v1/push` and `/api/v1/push/whoami`, nothing
  else (`shikumi whoami` tests it). The CLI never needs to read from the API.
- **Push runs the check in process** (`checkModel`) and sends its summary
  `{ ok, errors, warnings }`; a failing check still pushes (`--no-check` sends none), and the
  hosted versions page shows it. A folder with a `.json` that doesn't parse is not sent.
- **Watch** pushes once, then 2 s after the last change, one push at a time (a change during a
  push queues one more), and only when the check passes.

## Consequences

- One key per machine syncs every model in an org; a leaked key can add versions, not read
  models.
- The JSON-line protocol of the earlier subprocess design is gone; `check --json` stays for
  scripts.
