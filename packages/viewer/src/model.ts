/**
 * Parses model files through the Zod ontology, so the viewer sees the same defaults the checker
 * does. The files are a record `<project>/<path in the model>` → JSON, given by the host through
 * setModelFiles: `shikumi view` gives every registered model; the hosted app, the model version
 * the page loaded from its API. The viewer never reads anything else.
 */
import {
  Catalog,
  BranchModel,
  Concepts,
  Entities,
  Findings,
  Inventory,
  Process,
  Project,
  TrackedIssues,
  type Anchor,
  type Concept,
  type Entity,
  type Finding,
  type TrackedIssue,
  type Step,
} from "@shikumi-xyz/core/schema";
import type { z } from "zod";

export type { Anchor, Concept, Entity, Finding, Step, TrackedIssue };
export type ProcessT = z.infer<typeof Process>;
export type CatalogT = z.infer<typeof Catalog>;
export type ProjectT = z.infer<typeof Project>;
export type Scenario = ProcessT["scenarios"][number];
export type Branch = Step["branches"][number];
export type Gate = CatalogT["gates"][number];
export type Rule = CatalogT["rules"][number];
export type Source = CatalogT["sources"][number];
export type Actor = CatalogT["actors"][number];
export type Confidence = Step["confidence"];
export type InventoryT = z.infer<typeof Inventory>;
export type FlowStub = InventoryT["flows"][number];
export type EntityStub = InventoryT["entities"][number];
export type BranchModelT = z.infer<typeof BranchModel>;
export type Change = BranchModelT["changes"][number];
/** A concept's glossary entry, as `shikumi check --stamp` read it at the ref (glossary.json). */
export interface GlossaryEntry {
  section: string;
  definition: string;
  avoid?: string;
}

/** How a process differs on a branch from the base model. */
export interface ProcessDiff {
  status: "added" | "changed" | "same";
  /** Steps new or different on the branch. */
  steps: Map<string, "added" | "changed">;
  /** Base steps the branch no longer has. */
  removedSteps: Step[];
}

export interface LoadedProject {
  project: ProjectT;
  catalog: CatalogT;
  entities: Entity[];
  processes: ProcessT[];
  /** Business concepts (concepts.json; empty when absent). */
  concepts: Concept[];
  /** Suspects for investigation (findings.json; empty when absent). */
  findings: Finding[];
  /** GitHub issues that touch the model (issues.json, written by shikumi issues; empty when absent). */
  issues: TrackedIssue[];
  issuesFetchedAt?: string;
  /** Glossary entries of the concepts' terms (glossary.json, written by --stamp; empty when absent). */
  glossary: Record<string, GlossaryEntry>;
  /** Every flow and entity at outline depth (inventory.json; empty when absent). */
  inventory: InventoryT;
  /** "path#symbol" → line at `linesSha` (written by `shikumi check --stamp`). */
  lines: Record<string, number>;
  linesSha?: string;
  /** Parse problems: the viewer still renders, but says the model is invalid. */
  problems: string[];
  /** Set when this is a branch's model: its branch.json, the base model and the diff. */
  branch?: {
    slug: string;
    meta: BranchModelT;
    base: LoadedProject;
    diff: Map<string, ProcessDiff>;
    removedProcesses: ProcessT[];
  };
}

let files: Record<string, unknown> = {};

/** Replace the files the viewer reads; remount <App> (a new `key`) to show them. */
export function setModelFiles(next: Record<string, unknown>) {
  files = next;
}

function fileOf(project: string, rel: string): unknown {
  return files[`${project}/${rel}`];
}

function parse<T extends z.ZodTypeAny>(
  schema: T,
  raw: unknown,
  label: string,
  problems: string[],
): z.infer<T> {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  for (const i of r.error.issues)
    problems.push(`${label}: ${i.path.join(".")}: ${i.message}`);
  return raw as z.infer<T>;
}

export function listProjectIds(): string[] {
  return [
    ...new Set(
      Object.keys(files)
        .map((k) => /^([^/]+)\/project\.json$/.exec(k)?.[1])
        .filter((x): x is string => !!x),
    ),
  ].sort();
}

/** Branch models of a project: <model>/branches/<slug>/branch.json. */
export function branchSlugs(project: string): string[] {
  const re = new RegExp(`^${project}/branches/([^/]+)/branch\\.json$`);
  return Object.keys(files)
    .map((k) => re.exec(k)?.[1])
    .filter((x): x is string => !!x)
    .sort();
}

const stable = (x: unknown) => JSON.stringify(x);

function diffProcesses(base: LoadedProject, branch: ProcessT[]): Map<string, ProcessDiff> {
  const out = new Map<string, ProcessDiff>();
  const baseById = new Map(base.processes.map((p) => [p.id, p]));
  for (const p of branch) {
    const b = baseById.get(p.id);
    if (!b) {
      out.set(p.id, { status: "added", steps: new Map(p.steps.map((s) => [s.id, "added" as const])), removedSteps: [] });
      continue;
    }
    const before = new Map(b.steps.map((s) => [s.id, s]));
    const steps = new Map<string, "added" | "changed">();
    for (const s of p.steps) {
      const o = before.get(s.id);
      if (!o) steps.set(s.id, "added");
      else if (stable(o) !== stable(s)) steps.set(s.id, "changed");
    }
    const removedSteps = b.steps.filter((s) => !p.steps.some((x) => x.id === s.id));
    const same = !steps.size && !removedSteps.length && stable({ ...b, steps: [] }) === stable({ ...p, steps: [] });
    out.set(p.id, { status: same ? "same" : "changed", steps, removedSteps });
  }
  return out;
}

export function loadProject(id: string, branchSlug?: string): LoadedProject {
  if (branchSlug && !branchSlugs(id).includes(branchSlug)) branchSlug = undefined;
  if (branchSlug) return loadBranch(id, branchSlug);
  return loadModel(id, (rel) => fileOf(id, rel));
}

function loadBranch(id: string, slug: string): LoadedProject {
  const base = loadProject(id);
  const read = (rel: string) => fileOf(id, `branches/${slug}/${rel}`) ?? fileOf(id, rel);
  const problems: string[] = [];
  const meta = parse(BranchModel, fileOf(id, `branches/${slug}/branch.json`), `branches/${slug}/branch.json`, problems);
  const added = Object.keys(files)
    .map((k) => new RegExp(`^${id}/branches/${slug}/processes/([^/]+)\\.json$`).exec(k)?.[1])
    .filter((x): x is string => !!x && !base.project.processes.includes(x));
  const model = loadModel(
    id,
    read,
    [...base.project.processes.filter((p) => !meta.removedProcesses.includes(p)), ...added],
    fileOf(id, `branches/${slug}/lines.json`) as { sha: string; lines: Record<string, number> } | undefined,
  );
  model.problems.unshift(...problems);
  model.branch = {
    slug,
    meta,
    base,
    diff: diffProcesses(base, model.processes),
    removedProcesses: base.processes.filter((p) => meta.removedProcesses.includes(p.id)),
  };
  return model;
}

function loadModel(
  id: string,
  fileOf: (rel: string) => unknown,
  processIds?: string[],
  branchLines?: { sha: string; lines: Record<string, number> },
): LoadedProject {
  const problems: string[] = [];
  const project = parse(
    Project,
    fileOf("project.json"),
    "project.json",
    problems,
  );
  const catalog = parse(
    Catalog,
    fileOf("catalog.json"),
    "catalog.json",
    problems,
  );
  const { entities } = parse(
    Entities,
    fileOf("entities.json") ?? { entities: [] },
    "entities.json",
    problems,
  );
  if (processIds) project.processes = processIds;
  const processes = project.processes
    .map((p) => {
      const raw = fileOf(`processes/${p}.json`);
      if (!raw) {
        problems.push(`processes/${p}.json is missing`);
        return null;
      }
      return parse(Process, raw, `processes/${p}.json`, problems);
    })
    .filter((p): p is ProcessT => !!p);
  const inventory = parse(
    Inventory,
    fileOf("inventory.json") ?? { flows: [], entities: [] },
    "inventory.json",
    problems,
  );
  const { concepts } = parse(
    Concepts,
    fileOf("concepts.json") ?? { concepts: [] },
    "concepts.json",
    problems,
  );
  const { findings } = parse(
    Findings,
    fileOf("findings.json") ?? { findings: [] },
    "findings.json",
    problems,
  );
  const issuesFile = fileOf("issues.json")
    ? parse(TrackedIssues, fileOf("issues.json"), "issues.json", problems)
    : undefined;
  const glossaryFile = fileOf("glossary.json") as
    | { terms: Record<string, GlossaryEntry> }
    | undefined;
  const linesFile = (branchLines ?? fileOf("lines.json")) as
    | { sha: string; lines: Record<string, number> }
    | undefined;
  return {
    project,
    catalog,
    entities,
    processes,
    inventory,
    concepts,
    findings,
    issues: issuesFile?.issues ?? [],
    issuesFetchedAt: issuesFile?.fetchedAt,
    glossary: glossaryFile?.terms ?? {},
    lines: linesFile?.lines ?? {},
    linesSha: linesFile?.sha,
    problems,
  };
}

export function anchorLine(p: LoadedProject, a: Anchor): number | undefined {
  return (a.symbol && p.lines[`${a.path}#${a.symbol}`]) || a.line;
}

export const byId = <T extends { id: string }>(xs: T[]) =>
  new Map(xs.map((x) => [x.id, x]));

/** Which modelled process calls which (by a step's `subprocess`): child id → parent ids. */
export function callers(p: LoadedProject): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const proc of p.processes)
    for (const s of proc.steps)
      if (s.subprocess && p.processes.some((x) => x.id === s.subprocess))
        out.set(s.subprocess, [...(out.get(s.subprocess) ?? []), proc.id]);
  return out;
}

/** The DB schema an entity's table lives in ("sales.orders" → "sales"). */
export const schemaOf = (table?: string) => table?.split(".")[0] ?? "other";
