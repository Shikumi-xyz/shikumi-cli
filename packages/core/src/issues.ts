/**
 * shikumi issues <project | model dir> [<number>…] [--untrack <number>…]
 *
 * Syncs SPECIFIC GitHub issues of the project (project.json → github, through the `gh` CLI,
 * read-only) into <model>/issues.json, with what in the model each one touches. Never
 * the whole tracker: the tracked issues are
 *  - every issue a finding links (findings.json → issues),
 *  - every issue already in issues.json (once synced, it stays synced),
 *  - the numbers given on the command line,
 * minus those given after --untrack (a finding's own links cannot be untracked).
 *
 * An issue touches a model element when:
 *  - pr:   a PR that closes or mentions it (not a release into main, not a PR of more than
 *          MAX_PR_FILES files) changed a file the element is anchored in; or
 *  - text: its title or body names such a file, or the table of an entity.
 *
 * Elements: processes (and inventory flows), entities (modelled and inventory), concepts (their
 * own and lifecycle anchors), gates and rules. Two kinds of file say nothing about which element
 * a change is about, so they are listed in hubFiles and skipped: one anchored by more than HUB
 * elements (a schema.prisma, a big service), and one changed by more than CHURN commits in the
 * CHURN_MONTHS before the model's ref (a server's main.go) — read from the repo's own git log.
 *
 * Heuristic by design: a lead for investigation, not a fact.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  Catalog,
  Concepts,
  Entities,
  Findings,
  Inventory,
  Process,
  Project,
  TrackedIssues,
  type TrackedIssue,
} from "./schema.ts";
import { resolveModel } from "./models.ts";
import { defaultSources, type Sources } from "./settings.ts";

const HUB = 6;
const MAX_PR_FILES = 60;
const CHURN = 60;
const CHURN_MONTHS = 6;
const BATCH = 25;

export const ISSUES_USAGE = "<project | model dir> [<number>…] [--untrack <number>…]";

class UsageError extends Error {}

/** `shikumi issues`: sync the tracked issues into <model>/issues.json. Returns the exit code. */
export function main(
  argv: string[],
  { usage = `shikumi issues ${ISSUES_USAGE}`, sources = defaultSources() }: { usage?: string; sources?: Sources } = {},
): number {
  try {
    return sync(argv, usage, sources);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    console.error(e.message);
    return 2;
  }
}

function sync(argv: string[], usage: string, sources: Sources): number {
  const [projectId, ...args] = argv;
  if (!projectId) throw new UsageError(`usage: ${usage}`);
  const at = args.indexOf("--untrack");
  const toNumbers = (xs: string[]) =>
    xs.map((x) => {
      const n = Number(x.replace(/^#/, ""));
      if (!Number.isInteger(n) || n <= 0) throw new UsageError(`not an issue number: ${x}`);
      return n;
    });
  const added = toNumbers(at < 0 ? args : args.slice(0, at));
  const untrack = new Set(toNumbers(at < 0 ? [] : args.slice(at + 1)));

  let dir: string;
  try {
    dir = resolveModel(projectId, sources).dir;
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  const read = (f: string) => JSON.parse(readFileSync(join(dir, f), "utf8"));
  const opt = (f: string) => (existsSync(join(dir, f)) ? read(f) : undefined);
  const project = Project.parse(read("project.json"));
  if (!project.github) throw new UsageError(`project.json has no github repo ("owner/name")`);
  const [owner, name] = project.github.split("/");
  const catalog = Catalog.parse(read("catalog.json"));
  const { entities } = Entities.parse(read("entities.json"));
  const processes = project.processes.map((id) => Process.parse(read(`processes/${id}.json`)));
  const inventory = Inventory.parse(opt("inventory.json") ?? { flows: [], entities: [] });
  const { concepts } = Concepts.parse(opt("concepts.json") ?? { concepts: [] });
  const { findings } = Findings.parse(opt("findings.json") ?? { findings: [] });
  const previous = opt("issues.json") ? TrackedIssues.parse(read("issues.json")) : undefined;

  // --- which issues ----------------------------------------------------------------------
  const linked = new Set(findings.flatMap((f) => f.issues.map((i) => i.number)));
  for (const n of untrack)
    if (linked.has(n)) console.warn(`  #${n} is linked by a finding: kept (remove the link first)`);
  const tracked = [
    ...new Set([...linked, ...(previous?.issues.map((i) => i.number) ?? []), ...added]),
  ]
    .filter((n) => linked.has(n) || !untrack.has(n))
    .sort((a, b) => a - b);

  // --- the model's index: file → elements anchored in it; table → entity ---------------
  const byPath = new Map<string, Set<string>>();
  const add = (path: string, ref: string) => {
    if (!byPath.has(path)) byPath.set(path, new Set());
    byPath.get(path)!.add(ref);
  };
  for (const p of processes)
    for (const s of p.steps) {
      for (const a of s.anchors) add(a.path, `process:${p.id}`);
      for (const b of s.branches) for (const a of b.anchors) add(a.path, `process:${p.id}`);
    }
  for (const f of inventory.flows) for (const a of f.entry) add(a.path, `process:${f.id}`);
  for (const e of entities) for (const a of e.anchors) add(a.path, `entity:${e.id}`);
  for (const e of inventory.entities) for (const a of e.anchors) add(a.path, `entity:${e.id}`);
  for (const c of concepts)
    for (const a of [...c.anchors, ...(c.lifecycle?.anchors ?? [])]) add(a.path, `concept:${c.id}`);
  for (const g of catalog.gates) for (const a of g.anchors) add(a.path, `gate:${g.id}`);
  for (const r of catalog.rules) for (const a of r.anchors) add(a.path, `rule:${r.id}`);
  const tables = new Map<string, string>();
  for (const e of [...entities, ...inventory.entities]) if (e.table) tables.set(e.table, `entity:${e.id}`);

  // Hubs: files anchored by too many elements, or changed by too many commits (local git, read-only).
  const repoPath = project.repo.path.replace(/^~/, homedir());
  const git = (...a: string[]) =>
    execFileSync("git", ["-C", repoPath, ...a], { encoding: "utf8", maxBuffer: 256 << 20 });
  const refDate = git("log", "-1", "--format=%cI", project.repo.ref).trim();
  const since = new Date(refDate);
  since.setMonth(since.getMonth() - CHURN_MONTHS);
  const churn = new Map<string, number>();
  for (const f of git("log", project.repo.ref, `--since=${since.toISOString()}`, "--no-merges", "--format=", "--name-only").split("\n"))
    if (f) churn.set(f, (churn.get(f) ?? 0) + 1);
  const hubFiles = [...byPath]
    .filter(([path, refs]) => refs.size > HUB || (churn.get(path) ?? 0) > CHURN)
    .map(([p]) => p)
    .sort();
  for (const p of hubFiles) byPath.delete(p);

  // --- GitHub, read-only, only the tracked issues and their PRs ---------------------------
  function graphql<T>(query: string): T {
    const out = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`, "-F", `owner=${owner}`, "-F", `name=${name}`], {
      encoding: "utf8",
      maxBuffer: 64 << 20,
    });
    return JSON.parse(out).data as T;
  }
  function batches<T>(xs: T[]): T[][] {
    const out: T[][] = [];
    for (let i = 0; i < xs.length; i += BATCH) out.push(xs.slice(i, i + BATCH));
    return out;
  }

  interface RawIssue {
    number: number;
    title: string;
    state: "OPEN" | "CLOSED";
    url: string;
    updatedAt: string;
    body: string;
    labels: { nodes: { name: string }[] };
    closedByPullRequestsReferences: { nodes: { number: number; baseRefName: string }[] };
    timelineItems: { nodes: { source?: { number?: number; baseRefName?: string } }[] };
  }
  const ISSUE = `number title state url updatedAt body labels(first:10){nodes{name}}closedByPullRequestsReferences(first:10,includeClosedPrs:true){nodes{number baseRefName}}timelineItems(itemTypes:[CROSS_REFERENCED_EVENT],first:25){nodes{...on CrossReferencedEvent{source{...on PullRequest{number baseRefName}}}}}`;
  const issues: RawIssue[] = [];
  for (const b of batches(tracked)) {
    const q = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${b.map((n) => `i${n}:issue(number:${n}){${ISSUE}}`).join(" ")}}}`;
    const repo = graphql<{ repository: Record<string, RawIssue | null> }>(q).repository;
    for (const n of b)
      if (repo[`i${n}`]) issues.push(repo[`i${n}`]!);
      else console.warn(`  #${n}: not an issue of ${project.github} (a PR, or gone): skipped`);
  }

  interface RawPr {
    number: number;
    baseRefName: string;
    changedFiles: number;
    files: { nodes: { path: string }[] } | null;
  }
  const prNumbers = [
    ...new Set(
      issues.flatMap((i) => [
        ...i.closedByPullRequestsReferences.nodes.filter((p) => p.baseRefName !== "main").map((p) => p.number),
        ...i.timelineItems.nodes
          .filter((t) => t.source?.number && t.source.baseRefName && t.source.baseRefName !== "main")
          .map((t) => t.source!.number!),
      ]),
    ),
  ];
  const prs = new Map<number, RawPr>();
  for (const b of batches(prNumbers)) {
    const q = `query($owner:String!,$name:String!){repository(owner:$owner,name:$name){${b
      .map((n) => `p${n}:pullRequest(number:${n}){number baseRefName changedFiles files(first:100){nodes{path}}}`)
      .join(" ")}}}`;
    const repo = graphql<{ repository: Record<string, RawPr | null> }>(q).repository;
    for (const n of b) if (repo[`p${n}`]) prs.set(n, repo[`p${n}`]!);
  }

  // --- what each issue touches ----------------------------------------------------------
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const out: TrackedIssue[] = [];
  for (const i of issues) {
    const linkedPrs = new Set<number>();
    for (const p of i.closedByPullRequestsReferences.nodes) if (p.baseRefName !== "main") linkedPrs.add(p.number);
    for (const t of i.timelineItems.nodes)
      if (t.source?.number && t.source.baseRefName && t.source.baseRefName !== "main") linkedPrs.add(t.source.number);
    const touches = new Map<string, { via: "pr" | "text"; evidence: string[] }>();
    const touch = (ref: string, via: "pr" | "text", ev: string) => {
      const t = touches.get(ref) ?? { via, evidence: [] };
      if (via === "pr") t.via = "pr"; // a PR's files outrank a mention
      if (t.evidence.length < 3 && !t.evidence.includes(ev)) t.evidence.push(ev);
      touches.set(ref, t);
    };
    const usable: number[] = [];
    for (const n of linkedPrs) {
      const pr = prs.get(n);
      if (!pr || pr.changedFiles > MAX_PR_FILES) continue;
      usable.push(n);
      for (const f of pr.files?.nodes ?? []) for (const ref of byPath.get(f.path) ?? []) touch(ref, "pr", `#${n} ${f.path}`);
    }
    const text = `${i.title}\n${i.body ?? ""}`;
    for (const [path, refs] of byPath) if (text.includes(path)) for (const ref of refs) touch(ref, "text", path);
    for (const [table, ref] of tables)
      if (new RegExp(`(^|[^\\w.])${escape(table)}([^\\w]|$)`).test(text)) touch(ref, "text", table);
    out.push({
      number: i.number,
      title: i.title,
      state: i.state === "OPEN" ? "open" : "closed",
      url: i.url,
      updatedAt: i.updatedAt,
      labels: i.labels.nodes.map((l) => l.name),
      prs: usable.sort((a, b) => a - b),
      touches: [...touches]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([ref, t]) => ({ ref, via: t.via, evidence: t.evidence })),
    });
  }

  const file = TrackedIssues.parse({
    repo: project.github,
    fetchedAt: new Date().toISOString(),
    hubFiles,
    issues: out.sort((a, b) => b.number - a.number),
  });
  writeFileSync(join(dir, "issues.json"), JSON.stringify(file, null, 2) + "\n");
  console.log(
    `issues.json · ${out.length} tracked issues (${linked.size} linked by findings) · ` +
      `${out.filter((i) => i.touches.length).length} touch the model · ${prs.size} PRs read · ${hubFiles.length} hub files skipped`,
  );
  return 0;
}
