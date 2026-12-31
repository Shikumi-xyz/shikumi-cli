/**
 * Shikumi (仕組み — "how a thing is put together and how it works").
 *
 * The ontology: a model of what a business DOES (domains, processes, steps,
 * decisions, situations), with every element anchored to the code that does it.
 * Code is the evidence, not the subject: imports and packages are never modelled.
 *
 * This file is the single source of truth. `pnpm schema` emits
 * schema/shikumi.schema.json from it (what Claude writes against), and the
 * viewer imports these types.
 */
import { z } from "zod";

/** Kebab-case id, unique within its collection. */
export const Id = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "ids are kebab-case")
  .describe("Kebab-case id, unique within its collection");

/** How sure the model is about an element. The viewer shows anything below `confirmed`. */
export const Confidence = z
  .enum(["confirmed", "inferred", "unknown"])
  .describe(
    "confirmed = read in the code; inferred = deduced, not read; unknown = a known gap",
  );

// ---------------------------------------------------------------------------
// Code anchors — where the business meets the code
// ---------------------------------------------------------------------------

export const AnchorKind = z.enum([
  "function", // a function or method
  "component", // a UI component or page
  "endpoint", // an HTTP/gRPC handler
  "table", // a DB table or Prisma model
  "job", // a scheduled job / worker
  "config", // a switch, env schema, feature-flag definition
  "file", // a whole file, when no narrower anchor fits
]);

export const Anchor = z
  .object({
    path: z.string().describe("Repo-relative file path"),
    symbol: z
      .string()
      .optional()
      .describe(
        "Function, method, component, table or constant name; must appear in the file",
      ),
    kind: AnchorKind,
    endpoint: z.string().optional().describe('e.g. "POST /api/v1/orders"'),
    line: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Hint only; the checker reports the real line"),
    note: z.string().optional(),
  })
  .describe("A place in the code that carries out a model element");

// ---------------------------------------------------------------------------
// Catalog — the vocabulary shared by every process
// ---------------------------------------------------------------------------

export const Domain = z.object({
  id: Id,
  name: z.string(),
  summary: z.string(),
});

export const ActorKind = z.enum([
  "person",
  "frontend",
  "service",
  "external",
  "job",
]);
export const Actor = z.object({
  id: Id,
  name: z.string(),
  kind: ActorKind,
  summary: z.string().optional(),
  anchors: z.array(Anchor).default([]),
});

export const GateKind = z.enum([
  "env",
  "admin-flag",
  "integration-toggle",
  "config",
]);
export const Gate = z
  .object({
    id: Id,
    name: z
      .string()
      .describe("The switch as it is spelled, e.g. ALP_FORCE_PROPOSAL"),
    kind: GateKind,
    owner: z.string().describe("Service that reads it"),
    effect: z.string().describe("What changes when it is on vs off"),
    risk: z
      .enum(["money", "real-booking", "data", "ux", "none"])
      .default("none"),
    anchors: z.array(Anchor).default([]),
    confidence: Confidence.default("confirmed"),
  })
  .describe("A switch or flag that gates a step");

export const SourceKind = z.enum([
  "adr",
  "plan",
  "memory",
  "issue",
  "doc",
  "person",
]);
export const Source = z
  .object({
    id: Id,
    kind: SourceKind,
    title: z.string(),
    ref: z.string().describe("Repo-relative path, URL or person"),
  })
  .describe("Where a rule or decision is written down");

export const Rule = z
  .object({
    id: Id,
    name: z.string(),
    statement: z.string().describe("The invariant, as one sentence"),
    why: z.string().optional(),
    sources: z.array(Id).default([]).describe("Source ids"),
    anchors: z.array(Anchor).default([]).describe("Where the code enforces it"),
    confidence: Confidence.default("confirmed"),
  })
  .describe("A business invariant the code must keep");

export const Catalog = z.object({
  domains: z.array(Domain),
  actors: z.array(Actor),
  gates: z.array(Gate).default([]),
  rules: z.array(Rule).default([]),
  sources: z.array(Source).default([]),
});

// ---------------------------------------------------------------------------
// Entities — things with a lifecycle, shared across processes
// ---------------------------------------------------------------------------

export const EntityState = z.object({
  id: z.string().describe("The value as stored, e.g. AWAITING_PAYMENT"),
  summary: z.string().optional(),
  terminal: z.boolean().default(false),
});

export const Entity = z.object({
  id: Id,
  name: z.string(),
  summary: z.string(),
  table: z.string().optional().describe("schema.table"),
  stateField: z.string().optional().describe("Column that holds the state"),
  states: z.array(EntityState).default([]),
  anchors: z.array(Anchor).default([]),
  confidence: Confidence.default("confirmed"),
});

export const Entities = z.object({ entities: z.array(Entity) });

// ---------------------------------------------------------------------------
// Concepts — what the business IS: the things it deals in, how they relate and how they
// change. A concept is named by the project's glossary (the truth for words and definitions);
// Shikumi adds the structure: kind, relations, lifecycle, and the entities that hold it.
// An entity is a table; a concept is a business idea, held by zero, one or many entities.
// ---------------------------------------------------------------------------

export const ConceptKind = z
  .enum(["party", "role", "offering", "commitment", "document", "money", "control"])
  .describe(
    "party = who exists (a company, a person); role = a part a party plays (Customer, Merchant); " +
      "offering = what is put on sale; commitment = a promise between parties (an order); " +
      "document = a record that entitles someone (an invoice); money = money moving or owed; " +
      "control = a check, window or limit that decides what may happen",
  );

export const Cardinality = z
  .enum(["1", "0..1", "1..n", "0..n"])
  .describe("How many of the target one instance of this concept relates to");

export const Relation = z
  .object({
    verb: z.string().describe('Reads as "<concept> <verb> <to>", e.g. "buys"'),
    to: Id.describe("Concept id"),
    cardinality: Cardinality.default("1"),
    when: z
      .string()
      .optional()
      .describe('Where the relation holds, when not always, e.g. "2nd market"'),
    note: z.string().optional(),
    confidence: Confidence.default("confirmed"),
  })
  .describe("A typed link from this concept to another");

export const Transition = z
  .object({
    from: z.string().describe("State before, as stored"),
    to: z.string().describe("State after, as stored"),
    summary: z.string().optional().describe("What makes it happen, in business words"),
    confidence: Confidence.default("confirmed"),
  })
  .describe("One allowed move of a lifecycle");

export const Lifecycle = z
  .object({
    entity: Id.describe("entities.json id whose state column carries the lifecycle"),
    initial: z
      .array(z.string())
      .min(1)
      .describe("States a create may write"),
    transitions: z.array(Transition).default([]),
    anchors: z
      .array(Anchor)
      .default([])
      .describe("Where the code defines the allowed moves, when it does"),
    confidence: Confidence.default("confirmed"),
  })
  .describe(
    "The allowed states and moves of a concept. Every modelled write to its entity must be one of them",
  );

export const Realisation = z
  .object({
    entity: Id.describe("entities.json or inventory.json entity id"),
    note: z.string().optional().describe("Which part of the concept this entity holds"),
  })
  .describe("An entity that holds (part of) a concept");

export const Concept = z
  .object({
    id: Id,
    term: z
      .string()
      .describe("The glossary term exactly as its heading spells it, e.g. 1st market"),
    kind: ConceptKind,
    summary: z
      .string()
      .describe("One line in the model's words; the definition itself stays in the glossary"),
    roleOf: Id.optional().describe("For a role: the party concept that plays it"),
    relations: z.array(Relation).default([]),
    lifecycle: Lifecycle.optional(),
    realisedBy: z.array(Realisation).default([]),
    anchors: z
      .array(Anchor)
      .default([])
      .describe("Where the code names the concept, when no entity holds it"),
    note: z.string().optional(),
    confidence: Confidence.default("confirmed"),
  })
  .describe("A business concept, named by the glossary");

export const Concepts = z.object({ concepts: z.array(Concept) });

// ---------------------------------------------------------------------------
// Findings — suspects for investigation: things modelling noticed that look wrong, missing or
// inconsistent in the code (or in the glossary, or in Shikumi itself). Not verdicts: each one is
// a lead, with what it is about, the evidence, and the GitHub issues that report or touch it.
// ---------------------------------------------------------------------------

/**
 * A model element, as a short string:
 *   process:<id>  step:<process>/<step>  entity:<id>  concept:<id>
 *   move:<concept>/<FROM>→<TO>  (or move:<concept>/+<STATE> for a create)
 *   gate:<id>  rule:<id>  actor:<id>  glossary:<Term>
 * An entity or process may be one known only from inventory.json.
 */
export const Ref = z
  .string()
  .regex(
    /^(process|step|entity|concept|move|gate|rule|actor|glossary):.+$/,
    "a ref is kind:id — process, step, entity, concept, move, gate, rule, actor or glossary",
  )
  .describe("A model element, e.g. concept:order, step:return-item/refund-by-hand, move:order/PLACED→CANCELLED");

export const FindingKind = z
  .enum(["contradiction", "gap", "dead", "drift", "schema"])
  .describe(
    "contradiction = two places in the code (or code and model) disagree; gap = a case nothing handles or records; " +
      "dead = allowed or declared but nothing does it; drift = glossary or docs say otherwise than the code; " +
      "schema = Shikumi's own schema could not express it",
  );

export const FindingStatus = z
  .enum(["suspected", "investigating", "confirmed", "dismissed", "fixed"])
  .describe("suspected until someone looks; dismissed = not a problem after all");

export const IssueLink = z.object({
  number: z.number().int().positive().describe("Issue (or PR) number in project.github"),
  relation: z
    .enum(["reports", "related", "fixes"])
    .describe("reports = the issue is about this finding; related = touches it; fixes = resolves it"),
  note: z.string().optional(),
});

export const Finding = z
  .object({
    id: Id,
    title: z.string().describe("The suspect in a few words"),
    statement: z.string().describe("What looks wrong, missing or inconsistent, and why it matters"),
    kind: FindingKind,
    status: FindingStatus.default("suspected"),
    risk: z.enum(["money", "real-booking", "data", "ux", "none"]).default("none"),
    about: z.array(Ref).min(1).describe("The model elements it concerns"),
    evidence: z.array(Anchor).default([]).describe("Where the code shows it"),
    sources: z.array(Id).default([]).describe("Catalog source ids"),
    issues: z.array(IssueLink).default([]),
    foundOn: z.string().describe("Date it was recorded, YYYY-MM-DD"),
    foundBy: z.string().optional().describe('How it surfaced, e.g. "modelling the returns flow"'),
    next: z.string().optional().describe("What an investigation should look at first"),
    confidence: Confidence.default("inferred"),
  })
  .describe("A suspect for investigation, found while modelling");

export const Findings = z.object({ findings: z.array(Finding) });

/** Generated by `shikumi issues <project>`: GitHub issues and what in the model each one touches. */
export const TrackedIssue = z.object({
  number: z.number().int().positive(),
  title: z.string(),
  state: z.enum(["open", "closed"]),
  url: z.string(),
  updatedAt: z.string(),
  labels: z.array(z.string()).default([]),
  prs: z.array(z.number().int()).default([]).describe("PRs that close or mention it (not releases into main)"),
  touches: z
    .array(
      z.object({
        ref: Ref,
        via: z.enum(["pr", "text"]).describe("pr = a linked PR changed a file the element is anchored in; text = the issue names its file or table"),
        evidence: z.array(z.string()).default([]).describe('e.g. "#123 src/…/refund.service.ts"'),
      }),
    )
    .default([]),
});

export const TrackedIssues = z.object({
  repo: z.string(),
  fetchedAt: z.string(),
  /** Anchor files linked to too many elements to say which one a change is about. */
  hubFiles: z.array(z.string()).default([]),
  issues: z.array(TrackedIssue),
});

// ---------------------------------------------------------------------------
// Processes — what the business does, step by step
// ---------------------------------------------------------------------------

export const StepKind = z
  .enum(["start", "action", "decision", "wait", "external", "error", "end"])
  .describe(
    "start/end bound the process; decision has branches; external calls a third party",
  );

/** `from` value meaning "whatever state the row is in" (an unconditional update). */
export const ANY_STATE = "*";

export const EntityTouch = z
  .object({
    entity: Id,
    from: z
      .string()
      .optional()
      .describe(
        'State before, as stored. Omit only for a create; "*" = from any state (an update with no state guard). Several guarded sources = several writes.',
      ),
    to: z
      .string()
      .optional()
      .describe("State after; omit for a read or a fields-only write"),
    fields: z
      .array(z.string())
      .default([])
      .describe(
        "Columns a write changes without changing the state (e.g. a reference recorded on the row)",
      ),
    note: z.string().optional(),
  })
  .describe(
    "A read, or a write: a create (no from), a state change (from → to) or a fields-only update (fields, no to)",
  );

export const Branch = z
  .object({
    id: Id,
    label: z
      .string()
      .describe('Short outcome label shown on the edge, e.g. "carrier = express"'),
    condition: z
      .string()
      .optional()
      .describe("The condition as written in code"),
    to: Id.describe("Step id this branch leads to"),
    anchors: z.array(Anchor).default([]).describe("Where the branch is taken"),
  })
  .describe("One outcome of a decision");

export const Step = z.object({
  id: Id,
  name: z.string(),
  kind: StepKind,
  actor: Id.describe("Actor id"),
  summary: z.string(),
  details: z
    .string()
    .optional()
    .describe("Longer explanation shown in the inspector (markdown)"),
  next: Id.optional().describe(
    "Following step, for every kind but decision and end",
  ),
  branches: z.array(Branch).default([]),
  subprocess: Id.optional().describe(
    "Process id this step expands into (drill-down)",
  ),
  returns: Id.optional().describe(
    "End steps of a subprocess only: the step of the calling process where the flow continues after this end (must be reachable from the calling step)",
  ),
  gates: z.array(Id).default([]),
  rules: z.array(Id).default([]),
  reads: z.array(EntityTouch).default([]),
  writes: z.array(EntityTouch).default([]),
  anchors: z.array(Anchor).default([]),
  confidence: Confidence.default("confirmed"),
});

export const Scenario = z
  .object({
    id: Id,
    name: z.string(),
    summary: z.string(),
    path: z
      .array(Id)
      .min(2)
      .describe(
        "Step ids in order; each pair must be joined by next or a branch",
      ),
    outcome: z.enum(["success", "failure", "compensated", "pending"]),
  })
  .describe("A named situation: one path through the process");

export const Question = z.object({
  id: Id,
  text: z.string(),
  about: z
    .array(Id)
    .default([])
    .describe("Step, gate, rule or entity ids it concerns"),
});

export const Process = z.object({
  id: Id,
  name: z.string(),
  domain: Id,
  summary: z.string(),
  trigger: z.string().describe("What starts it"),
  start: Id.describe("Id of the start step"),
  steps: z.array(Step).min(2),
  scenarios: z.array(Scenario).default([]),
  questions: z.array(Question).default([]),
});

// ---------------------------------------------------------------------------
// Project manifest — one per modelled codebase
// ---------------------------------------------------------------------------

export const Project = z.object({
  id: Id,
  name: z.string(),
  summary: z.string(),
  repo: z.object({
    path: z
      .string()
      .describe("Local checkout the anchors are relative to; ~ is expanded, a relative path is taken from the model directory"),
    ref: z.string().describe("Branch the model describes, e.g. origin/develop"),
    verifiedAt: z
      .string()
      .optional()
      .describe(
        "Commit SHA the anchors were last checked against (written by shikumi check --stamp)",
      ),
  }),
  github: z
    .string()
    .optional()
    .describe('The repo\'s GitHub "owner/name", for findings\' issue links and shikumi issues'),
  glossary: z
    .string()
    .optional()
    .describe(
      "Repo-relative path of the project's glossary (markdown, terms as **Term**: headings); concepts name its terms",
    ),
  processes: z
    .array(Id)
    .describe("Process ids; each lives in processes/<id>.json"),
});

// ---------------------------------------------------------------------------
// Inventory — every flow and entity the project has, at outline depth. A flow or
// entity modelled in depth (processes/<id>.json, entities.json) keeps the same id here.
// ---------------------------------------------------------------------------

export const FlowStub = z.object({
  id: Id,
  name: z.string().describe("Short verb phrase, e.g. Reset a password"),
  domain: Id,
  summary: z.string().describe("What the business achieves, who starts it, how it ends"),
  actors: z.array(Id).default([]),
  entry: z.array(Anchor).default([]).describe("Where the flow starts in code (1–3 anchors)"),
  confidence: Confidence.default("confirmed"),
  note: z.string().optional().describe("Switch it hides behind, off in Prod, deprecated…"),
});

export const EntityStub = z.object({
  id: Id,
  name: z.string(),
  table: z.string().optional().describe("schema.table; none when no single table holds it"),
  service: z.string().describe("Service that owns the table"),
  summary: z.string().optional(),
  states: z.array(z.string()).default([]).describe("Status values, when the column is an enum"),
  anchors: z.array(Anchor).default([]),
  note: z.string().optional(),
});

export const Inventory = z.object({
  flows: z.array(FlowStub),
  entities: z.array(EntityStub),
});

// ---------------------------------------------------------------------------
// Branch — the model of one branch, as a layer on the base model. It lives in
// models/<project>/branches/<slug>/: branch.json, plus a full copy of every model file
// the branch changes (processes/<id>.json, catalog.json, entities.json, inventory.json).
// A file not copied is the base's. The viewer diffs the two to show what changed.
// ---------------------------------------------------------------------------

export const Sha = z.string().regex(/^[0-9a-f]{7,40}$/, "a commit SHA");

export const Commit = z.object({
  sha: Sha,
  subject: z.string(),
  date: z.string().describe("Commit date, ISO 8601"),
});

export const Change = z.object({
  process: Id.optional().describe("Process changed; omit for a catalog/entity/inventory change"),
  step: Id.optional().describe("Step changed, when one step carries the change"),
  entity: Id.optional(),
  kind: z.enum(["added", "changed", "removed"]),
  summary: z.string().describe("What the business now does differently, in a sentence"),
  commits: z.array(Sha).default([]).describe("The commits that made the change"),
  confidence: Confidence.default("confirmed"),
});

export const BranchModel = z.object({
  branch: z.string().describe("Branch name as in the repo, e.g. feature/x"),
  ref: z.string().describe("Ref the anchors are read at, e.g. origin/feature/x or a SHA"),
  summary: z.string().describe("What the branch changes in the business, in one or two sentences"),
  base: z.object({
    ref: z.string().describe("The base model's ref (project.json repo.ref)"),
    mergeBase: Sha.describe("git merge-base of base.ref and ref, when analysed"),
  }),
  head: Sha.describe("Commit of ref when analysed"),
  analyzedAt: z.string().describe("When the branch was analysed, ISO 8601"),
  verifiedAt: Sha.optional().describe("Head SHA the anchors were checked at (shikumi check --branch --stamp)"),
  pr: z.string().optional().describe("Pull request URL or number, if one exists"),
  commits: z.array(Commit).default([]).describe("Commits on the branch since the merge base, newest first"),
  changes: z.array(Change).default([]),
  removedProcesses: z.array(Id).default([]).describe("Base processes this branch deletes"),
  questions: z.array(z.object({ id: Id, text: z.string() })).default([]),
});

export type Anchor = z.infer<typeof Anchor>;
export type Catalog = z.infer<typeof Catalog>;
export type Concept = z.infer<typeof Concept>;
export type Finding = z.infer<typeof Finding>;
export type TrackedIssue = z.infer<typeof TrackedIssue>;
export type Entity = z.infer<typeof Entity>;
export type Process = z.infer<typeof Process>;
export type Project = z.infer<typeof Project>;
export type Inventory = z.infer<typeof Inventory>;
export type BranchModel = z.infer<typeof BranchModel>;
export type Step = z.infer<typeof Step>;
