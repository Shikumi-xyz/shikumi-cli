# ADR-0007: One viewer, two hosts; `shikumi view` serves it on 127.0.0.1

Status: accepted · 2026-12-31 · origin: the service's plan P7 D13 and D14, before the split

## Context

The viewer is needed on the machine (`shikumi view`) and in the hosted app. Two copies would
drift; running Vite at runtime would add a heavy dependency (ADR-0005).

## Decision

- `@shikumi-xyz/viewer` is the only viewer. A host gives it files with `setModelFiles`
  (`"<project id>/<path in the model>" → parsed JSON`) and renders `<App key={…}>`, remounting
  on new files. It reads nothing else. The hosted app wraps it in its own pages.
- `shikumi view` is a `node:http` server bound to **127.0.0.1 only** (default port 5188),
  serving the prebuilt app (`dist/viewer/`), `GET /files.json` (read on each request) and
  `GET /events` (server-sent `reload` after a model `.json` changes). Any path that resolves
  outside the app build is a 404.

## Consequences

- A viewer change is released in this repo and reaches the hosted app on its next version bump.
- Binding to all interfaces would expose a private repo's paths to the network: keep 127.0.0.1.
