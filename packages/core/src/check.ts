/**
 * shikumi check <project | model dir> [--branch <slug>] [--stamp] [--json]   (shikumi models lists them)
 *
 * Proves a model still matches its code:
 *  1. every file parses against the Zod schema;
 *  2. every id it references exists (actors, gates, rules, sources, entities, steps, processes);
 *  3. every scenario is a real path (each pair joined by `next` or a branch);
 *  4. every step is reachable from the start, and every non-end step leads somewhere;
 *  5. every code anchor exists AT THE MODEL'S REF (read through git, so the checkout's
 *     current branch does not matter) and its symbol appears in the file;
 *  6. with `verifiedAt` set, anchors whose file changed since then are listed for review;
 *  7. every end step of a subprocess `returns` to a step its caller can reach after the call;
 *  8. every entity state is reached by some modelled write (a warning: a process not modelled yet);
 *  9. inventory.json (optional): ids unique, domains/actors known, anchors exist, and every
 *     modelled process and entity listed in it under the same id.
 * 10. concepts.json (optional): each concept's term is in the project's glossary (read at the
 *     ref), its relations and role name real concepts, its entities exist, and its lifecycle
 *     names real states, never leaves a terminal one, and is the only one on its entity;
 * 12. findings.json (optional): every ref names a real element (process, step, entity, concept,
 *     move, gate, rule, actor, glossary term), its evidence anchors and sources exist, and its
 *     issue numbers are in issues.json when that file exists (shikumi issues syncs them).
 * 11. every modelled write to a lifecycle's entity is one of its moves: a create writes an
 *     initial state, a guarded write an allowed from → to, an unguarded ("*") write a state some
 *     move reaches. Moves no modelled step makes are listed (a process not modelled yet).
 *
 * --branch <slug> checks <model>/branches/<slug>/ instead: the base model with the
 * branch's copied files laid over it, its anchors read at the branch's ref. With --stamp it
 * writes branch.json → verifiedAt and the branch's own lines.json; the base is untouched.
 *
 * --stamp writes the ref's current SHA to project.json → repo.verifiedAt when 1–5 pass,
 * and lines.json: the line each anchor's symbol is on at that SHA (what the viewer shows),
 * and glossary.json: each concept's glossary entry at that SHA (definition, section, avoid).
 * --json ends the report with one JSON line `{"ok", "errors", "warnings"}` in place of the human
 * summary, for scripts.
 *
 * Exit code 1 on any error; warnings do not fail. `checkModel` is the check as a function, so push,
 * watch and the published CLI run it in process (ADR-0003).
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
  ANY_STATE,
  Anchor,
  BranchModel,
  Catalog,
  Concepts,
  Entities,
  Findings,
  Inventory,
  Process,
  Project,
  TrackedIssues,
} from "./schema.ts";
import { resolveModel } from "./models.ts";
import { defaultSources, type Sources } from "./settings.ts";


/**
 * A value that failed its schema, with every part that does parse parsed (so its defaults are
 * filled in, e.g. a missing `sources: []`) and the parts that don't kept as written. Lets the
 * check report a schema error and go on, instead of crashing on a missing default.
 */
export function lenient(schema: z.ZodType, raw: unknown): unknown {
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  if (raw === undefined || raw === null) return raw;
  let s: z.ZodType = schema;
  while (s instanceof z.ZodDefault || s instanceof z.ZodOptional || s instanceof z.ZodNullable)
    s = s.unwrap() as z.ZodType;
  if (s instanceof z.ZodArray && Array.isArray(raw)) return raw.map((x) => lenient(s.element as z.ZodType, x));
  if (s instanceof z.ZodObject && typeof raw === "object" && !Array.isArray(raw)) {
    const out: Record<string, unknown> = { ...raw };
    for (const [k, sub] of Object.entries(s.shape)) {
      const v = lenient(sub as z.ZodType, (raw as Record<string, unknown>)[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return raw;
}

export interface CheckOptions {
  /** Check <model>/branches/<slug>/ instead of the base model. */
  branch?: string;
  /** When 1–5 pass, write verifiedAt, lines.json and glossary.json. */
  stamp?: boolean;
}

export interface CheckReport {
  ok: boolean;
  /** "Shikumi check · <name> @ <ref> <sha>" and the counts. */
  header: string;
  errors: string[];
  warnings: string[];
  /** What --stamp wrote, one line each; empty when nothing was stamped. */
  stamped: string[];
}

/** Bad arguments: no such branch model. */
export class CheckUsageError extends Error {}

/**
 * Check one model directory against its code. Throws CheckUsageError for a missing branch model;
 * a file that isn't JSON throws as JSON.parse does.
 */
export function checkModel(dir: string, opts: CheckOptions = {}): CheckReport {
  const stamp = opts.stamp ?? false;
  const branchSlug = opts.branch;
  const branchDir = branchSlug ? join(dir, "branches", branchSlug) : undefined;
  if (branchDir && !existsSync(join(branchDir, "branch.json")))
    throw new CheckUsageError(`no branch model at ${join(branchDir, "branch.json")}`);
  /** A model file: the branch's copy when it has one, else the base's. */
  const modelFile = (file: string) =>
    branchDir && existsSync(join(branchDir, file)) ? join(branchDir, file) : join(dir, file);

  const errors: string[] = [];
  const warnings: string[] = [];

  function load<T extends z.ZodTypeAny>(schema: T, file: string): z.infer<T> {
    const raw = JSON.parse(readFileSync(modelFile(file), "utf8"));
    const parsed = schema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues)
        errors.push(`${file}: ${issue.path.join(".")}: ${issue.message}`);
      return lenient(schema, raw) as z.infer<T>; // keep going so later checks can still report
    }
    return parsed.data;
  }

  const projectRaw = JSON.parse(readFileSync(join(dir, "project.json"), "utf8"));
  const project = load(Project, "project.json");
  const catalog = load(Catalog, "catalog.json");
  const { entities } = load(Entities, "entities.json");
  const branch = branchDir ? load(BranchModel, "branch.json") : undefined;
  // A branch keeps the base's processes, minus those it removes, plus any new file it adds.
  const processIdList = [
    ...project.processes.filter((id) => !branch?.removedProcesses.includes(id)),
    ...(branchDir && existsSync(join(branchDir, "processes"))
      ? readdirSync(join(branchDir, "processes"))
          .filter((f) => f.endsWith(".json"))
          .map((f) => f.slice(0, -5))
          .filter((id) => !project.processes.includes(id))
      : []),
  ];
  if (branch) project.processes = processIdList;
  const processes = processIdList.map((id) => load(Process, `processes/${id}.json`));
  const inventory = existsSync(modelFile("inventory.json"))
    ? load(Inventory, "inventory.json")
    : undefined;
  const findings = existsSync(modelFile("findings.json"))
    ? load(Findings, "findings.json").findings
    : [];
  const trackedIssues = existsSync(modelFile("issues.json"))
    ? load(TrackedIssues, "issues.json")
    : undefined;
  const concepts = existsSync(modelFile("concepts.json"))
    ? load(Concepts, "concepts.json").concepts
    : [];

  // --- git access to the modelled repo, at its ref --------------------------------
  const repoPath = project.repo.path.replace(/^~/, homedir());
  const git = (...args: string[]) =>
    execFileSync("git", ["-C", repoPath, ...args], {
      encoding: "utf8",
      maxBuffer: 64 << 20,
      stdio: ["ignore", "pipe", "ignore"], // a missing file is reported by us, not by git
    });
  const ref = branch?.ref ?? project.repo.ref;
  const verifiedAt = branch ? branch.verifiedAt : project.repo.verifiedAt;
  let refSha = "";
  try {
    refSha = git("rev-parse", ref).trim();
  } catch {
    errors.push(`repo: cannot resolve ${ref} in ${repoPath} (git fetch?)`);
  }
  if (branch && refSha && !refSha.startsWith(branch.head))
    warnings.push(
      `branch: ${ref} is at ${refSha.slice(0, 9)}, analysed at ${branch.head.slice(0, 9)}: commits since then are not in the model — analyse it again`,
    );
  let changedSince = new Set<string>();
  if (refSha && verifiedAt && verifiedAt !== refSha) {
    try {
      changedSince = new Set(
        git("diff", "--name-only", verifiedAt, refSha)
          .split("\n")
          .filter(Boolean),
      );
    } catch {
      warnings.push(
        `repo: verifiedAt ${verifiedAt} not found; skipping drift check`,
      );
    }
  }
  const fileCache = new Map<string, string | null>();
  function fileAtRef(path: string): string | null {
    if (!fileCache.has(path)) {
      try {
        fileCache.set(path, git("show", `${refSha}:${path}`));
      } catch {
        fileCache.set(path, null);
      }
    }
    return fileCache.get(path)!;
  }

  let anchorCount = 0;
  /** "path#symbol" → 1-based line at refSha, written to lines.json by --stamp. */
  const anchorLines: Record<string, number> = {};
  function checkAnchors(where: string, anchors: z.infer<typeof Anchor>[] = []) {
    if (!refSha) return;
    for (const a of anchors) {
      anchorCount++;
      const text = fileAtRef(a.path);
      if (text === null) {
        errors.push(
          `${where}: anchor file not found at ${project.repo.ref}: ${a.path}`,
        );
        continue;
      }
      if (a.symbol) {
        const lines = text.split("\n");
        const escaped = a.symbol.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`(^|[^A-Za-z0-9_$])${escaped}([^A-Za-z0-9_$]|$)`);
        const idx = lines.findIndex((l) => re.test(l));
        if (idx >= 0) anchorLines[`${a.path}#${a.symbol}`] = idx + 1;
        if (idx < 0)
          errors.push(`${where}: symbol "${a.symbol}" not found in ${a.path}`);
        else if (a.line && Math.abs(a.line - (idx + 1)) > 30)
          warnings.push(
            `${where}: ${a.symbol} is at line ${idx + 1}, model says ${a.line}`,
          );
      }
      if (changedSince.has(a.path))
        warnings.push(
          `${where}: ${a.path} changed since verifiedAt — re-read it`,
        );
    }
  }

  // --- cross-references -------------------------------------------------------------
  const ids = (xs: { id: string }[] = []) => new Set(xs.map((x) => x.id));
  const dupes = (label: string, xs: { id: string }[] = []) => {
    const seen = new Set<string>();
    for (const x of xs) {
      if (seen.has(x.id)) errors.push(`${label}: duplicate id ${x.id}`);
      seen.add(x.id);
    }
  };
  dupes("domains", catalog.domains);
  dupes("actors", catalog.actors);
  dupes("gates", catalog.gates);
  dupes("rules", catalog.rules);
  dupes("sources", catalog.sources);
  dupes("entities", entities);

  const domainIds = ids(catalog.domains);
  const actorIds = ids(catalog.actors);
  const gateIds = ids(catalog.gates);
  const ruleIds = ids(catalog.rules);
  const sourceIds = ids(catalog.sources);
  const entityById = new Map(entities.map((e) => [e.id, e]));
  const processIds = new Set(project.processes);

  for (const s of catalog.sources) {
    // A source that names a repo file must exist at the ref, like an anchor.
    if (
      refSha &&
      !/^https?:\/\//.test(s.ref) &&
      s.kind !== "person" &&
      fileAtRef(s.ref) === null
    )
      errors.push(
        `source ${s.id}: file not found at ${project.repo.ref}: ${s.ref}`,
      );
  }
  for (const a of catalog.actors) checkAnchors(`actor ${a.id}`, a.anchors);
  for (const g of catalog.gates) checkAnchors(`gate ${g.id}`, g.anchors);
  for (const r of catalog.rules) {
    for (const s of r.sources ?? [])
      if (!sourceIds.has(s)) errors.push(`rule ${r.id}: unknown source ${s}`);
    checkAnchors(`rule ${r.id}`, r.anchors);
  }
  for (const e of entities) checkAnchors(`entity ${e.id}`, e.anchors);

  for (const p of processes) {
    const where = `process ${p.id}`;
    if (!domainIds.has(p.domain))
      errors.push(`${where}: unknown domain ${p.domain}`);
    dupes(`${where} steps`, p.steps);
    const steps = new Map(p.steps.map((s) => [s.id, s]));
    if (!steps.has(p.start))
      errors.push(`${where}: start step ${p.start} missing`);

    for (const s of p.steps) {
      const sw = `${where} › ${s.id}`;
      if (!actorIds.has(s.actor)) errors.push(`${sw}: unknown actor ${s.actor}`);
      for (const g of s.gates ?? [])
        if (!gateIds.has(g)) errors.push(`${sw}: unknown gate ${g}`);
      for (const r of s.rules ?? [])
        if (!ruleIds.has(r)) errors.push(`${sw}: unknown rule ${r}`);
      for (const t of [...(s.reads ?? []), ...(s.writes ?? [])]) {
        const e = entityById.get(t.entity);
        if (!e) {
          errors.push(`${sw}: unknown entity ${t.entity}`);
          continue;
        }
        const states = new Set(e.states.map((x) => x.id));
        if (t.to === ANY_STATE)
          errors.push(
            `${sw}: ${e.id}: "${ANY_STATE}" is a from value, never a to`,
          );
        for (const st of [t.from, t.to])
          if (st && st !== ANY_STATE && states.size && !states.has(st))
            errors.push(`${sw}: ${e.id} has no state ${st}`);
      }
      for (const t of s.reads ?? [])
        if (t.from || t.to || (t.fields ?? []).length)
          errors.push(
            `${sw}: read of ${t.entity} names from/to/fields (that is a write)`,
          );
      for (const t of s.writes ?? []) {
        const e = entityById.get(t.entity);
        if (t.from && !t.to)
          errors.push(`${sw}: write of ${t.entity} has from without to`);
        // On an entity with states, a write must say what it changes: a create or transition
        // (to), or the columns it updates (fields). A stateless entity's bare write is an insert.
        if (e?.states.length && !t.to && !(t.fields ?? []).length)
          warnings.push(
            `${sw}: write of ${t.entity} changes nothing (no to, no fields)`,
          );
      }
      if (s.subprocess && !processIds.has(s.subprocess))
        warnings.push(`${sw}: subprocess ${s.subprocess} not modelled yet`);
      if (s.next && !steps.has(s.next))
        errors.push(`${sw}: next → unknown step ${s.next}`);
      for (const b of s.branches ?? []) {
        if (!steps.has(b.to))
          errors.push(`${sw}: branch ${b.id} → unknown step ${b.to}`);
        checkAnchors(`${sw} branch ${b.id}`, b.anchors);
      }
      if (s.kind === "decision" && (s.branches ?? []).length < 2)
        errors.push(`${sw}: a decision needs ≥ 2 branches`);
      if (s.kind !== "end" && !s.next && !(s.branches ?? []).length)
        errors.push(`${sw}: leads nowhere (no next, no branches)`);
      if (s.kind === "end" && (s.next || (s.branches ?? []).length))
        errors.push(`${sw}: an end step leads somewhere`);
      if (!(s.anchors ?? []).length && s.kind !== "start" && s.kind !== "end")
        warnings.push(`${sw}: no code anchor`);
      if (s.confidence && s.confidence !== "confirmed")
        warnings.push(`${sw}: confidence ${s.confidence}`);
      checkAnchors(sw, s.anchors);
    }

    // reachability
    const seen = new Set<string>();
    const stack = [p.start];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id) || !steps.has(id)) continue;
      seen.add(id);
      const s = steps.get(id)!;
      if (s.next) stack.push(s.next);
      for (const b of s.branches ?? []) stack.push(b.to);
    }
    for (const s of p.steps)
      if (!seen.has(s.id))
        errors.push(`${where}: step ${s.id} unreachable from ${p.start}`);

    // scenarios are real paths
    for (const sc of p.scenarios ?? []) {
      for (let i = 0; i < sc.path.length - 1; i++) {
        const a = steps.get(sc.path[i]);
        const b = sc.path[i + 1];
        if (!a) {
          errors.push(`${where} scenario ${sc.id}: unknown step ${sc.path[i]}`);
          continue;
        }
        if (a.next !== b && !(a.branches ?? []).some((x) => x.to === b))
          errors.push(`${where} scenario ${sc.id}: no edge ${a.id} → ${b}`);
      }
    }
  }

  // --- subprocess returns ------------------------------------------------------------
  // Each end step of a called process names where its caller continues (`returns`); that step
  // must exist in EVERY caller and be reachable from the calling step's own successors.
  const processById = new Map(processes.map((p) => [p.id, p]));
  function reachableFrom(
    p: z.infer<typeof Process>,
    from: string[],
  ): Set<string> {
    const steps = new Map(p.steps.map((s) => [s.id, s]));
    const seen = new Set<string>();
    const stack = [...from];
    while (stack.length) {
      const id = stack.pop()!;
      if (seen.has(id) || !steps.has(id)) continue;
      seen.add(id);
      const s = steps.get(id)!;
      if (s.next) stack.push(s.next);
      for (const b of s.branches ?? []) stack.push(b.to);
    }
    return seen;
  }
  const callers = new Map<
    string,
    {
      process: z.infer<typeof Process>;
      step: z.infer<typeof Process>["steps"][number];
    }[]
  >();
  for (const p of processes)
    for (const s of p.steps ?? [])
      if (s.subprocess && processById.has(s.subprocess))
        callers.set(s.subprocess, [
          ...(callers.get(s.subprocess) ?? []),
          { process: p, step: s },
        ]);
  for (const p of processes) {
    const calls = callers.get(p.id) ?? [];
    for (const s of p.steps ?? []) {
      const sw = `process ${p.id} › ${s.id}`;
      if (s.returns && s.kind !== "end")
        errors.push(`${sw}: returns on a step that is not an end`);
      if (s.kind !== "end") continue;
      if (!calls.length) {
        if (s.returns)
          warnings.push(
            `${sw}: returns ${s.returns}, but no process calls ${p.id}`,
          );
        continue;
      }
      if (!s.returns) {
        if (s.confidence === "confirmed")
          warnings.push(`${sw}: end of a subprocess with no returns`);
        continue;
      }
      for (const c of calls) {
        const after = reachableFrom(c.process, [
          ...(c.step.next ? [c.step.next] : []),
          ...(c.step.branches ?? []).map((b) => b.to),
        ]);
        if (!c.process.steps.some((x) => x.id === s.returns))
          errors.push(
            `${sw}: returns ${s.returns}, not a step of caller ${c.process.id}`,
          );
        else if (!after.has(s.returns))
          errors.push(
            `${sw}: returns ${s.returns}, not reachable after ${c.process.id} › ${c.step.id}`,
          );
      }
    }
  }

  // --- entity states no step reaches ------------------------------------------------
  // A state is reached when some modelled write ends in it (a create or a transition).
  // An unreached state is either a process not modelled yet, or a dead value in the code.
  const reached = new Map<string, Set<string>>();
  for (const p of processes)
    for (const s of p.steps)
      for (const t of s.writes ?? [])
        if (t.to) {
          if (!reached.has(t.entity)) reached.set(t.entity, new Set());
          reached.get(t.entity)!.add(t.to);
        }
  for (const e of entities) {
    const got = reached.get(e.id) ?? new Set<string>();
    const missing = e.states.map((x) => x.id).filter((id) => !got.has(id));
    if (missing.length)
      warnings.push(
        `entity ${e.id}: no modelled step reaches ${missing.join(", ")}`,
      );
  }

  // --- inventory: every flow and entity at outline depth ---------------------------
  // A modelled process or entity must be listed under the same id, so the inventory is the
  // one place that shows what exists and how deep each thing is modelled.
  if (inventory) {
    dupes("inventory flows", inventory.flows);
    dupes("inventory entities", inventory.entities);
    const flowIds = new Set(inventory.flows.map((f) => f.id));
    const stubIds = new Set(inventory.entities.map((e) => e.id));
    for (const f of inventory.flows) {
      const w = `inventory flow ${f.id}`;
      if (!domainIds.has(f.domain)) errors.push(`${w}: unknown domain ${f.domain}`);
      for (const a of f.actors)
        if (!actorIds.has(a)) errors.push(`${w}: unknown actor ${a}`);
      checkAnchors(w, f.entry);
    }
    for (const e of inventory.entities) checkAnchors(`inventory entity ${e.id}`, e.anchors);
    for (const id of project.processes)
      if (!flowIds.has(id)) errors.push(`process ${id}: not listed in inventory.json flows`);
    for (const e of entities)
      if (!stubIds.has(e.id)) warnings.push(`entity ${e.id}: not listed in inventory.json entities`);
  }

  // --- concepts: the glossary's words, with structure ----------------------------------
  // The glossary (project.glossary, read at the ref) is the truth for terms and definitions;
  // a concept names one of its terms. A term the glossary lacks is a warning: propose it there.
  type GlossaryEntry = { section: string; definition: string; avoid?: string };
  const glossary = new Map<string, GlossaryEntry>();
  let glossaryTermCount = 0;
  if (project.glossary && refSha) {
    const text = fileAtRef(project.glossary);
    if (text === null)
      errors.push(`project: glossary not found at ${project.repo.ref}: ${project.glossary}`);
    else {
      let section = "";
      let term: string | undefined;
      let body: string[] = [];
      const flush = () => {
        if (!term) return;
        const avoidAt = body.findIndex((l) => /^_Avoid_:/.test(l));
        const definition = (avoidAt >= 0 ? body.slice(0, avoidAt) : body).join(" ").trim();
        const avoid =
          avoidAt >= 0 ? body.slice(avoidAt).join(" ").replace(/^_Avoid_:\s*/, "").trim() : undefined;
        glossary.set(term, { section, definition, avoid });
        term = undefined;
        body = [];
      };
      for (const line of text.split("\n")) {
        const heading = /^#{1,6}\s+(.*)$/.exec(line);
        const entry = /^\*\*([^*]+)\*\*:\s*(.*)$/.exec(line);
        if (heading) {
          flush();
          section = heading[1].trim();
        } else if (entry) {
          flush();
          term = entry[1].trim();
          if (entry[2]) body.push(entry[2]);
        } else if (term) {
          if (line.trim()) body.push(line.trim());
          else if (body.length) flush();
        }
      }
      flush();
      glossaryTermCount = glossary.size;
    }
  }

  dupes("concepts", concepts);
  const conceptById = new Map(concepts.map((c) => [c.id, c]));
  const inventoryEntityIds = new Set((inventory?.entities ?? []).map((e) => e.id));
  const lifecycleByEntity = new Map<string, (typeof concepts)[number]>();
  const seenTerms = new Map<string, string>();
  for (const c of concepts) {
    const w = `concept ${c.id}`;
    if (seenTerms.has(c.term))
      errors.push(`${w}: term "${c.term}" is also concept ${seenTerms.get(c.term)}`);
    seenTerms.set(c.term, c.id);
    if (project.glossary && glossaryTermCount && !glossary.has(c.term))
      warnings.push(
        `${w}: "${c.term}" is not in ${project.glossary} — propose it there, or name the concept by its glossary term`,
      );
    if (c.kind === "role" && !c.roleOf) errors.push(`${w}: a role needs roleOf`);
    if (c.roleOf) {
      const party = conceptById.get(c.roleOf);
      if (c.kind !== "role") errors.push(`${w}: roleOf on a ${c.kind}, not a role`);
      if (!party) errors.push(`${w}: roleOf unknown concept ${c.roleOf}`);
      else if (party.kind !== "party")
        errors.push(`${w}: roleOf ${c.roleOf}, a ${party.kind}, not a party`);
    }
    for (const r of c.relations)
      if (!conceptById.has(r.to)) errors.push(`${w}: ${r.verb} → unknown concept ${r.to}`);
    for (const r of c.realisedBy)
      if (!entityById.has(r.entity) && !inventoryEntityIds.has(r.entity))
        errors.push(`${w}: realisedBy unknown entity ${r.entity}`);
    checkAnchors(w, c.anchors);

    const below = [
      ...c.relations.filter((r) => r.confidence !== "confirmed").map((r) => `${r.verb} ${r.to}`),
      ...(c.lifecycle?.transitions ?? [])
        .filter((t) => t.confidence !== "confirmed")
        .map((t) => `${t.from}→${t.to}`),
    ];
    if (c.confidence !== "confirmed") warnings.push(`${w}: confidence ${c.confidence}`);
    if (below.length)
      warnings.push(`${w}: not confirmed in code: ${below.slice(0, 6).join(", ")}${below.length > 6 ? ` (+${below.length - 6})` : ""}`);

    const lc = c.lifecycle;
    if (!lc) continue;
    checkAnchors(`${w} lifecycle`, lc.anchors);
    if (lc.confidence !== "confirmed") warnings.push(`${w} lifecycle: confidence ${lc.confidence}`);
    const e = entityById.get(lc.entity);
    if (!e) {
      errors.push(`${w}: lifecycle on ${lc.entity}, not an entity of entities.json`);
      continue;
    }
    if (lifecycleByEntity.has(e.id))
      errors.push(`${w}: entity ${e.id} already carries concept ${lifecycleByEntity.get(e.id)!.id}'s lifecycle`);
    lifecycleByEntity.set(e.id, c);
    if (!c.realisedBy.some((r) => r.entity === e.id))
      errors.push(`${w}: lifecycle entity ${e.id} is not in its realisedBy`);
    const states = new Map(e.states.map((s) => [s.id, s]));
    if (!states.size) errors.push(`${w}: lifecycle entity ${e.id} lists no states`);
    for (const s of lc.initial)
      if (states.size && !states.has(s)) errors.push(`${w}: initial ${s} is not a state of ${e.id}`);
    const moves = new Set<string>();
    for (const t of lc.transitions) {
      const key = `${t.from}→${t.to}`;
      if (moves.has(key)) errors.push(`${w}: move ${key} listed twice`);
      moves.add(key);
      for (const s of [t.from, t.to])
        if (states.size && !states.has(s)) errors.push(`${w}: move ${key}: ${e.id} has no state ${s}`);
      if (states.get(t.from)?.terminal)
        errors.push(`${w}: move ${key} leaves ${t.from}, which ${e.id} marks terminal`);
    }
  }

  // Every modelled write to a lifecycle's entity must be one of its moves.
  const madeMoves = new Map<string, Set<string>>(); // concept id → "from→to" / "+state" made
  for (const p of processes)
    for (const s of p.steps)
      for (const t of s.writes ?? []) {
        const c = lifecycleByEntity.get(t.entity);
        if (!c?.lifecycle || !t.to) continue;
        const lc = c.lifecycle;
        const sw = `process ${p.id} › ${s.id}: ${t.entity}`;
        const made = madeMoves.get(c.id) ?? new Set<string>();
        madeMoves.set(c.id, made);
        if (!t.from) {
          if (!lc.initial.includes(t.to))
            errors.push(`${sw}: created in ${t.to}, not an initial state of concept ${c.id} (${lc.initial.join(", ")})`);
          made.add(`+${t.to}`);
        } else if (t.from === ANY_STATE) {
          const into = lc.transitions.filter((x) => x.to === t.to);
          if (!into.length)
            errors.push(`${sw}: moves to ${t.to}, which no move of concept ${c.id} reaches`);
          for (const x of into) made.add(`${x.from}→${x.to}`);
        } else {
          const key = `${t.from}→${t.to}`;
          if (!lc.transitions.some((x) => x.from === t.from && x.to === t.to))
            errors.push(`${sw}: ${key} is not a move of concept ${c.id}`);
          made.add(key);
        }
      }
  for (const c of concepts) {
    if (!c.lifecycle) continue;
    const made = madeMoves.get(c.id) ?? new Set<string>();
    const unmade = [
      ...c.lifecycle.initial.filter((s) => !made.has(`+${s}`)).map((s) => `create ${s}`),
      ...c.lifecycle.transitions.map((t) => `${t.from}→${t.to}`).filter((k) => !made.has(k)),
    ];
    const total = c.lifecycle.initial.length + c.lifecycle.transitions.length;
    if (unmade.length)
      warnings.push(
        `concept ${c.id}: ${unmade.length} of ${total} moves made by no modelled step: ${unmade.slice(0, 8).join(", ")}${unmade.length > 8 ? ` (+${unmade.length - 8})` : ""}`,
      );
  }

  // --- findings: suspects, each about real elements -----------------------------------
  dupes("findings", findings);
  const inventoryFlowIds = new Set((inventory?.flows ?? []).map((f) => f.id));
  /** Why a ref does not resolve, or undefined when it does. */
  function badRef(ref: string): string | undefined {
    const [kind, ...rest] = ref.split(":");
    const id = rest.join(":");
    switch (kind) {
      case "process":
        return processIds.has(id) || inventoryFlowIds.has(id) ? undefined : "no process or inventory flow";
      case "step": {
        const [p, st] = id.split("/");
        const proc = processes.find((x) => x.id === p);
        if (!proc) return `no modelled process ${p}`;
        return proc.steps.some((x) => x.id === st) ? undefined : `${p} has no step ${st}`;
      }
      case "entity":
        return entityById.has(id) || inventoryEntityIds.has(id) ? undefined : "no entity";
      case "concept":
        return conceptById.has(id) ? undefined : "no concept";
      case "move": {
        const [c, mv] = [id.slice(0, id.indexOf("/")), id.slice(id.indexOf("/") + 1)];
        const lc = conceptById.get(c)?.lifecycle;
        if (!lc) return `concept ${c} has no lifecycle`;
        if (mv.startsWith("+")) return lc.initial.includes(mv.slice(1)) ? undefined : `${mv.slice(1)} is not an initial state`;
        const [from, to] = mv.split("→");
        // A finding may be about a move the lifecycle does not allow (that can be the suspect),
        // but both states must exist.
        const states = new Set((entityById.get(lc.entity)?.states ?? []).map((x) => x.id));
        for (const st of [from, to]) if (!st || (states.size && !states.has(st))) return `${lc.entity} has no state ${st}`;
        return undefined;
      }
      case "gate":
        return gateIds.has(id) ? undefined : "no gate";
      case "rule":
        return ruleIds.has(id) ? undefined : "no rule";
      case "actor":
        return actorIds.has(id) ? undefined : "no actor";
      case "glossary":
        return !glossaryTermCount || glossary.has(id) || concepts.some((c) => c.term === id)
          ? undefined
          : `"${id}" is not in the glossary`;
    }
    return "unknown kind";
  }
  const fetchedIssues = new Set(trackedIssues?.issues.map((i) => i.number) ?? []);
  for (const f of findings) {
    const w = `finding ${f.id}`;
    for (const r of f.about) {
      const bad = badRef(r);
      if (bad) errors.push(`${w}: ${r}: ${bad}`);
    }
    for (const s of f.sources) if (!sourceIds.has(s)) errors.push(`${w}: unknown source ${s}`);
    checkAnchors(w, f.evidence);
    if (f.issues.length && !project.github) errors.push(`${w}: names issues but project.json has no github repo`);
    if (trackedIssues)
      for (const i of f.issues)
        if (!fetchedIssues.has(i.number))
          warnings.push(`${w}: #${i.number} is not in issues.json — run shikumi issues ${project.id}`);
  }
  if (trackedIssues)
    for (const i of trackedIssues.issues)
      for (const t of i.touches) {
        const bad = badRef(t.ref);
        if (bad) warnings.push(`issues.json #${i.number}: ${t.ref}: ${bad} — run shikumi issues ${project.id} again`);
      }

  // --- branch: what branch.json says changed must exist, and its commits be its own ----
  if (branch) {
    const byId = new Map(processes.map((p) => [p.id, p]));
    const shas = branch.commits.map((c) => c.sha);
    dupes("branch questions", branch.questions);
    for (const id of branch.removedProcesses)
      if (!project.processes.includes(id) && !JSON.parse(readFileSync(join(dir, "project.json"), "utf8")).processes.includes(id))
        errors.push(`branch: removedProcesses ${id} is not a base process`);
    branch.changes.forEach((c, i) => {
      const w = `branch change ${i + 1}${c.process ? ` (${c.process}${c.step ? ` › ${c.step}` : ""})` : ""}`;
      const p = c.process ? byId.get(c.process) : undefined;
      if (c.process && !p && !(c.kind === "removed" && branch.removedProcesses.includes(c.process)))
        errors.push(`${w}: no process ${c.process} on this branch`);
      if (p && c.step && c.kind !== "removed" && !p.steps.some((s) => s.id === c.step))
        errors.push(`${w}: ${c.process} has no step ${c.step}`);
      if (c.entity && !entities.some((e) => e.id === c.entity) && c.kind !== "removed")
        errors.push(`${w}: unknown entity ${c.entity}`);
      for (const sha of c.commits)
        if (!shas.some((x) => x.startsWith(sha) || sha.startsWith(x)))
          errors.push(`${w}: commit ${sha} is not in branch.json commits`);
      if (c.confidence !== "confirmed") warnings.push(`${w}: confidence ${c.confidence}`);
    });
  }

  // --- report -----------------------------------------------------------------------
  const stepCount = processes.reduce((n, p) => n + (p.steps?.length ?? 0), 0);
  const header =
    `Shikumi check · ${project.name}${branch ? ` · branch ${branch.branch}` : ""} @ ${ref} ${refSha.slice(0, 9)}\n` +
      `  ${processes.length} process(es) · ${stepCount} steps · ${entities.length} entities · ` +
      `${catalog.gates.length} gates · ${catalog.rules.length} rules · ${anchorCount} anchors` +
      (concepts.length
        ? `\n  ${concepts.length} concepts · ${concepts.filter((c) => c.lifecycle).length} lifecycles` +
          (glossaryTermCount
            ? ` · ${concepts.filter((c) => glossary.has(c.term)).length} of ${glossaryTermCount} glossary terms`
            : "")
        : "") +
      (findings.length
        ? `\n  ${findings.length} findings · ${findings.filter((f) => f.status === "suspected").length} suspected` +
          (trackedIssues ? ` · ${trackedIssues.issues.length} issues tracked` : "")
        : "");

  const stamped: string[] = [];
  if (!errors.length && stamp && refSha) {
    const out = branchDir ?? dir;
    if (branchDir) {
      const raw = JSON.parse(readFileSync(join(branchDir, "branch.json"), "utf8"));
      raw.verifiedAt = refSha;
      writeFileSync(join(branchDir, "branch.json"), JSON.stringify(raw, null, 2) + "\n");
    } else {
      projectRaw.repo.verifiedAt = refSha;
      writeFileSync(join(dir, "project.json"), JSON.stringify(projectRaw, null, 2) + "\n");
    }
    const sorted = Object.fromEntries(
      Object.entries(anchorLines).sort(([a], [b]) => a.localeCompare(b)),
    );
    writeFileSync(
      join(out, "lines.json"),
      JSON.stringify({ sha: refSha, lines: sorted }, null, 2) + "\n",
    );
    stamped.push(`stamped verifiedAt = ${refSha} · ${Object.keys(sorted).length} anchor lines`);
    if (concepts.length && glossaryTermCount) {
      const terms = Object.fromEntries(
        concepts
          .filter((c) => glossary.has(c.term))
          .map((c) => [c.term, glossary.get(c.term)!] as const)
          .sort(([a], [b]) => a.localeCompare(b)),
      );
      writeFileSync(
        join(out, "glossary.json"),
        JSON.stringify({ sha: refSha, path: project.glossary, terms }, null, 2) + "\n",
      );
      stamped.push(`  glossary.json · ${Object.keys(terms).length} terms`);
    }
  }
  return { ok: !errors.length, header, errors, warnings, stamped };
}

/** The counts push sends with a version. */
export function checkSummary(r: CheckReport): { ok: boolean; errors: number; warnings: number } {
  return { ok: r.ok, errors: r.errors.length, warnings: r.warnings.length };
}

/** The report as `shikumi check` prints it; with json, the last line is `{"ok","errors","warnings"}`. */
export function formatReport(r: CheckReport, { json = false } = {}): string {
  return [
    r.header,
    ...r.warnings.map((w) => `  ⚠ ${w}`),
    ...r.errors.map((e) => `  ✖ ${e}`),
    json
      ? JSON.stringify(checkSummary(r))
      : r.errors.length
        ? `\n${r.errors.length} error(s), ${r.warnings.length} warning(s)`
        : `\nOK · ${r.warnings.length} warning(s)`,
    ...r.stamped,
  ].join("\n");
}

export const CHECK_USAGE = "<project | model dir> [--branch <slug>] [--stamp] [--json]";

/** `check <project | model dir> [--branch <slug>] [--stamp] [--json]`: prints the report, returns the exit code. */
export function main(
  argv: string[],
  { usage = `shikumi check ${CHECK_USAGE}`, sources = defaultSources() }: { usage?: string; sources?: Sources } = {},
): number {
  const [target, ...flags] = argv;
  const branchAt = flags.indexOf("--branch");
  const branch = branchAt >= 0 ? flags[branchAt + 1] : undefined;
  const known = new Set(["--stamp", "--json", "--branch"]);
  if (
    !target ||
    target.startsWith("--") ||
    (branchAt >= 0 && (!branch || branch.startsWith("--"))) ||
    flags.some((f, i) => !known.has(f) && (branchAt < 0 || i !== branchAt + 1))
  ) {
    console.error(`usage: ${usage}`);
    return 2;
  }
  let report: CheckReport;
  try {
    report = checkModel(resolveModel(target, sources).dir, { branch, stamp: flags.includes("--stamp") });
  } catch (e) {
    if (!(e instanceof CheckUsageError) && !/^(no model|not a Shikumi model)/.test((e as Error).message)) throw e;
    console.error((e as Error).message);
    return 2;
  }
  console.log(formatReport(report, { json: flags.includes("--json") }));
  return report.ok ? 0 : 1;
}
