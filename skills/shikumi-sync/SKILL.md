---
name: shikumi-sync
description: Keep a Shikumi model synced to the hosted app — check the API key (`npx @shikumi-xyz/cli whoami`), help the user save one with `npx @shikumi-xyz/cli key set` if missing, push the model once, then run `npx @shikumi-xyz/cli watch <model>` in the background so every passing change becomes a new version. Use for "sync <project>", "push the model", "keep the model up to date online", "set up shikumi sync", or when a push says there is no API key.
---

# Sync a Shikumi model to the hosted app

`push` sends a model folder to Shikumi as the next version of its project (found, or made on the
first push, by `project.json → id` in the key's org). `watch` does it on every change whose check
passes. Commands go through the Shikumi CLI: `npx @shikumi-xyz/cli <command>` (or
`shikumi <command>` when it is installed). Never `npx shikumi`: that is someone else's package name.

## 1. Which model

`<model>` below is the model's directory: the one the user named, the current directory if it
holds `project.json`, or one of `npx @shikumi-xyz/cli models` (registered models, `<id>\t<dir>`).
Ask if it is unclear. A registered id works too.

## 2. The key

```bash
npx @shikumi-xyz/cli whoami
```

- It prints the API URL, org and key: go on. Tell the user which org the model will land in.
- **No key**, or the key was refused: the user makes one in the web app (account menu → **API
  keys** → New key; org admins and owners only), then saves it with

  ```bash
  npx @shikumi-xyz/cli key set
  ```

  It reads the key from stdin (hidden), checks it against the API and saves it to the user config
  (`~/.config/shikumi/config.json`, mode 0600). The user should run it in their own terminal
  (in Claude Code: `! npx @shikumi-xyz/cli key set`), so the key never passes through you. If they
  paste the key to you anyway, pipe it in: `printf '%s' '<key>' | npx @shikumi-xyz/cli key set`.
  Add `--api-url <url>` for an API other than `https://api.shikumi.xyz`.
  `SHIKUMI_API_KEY` / `SHIKUMI_API_URL` in the environment override the saved values.

  **Never** write the key into a model's directory, a committed file, a commit message or a log
  you print.

Run `whoami` again until it passes.

## 3. Push once

```bash
npx @shikumi-xyz/cli push <model>
```

It runs the check, sends the folder and prints `v<n> · <project> · check … · <url>` or
`no changes (v<n>)`. A failing check still pushes, and the versions page shows it as failed: say
so, and offer to fix the errors first. A 422 lists files the server refused: fix them, then push
again.

## 4. Watch in the background

Start `npx @shikumi-xyz/cli watch <model>` as a background command (Bash with
`run_in_background`), so it outlives this turn. It pushes once, then 2 s after each change to a
`.json` in the model. It skips a change whose check fails and logs one line per attempt.

Tell the user:

- it's running, with the link from the push;
- it stops when this session ends, or when they ask you to stop it (stop the background task) —
  or Ctrl-C if they run it in a terminal of their own;
- while it runs, `add-process` needs no push of its own.

## 5. Report

The org, the project and version pushed, the link, and whether the watch is running.
