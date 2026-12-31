/**
 * Findings: suspects for investigation (findings.json), and the GitHub issues that touch the
 * model (issues.json, from `shikumi issues`). A finding is a lead, not a verdict: what it is about,
 * the code that shows it, the issues that report or touch it, and the issues touching the same
 * elements. Every ref opens its element in the model.
 */
import { useMemo, useState } from "react";
import { Anchors, ConfBadge } from "./Inspector.tsx";
import type { Finding, LoadedProject, TrackedIssue } from "./model.ts";
import "./findings.css";

// ---------------------------------------------------------------------------
// Refs: "kind:id" strings, and what else a ref stands for
// ---------------------------------------------------------------------------

export function refLabel(model: LoadedProject, ref: string): string {
  const [kind, ...rest] = ref.split(":");
  const id = rest.join(":");
  switch (kind) {
    case "process":
      return model.processes.find((p) => p.id === id)?.name ?? model.inventory.flows.find((f) => f.id === id)?.name ?? id;
    case "step": {
      const [p, s] = id.split("/");
      const proc = model.processes.find((x) => x.id === p);
      return `${proc?.name ?? p} › ${proc?.steps.find((x) => x.id === s)?.name ?? s}`;
    }
    case "entity":
      return model.entities.find((e) => e.id === id)?.name ?? model.inventory.entities.find((e) => e.id === id)?.name ?? id;
    case "concept":
      return model.concepts.find((c) => c.id === id)?.term ?? id;
    case "move": {
      const c = id.slice(0, id.indexOf("/"));
      const mv = id.slice(id.indexOf("/") + 1);
      return `${model.concepts.find((x) => x.id === c)?.term ?? c}: ${mv.startsWith("+") ? `create ${mv.slice(1)}` : mv}`;
    }
    case "glossary":
      return `“${id}”`;
    default:
      return id;
  }
}

/** A ref plus the refs it implies: a step's process, a move's concept and entity, a concept's entities. */
export function expand(model: LoadedProject, refs: string[]): Set<string> {
  const out = new Set<string>();
  const concept = (id: string) => {
    out.add(`concept:${id}`);
    const c = model.concepts.find((x) => x.id === id);
    for (const r of c?.realisedBy ?? []) out.add(`entity:${r.entity}`);
  };
  for (const ref of refs) {
    out.add(ref);
    const [kind, ...rest] = ref.split(":");
    const id = rest.join(":");
    if (kind === "step") out.add(`process:${id.split("/")[0]}`);
    if (kind === "move") concept(id.slice(0, id.indexOf("/")));
    if (kind === "concept") concept(id);
    if (kind === "entity")
      for (const c of model.concepts) if (c.realisedBy.some((r) => r.entity === id)) out.add(`concept:${c.id}`);
  }
  return out;
}

export const issuesTouching = (model: LoadedProject, refs: Set<string>) =>
  model.issues.filter((i) => i.touches.some((t) => refs.has(t.ref)));

export const findingsAbout = (model: LoadedProject, refs: Set<string>) =>
  model.findings.filter((f) => [...expand(model, f.about)].some((r) => refs.has(r)));

// ---------------------------------------------------------------------------
// Small parts
// ---------------------------------------------------------------------------

const KIND_LABEL: Record<Finding["kind"], string> = {
  contradiction: "Contradiction",
  gap: "Gap",
  dead: "Dead path",
  drift: "Drift",
  schema: "Schema",
};
const STATUS_ORDER: Finding["status"][] = ["suspected", "investigating", "confirmed", "dismissed", "fixed"];

export function RefChip({ model, refId, onRef }: { model: LoadedProject; refId: string; onRef: (ref: string) => void }) {
  const kind = refId.split(":")[0];
  const navigable = ["process", "step", "entity", "concept", "move"].includes(kind);
  return navigable ? (
    <button className={`refchip rk-${kind}`} onClick={() => onRef(refId)} title={refId}>
      <span className="rkind">{kind}</span>
      {refLabel(model, refId)}
    </button>
  ) : (
    <span className={`refchip rk-${kind}`} title={refId}>
      <span className="rkind">{kind}</span>
      {refLabel(model, refId)}
    </span>
  );
}

function IssueLine({ model, issue, onRef, compact }: { model: LoadedProject; issue: TrackedIssue; onRef: (ref: string) => void; compact?: boolean }) {
  return (
    <li className="issue">
      <div className="issue-head">
        <a href={issue.url} target="_blank" rel="noreferrer" className={`inum is-${issue.state}`}>
          #{issue.number}
        </a>
        <span className="ititle">{issue.title}</span>
        <span className={`istate is-${issue.state}`}>{issue.state}</span>
      </div>
      {!compact && issue.touches.length > 0 && (
        <div className="issue-touches">
          {issue.touches.slice(0, 8).map((t) => (
            <span key={t.ref} title={`${t.via}: ${t.evidence.join("\n")}`}>
              <RefChip model={model} refId={t.ref} onRef={onRef} />
            </span>
          ))}
          {issue.touches.length > 8 && <span className="muted small">+{issue.touches.length - 8}</span>}
        </div>
      )}
    </li>
  );
}

export function FindingBadges({ f }: { f: Finding }) {
  return (
    <span className="fbadges">
      <span className={`fkind fk-${f.kind}`}>{KIND_LABEL[f.kind]}</span>
      <span className={`fstatus fs-${f.status}`}>{f.status}</span>
      {f.risk !== "none" && <span className={`frisk fr-${f.risk}`}>{f.risk}</span>}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Pages
// ---------------------------------------------------------------------------

function FindingPage({
  model,
  finding: f,
  onRef,
}: {
  model: LoadedProject;
  finding: Finding;
  onRef: (ref: string) => void;
}) {
  const named = new Set(f.issues.map((i) => i.number));
  const near = useMemo(
    () => issuesTouching(model, expand(model, f.about)).filter((i) => !named.has(i.number)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [model, f],
  );
  const issueOf = (n: number) => model.issues.find((i) => i.number === n);
  const repo = model.project.github;
  return (
    <div className="fpage">
      <div className="crumbs">
        Findings / {KIND_LABEL[f.kind]}
      </div>
      <h1>{f.title}</h1>
      <div className="fmeta">
        <FindingBadges f={f} /> <ConfBadge c={f.confidence} />
        <span className="muted small">
          found {f.foundOn}
          {f.foundBy && ` · ${f.foundBy}`}
        </span>
      </div>
      <p className="fstatement">{f.statement}</p>
      {f.next && (
        <div className="fnext">
          <b>Look first at:</b> {f.next}
        </div>
      )}
      <section>
        <h3>About</h3>
        <div className="refs">
          {f.about.map((r) => (
            <RefChip key={r} model={model} refId={r} onRef={onRef} />
          ))}
        </div>
      </section>
      {f.evidence.length > 0 && (
        <section>
          <h3>Evidence in code</h3>
          <Anchors model={model} anchors={f.evidence} />
        </section>
      )}
      <section>
        <h3>
          Linked issues<span className="count">{f.issues.length}</span>
        </h3>
        {f.issues.length ? (
          <ul className="issues">
            {f.issues.map((l) => {
              const i = issueOf(l.number);
              return (
                <li key={l.number} className="issue">
                  <div className="issue-head">
                    <span className={`irel ir-${l.relation}`}>{l.relation}</span>
                    <a href={i?.url ?? `https://github.com/${repo}/issues/${l.number}`} target="_blank" rel="noreferrer" className={`inum is-${i?.state ?? "unknown"}`}>
                      #{l.number}
                    </a>
                    <span className="ititle">{i?.title ?? <span className="muted">not fetched — run shikumi issues</span>}</span>
                    {i && <span className={`istate is-${i.state}`}>{i.state}</span>}
                  </div>
                  {l.note && <div className="muted small">{l.note}</div>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted">None yet: this suspect is not reported on GitHub.</p>
        )}
      </section>
      <section>
        <h3>
          Issues touching the same elements<span className="count">{near.length}</span>
        </h3>
        {model.issues.length === 0 ? (
          <p className="muted">No issues.json yet: `shikumi issues {model.project.id}` syncs them.</p>
        ) : near.length ? (
          <ul className="issues">
            {near.slice(0, 40).map((i) => (
              <IssueLine key={i.number} model={model} issue={i} onRef={onRef} />
            ))}
          </ul>
        ) : (
          <p className="muted">None found.</p>
        )}
      </section>
    </div>
  );
}

function Overview({ model, onPick }: { model: LoadedProject; onPick: (id: string) => void }) {
  const open = model.findings.filter((f) => f.status === "suspected" || f.status === "investigating");
  const money = open.filter((f) => f.risk === "money").length;
  return (
    <div className="fpage">
      <h1>Findings</h1>
      <p className="fstatement">
        Suspects noticed while modelling: places where the code, the model and the glossary disagree, cases nothing
        handles, paths that are allowed but never taken. Leads for investigation, not verdicts.
      </p>
      <div className="fstats">
        <div>
          <b>{model.findings.length}</b> findings
        </div>
        <div>
          <b>{open.length}</b> open
        </div>
        <div>
          <b>{money}</b> open with money at risk
        </div>
        <div>
          <b>{model.issues.length}</b> issues tracked
        </div>
      </div>
      <table className="ftable">
        <thead>
          <tr>
            <th>Finding</th>
            <th>Kind</th>
            <th>Status</th>
            <th>Risk</th>
            <th>Issues</th>
          </tr>
        </thead>
        <tbody>
          {[...model.findings]
            .sort((a, b) => STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status))
            .map((f) => (
              <tr key={f.id} onClick={() => onPick(f.id)}>
                <td>
                  <button className="link">{f.title}</button>
                </td>
                <td>
                  <span className={`fkind fk-${f.kind}`}>{KIND_LABEL[f.kind]}</span>
                </td>
                <td>
                  <span className={`fstatus fs-${f.status}`}>{f.status}</span>
                </td>
                <td>{f.risk !== "none" && <span className={`frisk fr-${f.risk}`}>{f.risk}</span>}</td>
                <td className="muted">{f.issues.map((i) => `#${i.number}`).join(" ")}</td>
              </tr>
            ))}
        </tbody>
      </table>
    </div>
  );
}

function IssuesPage({
  model,
  filter,
  onFilter,
  onRef,
}: {
  model: LoadedProject;
  filter?: string;
  onFilter: (ref?: string) => void;
  onRef: (ref: string) => void;
}) {
  const [state, setState] = useState<"open" | "all">("open");
  const [q, setQ] = useState("");
  const refs = filter ? expand(model, [filter]) : undefined;
  const shown = model.issues
    .filter((i) => state === "all" || i.state === "open")
    .filter((i) => !refs || i.touches.some((t) => refs.has(t.ref)))
    .filter((i) => !q || `#${i.number} ${i.title}`.toLowerCase().includes(q.toLowerCase()));
  // The elements most touched by open issues: where the work is.
  const hot = useMemo(() => {
    const n = new Map<string, number>();
    for (const i of model.issues) if (i.state === "open") for (const t of i.touches) n.set(t.ref, (n.get(t.ref) ?? 0) + 1);
    return [...n].sort((a, b) => b[1] - a[1]).slice(0, 16);
  }, [model.issues]);
  if (!model.issues.length)
    return (
      <div className="fpage">
        <h1>Issues</h1>
        <p className="muted">
          No issues.json yet: `shikumi issues {model.project.id}` syncs the issues findings link; `shikumi issues {model.project.id}{" "}
          &lt;number&gt;` adds one.
        </p>
      </div>
    );
  return (
    <div className="fpage">
      <h1>Tracked issues</h1>
      <p className="muted small">
        Only the issues Shikumi tracks — those findings link, and those synced by number (`shikumi issues {model.project.id}{" "}
        &lt;number&gt;`) — from {model.project.github}, fetched {model.issuesFetchedAt?.slice(0, 10)}. An issue touches an element when a PR that closes or
        mentions it changed a file the element is anchored in, or its text names that file or table. A heuristic: a lead, not a
        fact.
      </p>
      <section>
        <h3>Most touched by open issues</h3>
        <div className="refs">
          {hot.map(([r, n]) => (
            <button key={r} className={`hotref${filter === r ? " on" : ""}`} onClick={() => onFilter(filter === r ? undefined : r)} title={r}>
              {refLabel(model, r)} <span className="count">{n}</span>
            </button>
          ))}
        </div>
      </section>
      <div className="ifilters">
        <div className="seg">
          <button className={state === "open" ? "on" : ""} onClick={() => setState("open")}>
            Open
          </button>
          <button className={state === "all" ? "on" : ""} onClick={() => setState("all")}>
            All
          </button>
        </div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter issues" aria-label="Filter issues" />
        {filter && (
          <span className="ifilter-on">
            touching <RefChip model={model} refId={filter} onRef={onRef} />
            <button className="link small" onClick={() => onFilter(undefined)}>
              clear
            </button>
          </span>
        )}
        <span className="muted small">{shown.length} issues</span>
      </div>
      <ul className="issues">
        {shown.slice(0, 200).map((i) => (
          <IssueLine key={i.number} model={model} issue={i} onRef={onRef} />
        ))}
      </ul>
    </div>
  );
}

export function FindingsView({
  model,
  finding: findingId,
  tab,
  refFilter,
  onFinding,
  onTab,
  onRefFilter,
  onRef,
}: {
  model: LoadedProject;
  finding?: string;
  tab?: string;
  refFilter?: string;
  onFinding: (id?: string) => void;
  onTab: (tab: "findings" | "issues") => void;
  onRefFilter: (ref?: string) => void;
  onRef: (ref: string) => void;
}) {
  const [q, setQ] = useState("");
  const finding = model.findings.find((f) => f.id === findingId);
  const issuesTab = tab === "issues";
  const items = model.findings.filter((f) => !q || `${f.title} ${f.statement}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <aside className="nav">
        <div className="nav-head">
          <div className="seg" role="tablist">
            <button role="tab" aria-selected={!issuesTab} className={!issuesTab ? "on" : ""} onClick={() => onTab("findings")}>
              Findings <span className="n">{model.findings.length}</span>
            </button>
            <button role="tab" aria-selected={issuesTab} className={issuesTab ? "on" : ""} onClick={() => onTab("issues")}>
              Issues <span className="n">{model.issues.length}</span>
            </button>
          </div>
          {!issuesTab && (
            <label className="filter">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter findings" aria-label="Filter findings" />
            </label>
          )}
        </div>
        {!issuesTab && (
          <div className="nav-list">
            <ul>
              <li>
                <button className={`nav-item${!finding ? " on" : ""}`} style={{ paddingLeft: 14 }} onClick={() => onFinding(undefined)}>
                  <span className="iname">Overview</span>
                </button>
              </li>
            </ul>
            {STATUS_ORDER.map((st) => {
              const xs = items.filter((f) => f.status === st);
              if (!xs.length) return null;
              return (
                <div key={st} className="nav-group">
                  <div className="nav-group-head static">
                    <span className="gname">{st}</span>
                    <span className="gcount">{xs.length}</span>
                  </div>
                  <ul>
                    {xs.map((f) => (
                      <li key={f.id}>
                        <button
                          className={`nav-item${f.id === finding?.id ? " on" : ""}`}
                          style={{ paddingLeft: 28 }}
                          title={f.statement}
                          onClick={() => onFinding(f.id)}
                        >
                          <span className={`fdot fk-${f.kind}`} aria-hidden="true" />
                          <span className="iname">{f.title}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        )}
      </aside>
      <div className="center scroll">
        {issuesTab ? (
          <IssuesPage model={model} filter={refFilter} onFilter={onRefFilter} onRef={onRef} />
        ) : finding ? (
          <FindingPage model={model} finding={finding} onRef={onRef} />
        ) : (
          <Overview model={model} onPick={onFinding} />
        )}
      </div>
    </>
  );
}

/** For another view's inspector: the findings and issues about a set of refs. */
export function RelatedFindings({
  model,
  refs,
  onFinding,
  onRef,
  onIssues,
}: {
  model: LoadedProject;
  refs: string[];
  onFinding: (id: string) => void;
  onRef: (ref: string) => void;
  onIssues: () => void;
}) {
  const all = expand(model, refs);
  const fs = findingsAbout(model, all);
  const is = issuesTouching(model, all).filter((i) => i.state === "open");
  if (!fs.length && !is.length) return null;
  return (
    <>
      {fs.length > 0 && (
        <section>
          <h3>
            Findings<span className="count">{fs.length}</span>
          </h3>
          <ul className="rels">
            {fs.map((f) => (
              <li key={f.id}>
                <button className="link" onClick={() => onFinding(f.id)}>
                  {f.title}
                </button>{" "}
                <FindingBadges f={f} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {is.length > 0 && (
        <section>
          <h3>
            Open issues touching it<span className="count">{is.length}</span>
          </h3>
          <ul className="issues">
            {is.slice(0, 6).map((i) => (
              <IssueLine key={i.number} model={model} issue={i} onRef={onRef} compact />
            ))}
          </ul>
          {is.length > 6 && (
            <button className="link small" onClick={onIssues}>
              all {is.length} →
            </button>
          )}
        </section>
      )}
    </>
  );
}
