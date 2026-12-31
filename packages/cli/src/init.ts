/**
 * `shikumi init`: start a model, or connect one that exists. A new model gets the three files
 * every model has (project.json, catalog.json, entities.json) with nothing in them but the
 * project and its repo, so the add-process skill can add the first process and the check passes
 * from the start. A directory that already holds a model keeps every file: init checks that its
 * repo and ref are there, points it at another checkout when --repo or --ref says so, and adds a
 * base file only when it is missing.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, relative, resolve } from "node:path";
import { Project } from "@shikumi-xyz/core/schema";
import { repoDir } from "@shikumi-xyz/core/settings";

export const INIT_USAGE =
  "shikumi init [<model dir>] [--repo <code repo>] [--ref <branch>] [--id <id>] [--name <name>]";

export class InitError extends Error {}

export interface InitOptions {
  /** The model directory; created when missing. */
  dir: string;
  /** The checkout of the code the model describes. Required for a new model. */
  repo?: string;
  /** The branch the model describes; for a new model, the repo's current branch when left out. */
  ref?: string;
  id?: string;
  name?: string;
}

export interface InitResult {
  /** True when the directory already held a model. */
  connected: boolean;
  id: string;
  /** The repo as written in project.json, and its ref. */
  repo: { path: string; ref: string };
  processes: number;
  /** Files written, created or changed. */
  created: string[];
  updated: string[];
}

const kebab = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const git = (repo: string, ...args: string[]) =>
  execFileSync("git", ["-C", repo, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();

/** The checkout's top folder, or an InitError. */
function repoTop(repo: string): string {
  try {
    return git(repo, "rev-parse", "--show-toplevel");
  } catch {
    throw new InitError(`not a git repository: ${repo}`);
  }
}

/** The repo's current branch, or an InitError when it is on none. */
function currentBranch(top: string): string {
  const ref = git(top, "rev-parse", "--abbrev-ref", "HEAD");
  if (ref === "HEAD") throw new InitError(`${top} is on no branch; pass --ref <branch>`);
  return ref;
}

function assertRef(top: string, ref: string) {
  try {
    git(top, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`);
  } catch {
    throw new InitError(`no ref ${ref} in ${top}`);
  }
}

/** project.json's repo.path: relative when the code sits beside the model (they travel together), else absolute. */
function repoPath(dir: string, top: string): string {
  const rel = relative(realpathSync(dir), realpathSync(top)) || ".";
  if (!rel.startsWith("../../")) return rel;
  const home = realpathSync(homedir());
  return top.startsWith(home + "/") ? "~" + top.slice(home.length) : top;
}

const BASE_FILES: Record<string, unknown> = {
  "catalog.json": { domains: [], actors: [], gates: [], rules: [], sources: [] },
  "entities.json": { entities: [] },
};

function writeJson(path: string, value: unknown) {
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

/** Start a model in `opts.dir`, or connect the one there. */
export function initModel(opts: InitOptions): InitResult {
  const dir = resolve(opts.dir);
  return existsSync(join(dir, "project.json")) ? connect(dir, opts) : create(dir, opts);
}

function create(dir: string, opts: InitOptions): InitResult {
  if (!opts.repo) throw new InitError(`no model in ${dir}: pass --repo <code repo> to start one`);
  const top = repoTop(resolve(opts.repo));
  const ref = opts.ref ?? currentBranch(top);
  assertRef(top, ref);
  const name = opts.name?.trim() || basename(top);
  const id = kebab(opts.id ?? name);
  if (!id) throw new InitError(`can't make an id from "${opts.id ?? name}"; pass --id`);

  mkdirSync(dir, { recursive: true });
  const repo = { path: repoPath(dir, top), ref };
  const files: Record<string, unknown> = {
    "project.json": { id, name, summary: `What ${name} does for its business, in one sentence.`, repo, processes: [] },
    ...BASE_FILES,
  };
  const created = Object.entries(files).map(([file, value]) => {
    writeJson(join(dir, file), value);
    return join(dir, file);
  });
  return { connected: false, id, repo, processes: 0, created, updated: [] };
}

function connect(dir: string, opts: InitOptions): InitResult {
  if (opts.id || opts.name) throw new InitError(`${dir} already holds a model: --id and --name only name a new one`);
  const file = join(dir, "project.json");
  let raw: Record<string, any>;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new InitError(`${file} is not JSON: ${(e as Error).message}`);
  }
  const parsed = Project.safeParse(raw);
  if (!parsed.success)
    throw new InitError(`${file} is not a valid project: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const project = parsed.data;

  // The checkout: the one named, else the model's own (which must still be there).
  const current = repoDir(dir, project.repo.path);
  const currentTop = existsSync(current) ? repoTop(current) : undefined;
  let top: string;
  if (opts.repo) top = repoTop(resolve(opts.repo));
  else if (currentTop) top = currentTop;
  else throw new InitError(`${project.repo.path} (from ${file}) is not there; pass --repo <code repo> to connect the model`);
  const ref = opts.ref ?? project.repo.ref;
  assertRef(top, ref);

  const updated: string[] = [];
  // The same checkout keeps the path as the model spells it.
  const same = currentTop !== undefined && realpathSync(currentTop) === realpathSync(top);
  const path = same ? project.repo.path : repoPath(dir, top);
  if (path !== project.repo.path || ref !== project.repo.ref) {
    // Edit the raw JSON, so fields this version doesn't know survive; verifiedAt stays, and
    // the check reports drift against it as usual.
    raw.repo = { ...raw.repo, path, ref };
    writeJson(file, raw);
    updated.push(file);
  }
  const created: string[] = [];
  for (const [name, value] of Object.entries(BASE_FILES))
    if (!existsSync(join(dir, name))) {
      writeJson(join(dir, name), value);
      created.push(join(dir, name));
    }
  return { connected: true, id: project.id, repo: { path, ref }, processes: project.processes.length, created, updated };
}

/** `init` arguments, or undefined for a usage error. */
export function parseInitArgs(argv: string[]): InitOptions | undefined {
  const opts: Partial<InitOptions> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const flag = ({ "--repo": "repo", "--ref": "ref", "--id": "id", "--name": "name" } as const)[a as "--repo"];
    if (flag) {
      const v = argv[++i];
      if (!v || v.startsWith("--") || opts[flag] !== undefined) return undefined;
      opts[flag] = v;
    } else if (a.startsWith("--")) return undefined;
    else positional.push(a);
  }
  if (positional.length > 1) return undefined;
  return { ...opts, dir: positional[0] ?? "." };
}
