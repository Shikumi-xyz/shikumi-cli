# @shikumi-xyz/cli

The `shikumi` command: check a [Shikumi](https://github.com/Shikumi-xyz/shikumi-cli) model
against the code it describes, view it, sync it to the hosted app, and install the Claude Code
skills that write it.

```bash
npx @shikumi-xyz/cli skills install    # add-process and shikumi-sync, into ~/.claude/skills
npx @shikumi-xyz/cli check ./shikumi
npx @shikumi-xyz/cli view ./shikumi    # http://127.0.0.1:5188/
npx @shikumi-xyz/cli key set           # the hosted app's API key, pasted once
npx @shikumi-xyz/cli watch ./shikumi   # every passing change becomes a new version
```

Write `npx @shikumi-xyz/cli`, not `npx shikumi` (another package's name). Installed globally
(`npm i -g @shikumi-xyz/cli`) the command is `shikumi`; `shikumi help` lists every command.
Node 20.11 or later. `check` and `issues` need `git` (and `issues` needs `gh`).
