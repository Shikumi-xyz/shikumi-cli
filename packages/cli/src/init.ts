/**
 * `shikumi init`: start a model. Writes the three files every model has (project.json,
 * catalog.json, entities.json) with nothing in them but the project and its repo, so the
 * add-process skill can add the first process and the check passes from the start.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative, resolve } from "node:path";

export const INIT_USAGE = "shikumi init [<model dir>] --repo <code repo> [--ref <branch>] [--id <id>] [--name <name>]";

export class InitError extends Error {}

export interface InitOptions {
  /** The model directory; created when missing. */
  dir: string;
  /** The checkout of the code the model describes. */
  repo: string;
  /** The branch the model describes; the repo's current branch when left out. */
  ref?: string;
  id?: string;
  name?: string;
}

const kebab = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const git = (repo: string, ...args: string[]) =>
  execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** Write a new model's files; returns their paths. Refuses a directory that already has a model. */
export function initModel(opts: InitOptions): string[] {
  const dir = resolve(opts.dir);
  const repo = resolve(opts.repo);
  if (existsSync(join(dir, "project.json"))) throw new InitError(`${dir} already holds a model (project.json)`);
  let top: string;
  try {
    top = git(repo, "rev-parse", "--show-toplevel");
  } catch {
    throw new InitError(`not a git repository: ${repo}`);
  }
  let ref = opts.ref;
  if (!ref) {
    ref = git(top, "rev-parse", "--abbrev-ref", "HEAD");
    if (ref === "HEAD") throw new InitError(`${top} is on no branch; pass --ref <branch>`);
  }
  try {
    git(top, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`);
  } catch {
    throw new InitError(`no ref ${ref} in ${top}`);
  }
  const name = opts.name?.trim() || basename(top);
  const id = kebab(opts.id ?? name);
  if (!id) throw new InitError(`can't make an id from "${opts.id ?? name}"; pass --id`);

  // Relative to the model when the code sits beside it (they travel together), else absolute.
  mkdirSync(dir, { recursive: true });
  const rel = relative(realpathSync(dir), realpathSync(top)) || ".";
  const home = realpathSync(homedir());
  const path = !rel.startsWith("../../") ? rel : top.startsWith(home + "/") ? "~" + top.slice(home.length) : top;
  const files: Record<string, unknown> = {
    "project.json": {
      id,
      name,
      summary: `What ${name} does for its business, in one sentence.`,
      repo: { path, ref },
      processes: [],
    },
    "catalog.json": { domains: [], actors: [], gates: [], rules: [], sources: [] },
    "entities.json": { entities: [] },
  };
  return Object.entries(files).map(([file, value]) => {
    const p = join(dir, file);
    writeFileSync(p, JSON.stringify(value, null, 2) + "\n");
    return p;
  });
}

/** `init` arguments, or undefined for a usage error. */
export function parseInitArgs(argv: string[]): InitOptions | undefined {
  const opts: Partial<InitOptions> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const flag = { "--repo": "repo", "--ref": "ref", "--id": "id", "--name": "name" }[a] as keyof InitOptions | undefined;
    if (flag) {
      const v = argv[++i];
      if (!v || v.startsWith("--") || opts[flag] !== undefined) return undefined;
      opts[flag] = v;
    } else if (a.startsWith("--")) return undefined;
    else positional.push(a);
  }
  if (positional.length > 1 || !opts.repo) return undefined;
  return { ...opts, dir: positional[0] ?? ".", repo: opts.repo };
}
