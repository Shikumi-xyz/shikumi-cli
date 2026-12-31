# ADR-0004: Settings live in one user config file

Status: accepted · 2026-12-31 · origin: the service's plan P7 D4 and D12, before the split

## Context

The CLI needs the list of registered models and the sync key, wherever it runs. A model's own
directory is usually committed, so nothing secret can go there.

## Decision

- `$XDG_CONFIG_HOME/shikumi/config.json` (default `~/.config/shikumi/config.json`):
  `{ "models": ["~/Code/acme/shikumi"], "sync": { "apiUrl", "apiKey" } }`. `SHIKUMI_MODELS`
  (colon-separated), `SHIKUMI_API_KEY` and `SHIKUMI_API_URL` override it; the URL defaults to
  `https://api.shikumi.xyz`.
- Functions take a list of sources (tests pass several); each top-level field comes whole from
  the first that sets it, so a key is never paired with another file's URL.
- `shikumi key set` reads the key from stdin (never argv: shell history), tests it with whoami
  unless `--no-verify`, and writes the file `0600` in a `0700` directory, through a temp
  file. `shikumi models add/remove` edit `models` and keep the other fields.
- Nothing is read from or written to a model's directory. There is no checkout-local settings
  file: contributors use what users use.

## Consequences

- `<project>` arguments work by id once registered; a path always works without registering.
