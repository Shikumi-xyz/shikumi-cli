/**
 * Shell: top bar with the views (Processes, Entities, Concepts, Findings, Catalogue); a navigator pane listing every
 * flow or entity; the process chart with its scenario chips, or an outline page; the inspector.
 */
import { ReactFlowProvider } from "@xyflow/react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import kanjiSvg from "./brand/shikumi-kanji-on-dark.svg";
import wordmarkSvg from "./brand/shikumi-wordmark-on-dark.svg";
import { BranchView } from "./BranchView.tsx";
import { CatalogueView } from "./CatalogueView.tsx";
import { ConceptView } from "./ConceptView.tsx";
import { FindingsView } from "./FindingsView.tsx";
import { EntityView } from "./EntityView.tsx";
import { ConfBadge, ProcessOverview, StepInspector } from "./Inspector.tsx";
import {
  callers,
  branchSlugs,
  listProjectIds,
  loadProject,
  type LoadedProject,
  type ProcessT,
  type Scenario,
} from "./model.ts";
import { Navigator } from "./Navigator.tsx";
import { KIND_LABEL, Shape } from "./nodes.tsx";
import { EntityOutline, FlowOutline } from "./OutlineView.tsx";
import { ProcessView } from "./ProcessView.tsx";
import type { Step } from "./model.ts";

/** UI state lives in the URL hash, so a view can be linked and survives a reload. */
interface UrlState {
  project?: string;
  view?: "process" | "entity" | "concept" | "findings" | "catalogue" | "changes";
  /** A branch model (<model>/branches/<slug>); none = the base model. */
  branch?: string;
  process?: string;
  scenario?: string;
  step?: string;
  entity?: string;
  domain?: string;
  concept?: string;
  /** A lifecycle move of the concept, "FROM→TO" or "+STATE" for a create. */
  move?: string;
  /** The concept page's chart: its lifecycle (default) or its relations. */
  ctab?: string;
  finding?: string;
  /** The Findings view's list: findings (default) or issues. */
  ftab?: string;
  /** Issues touching this ref ("concept:order"…). */
  iref?: string;
}
const readHash = (): UrlState =>
  Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
const writeHash = (s: UrlState) => {
  const q = new URLSearchParams(
    Object.entries(s).filter((e): e is [string, string] => !!e[1]),
  ).toString();
  if (q !== location.hash.slice(1)) history.replaceState(null, "", `#${q}`);
};

const KINDS: Step["kind"][] = [
  "start",
  "action",
  "decision",
  "wait",
  "external",
  "error",
  "end",
];

function Legend() {
  return (
    <details className="legend-pop">
      <summary>Legend</summary>
      <ul className="legend">
        {KINDS.map((k) => (
          <li key={k} className={`step k-${k}`}>
            <svg width={44} height={24} className="shape" aria-hidden="true">
              <Shape kind={k} w={44} h={24} />
            </svg>
            {KIND_LABEL[k]}
          </li>
        ))}
        <li className="step k-action c-inferred">
          <svg width={44} height={24} className="shape" aria-hidden="true">
            <Shape kind="action" w={44} h={24} />
          </svg>
          <ConfBadge c="inferred" />
        </li>
        <li className="step k-action c-unknown">
          <svg width={44} height={24} className="shape" aria-hidden="true">
            <Shape kind="action" w={44} h={24} />
          </svg>
          <ConfBadge c="unknown" />
        </li>
        <li>
          <span className="sub-badge inline">⊞</span> double-click to open its
          sub-process
        </li>
      </ul>
    </details>
  );
}

/** Breadcrumb, title and scenario chips above the chart. */
function ProcessHeader({
  model,
  process,
  scenario,
  onScenario,
  onProcess,
}: {
  model: LoadedProject;
  process: ProcessT;
  scenario?: Scenario;
  onScenario: (id?: string) => void;
  onProcess: (id: string) => void;
}) {
  const parents = callers(model);
  const chain: ProcessT[] = [];
  for (
    let id = parents.get(process.id)?.[0];
    id && chain.length < 6;
    id = parents.get(id)?.[0]
  ) {
    const p = model.processes.find((x) => x.id === id);
    if (!p || chain.includes(p)) break;
    chain.unshift(p);
  }
  const domainId =
    model.inventory.flows.find((f) => f.id === process.id)?.domain ??
    process.domain;
  const domain = model.catalog.domains.find((d) => d.id === domainId);
  return (
    <div className="proc-head">
      <div className="crumbs">
        {domain?.name ?? domainId}
        {chain.map((p) => (
          <span key={p.id}>
            {" "}
            <span>/</span>{" "}
            <button className="crumb" onClick={() => onProcess(p.id)}>
              {p.name}
            </button>
          </span>
        ))}{" "}
        <span>/</span> <b>{process.name}</b>
      </div>
      <div className="title-row">
        <h1>{process.name}</h1>
        <span className="meta">
          {process.steps.length} steps · {process.scenarios.length} scenarios
          {process.questions.length
            ? ` · ${process.questions.length} open questions`
            : ""}
        </span>
        <span className="spacer" />
        <Legend />
      </div>
      <div className="chips" role="group" aria-label="Scenarios">
        <button
          className={`chip-btn${!scenario ? " on" : ""}`}
          aria-pressed={!scenario}
          onClick={() => onScenario(undefined)}
        >
          All steps
        </button>
        {process.scenarios.map((s) => (
          <button
            key={s.id}
            className={`chip-btn o-${s.outcome}${scenario?.id === s.id ? " on" : ""}`}
            aria-pressed={scenario?.id === s.id}
            title={s.summary}
            onClick={() => onScenario(scenario?.id === s.id ? undefined : s.id)}
          >
            <span className="dot" aria-hidden="true" />
            {s.name}
          </button>
        ))}
      </div>
    </div>
  );
}

function Brand() {
  return (
    <div className="brand" title="Shikumi 仕組み">
      <img className="brand-kanji" src={kanjiSvg} alt="仕組み" />
      <img className="brand-word" src={wordmarkSvg} alt="Shikumi" />
    </div>
  );
}

/**
 * The viewer, on the files given to setModelFiles (remount it with a new `key` after a change).
 * `topRight` is the host's own controls (the hosted app's account menu); `empty` replaces the
 * no-models message.
 */
export function App({ topRight, empty }: { topRight?: ReactNode; empty?: ReactNode } = {}) {
  const [st, setSt] = useState<UrlState>(readHash);
  const set = (patch: Partial<UrlState>) => setSt((s) => ({ ...s, ...patch }));
  useEffect(() => writeHash(st), [st]);

  const projectIds = useMemo(listProjectIds, []);
  const projectId =
    st.project && projectIds.includes(st.project) ? st.project : projectIds[0];
  const model = useMemo(
    () => (projectId ? loadProject(projectId, st.branch) : undefined),
    [projectId, st.branch],
  );
  const branches = projectId ? branchSlugs(projectId) : [];
  if (!model)
    return topRight ? (
      <div className="app">
        <header className="top">
          <Brand />
          <span className="spacer" />
          {topRight}
        </header>
        <div className="empty">{empty ?? "No models yet."}</div>
      </div>
    ) : (
      <div className="empty">No models found. Register a model directory with <code>shikumi models add &lt;dir&gt;</code>.</div>
    );

  const view =
    st.view === "entity" || st.view === "catalogue" || (st.view === "concept" && model.concepts.length) || (st.view === "findings" && (model.findings.length || model.issues.length)) || (st.view === "changes" && model.branch)
      ? st.view
      : "process";
  const process = model.processes.find((p) => p.id === st.process);
  const flowStub = !process
    ? model.inventory.flows.find((f) => f.id === st.process)
    : undefined;
  const shownProcess = process ?? (flowStub ? undefined : model.processes[0]);
  const scenario = shownProcess?.scenarios.find((s) => s.id === st.scenario);
  const step = shownProcess?.steps.find((s) => s.id === st.step);
  const entity = model.entities.find((e) => e.id === st.entity);
  const entityStub = !entity
    ? model.inventory.entities.find((e) => e.id === st.entity)
    : undefined;
  const shownEntity = entity ?? (entityStub ? undefined : model.entities[0]);

  const openProcess = (id: string) =>
    set({ view: "process", process: id, scenario: undefined, step: undefined });
  const openEntity = (id: string) => set({ view: "entity", entity: id });
  /** Open a model element named by a ref (process:, step:, entity:, concept:, move:). */
  const openRef = (ref: string) => {
    const [kind, ...rest] = ref.split(":");
    const id = rest.join(":");
    if (kind === "process") openProcess(id);
    else if (kind === "step") {
      const [p, s] = id.split("/");
      set({ view: "process", process: p, step: s, scenario: undefined });
    } else if (kind === "entity") openEntity(id);
    else if (kind === "concept") set({ view: "concept", concept: id, move: undefined, ctab: undefined });
    else if (kind === "move") {
      const c = id.slice(0, id.indexOf("/"));
      set({ view: "concept", concept: c, move: id.slice(id.indexOf("/") + 1), ctab: undefined });
    }
  };

  return (
    <div className="app">
      <header className="top">
        <Brand />
        {projectIds.length > 1 ? (
          <select
            value={projectId}
            onChange={(e) => setSt({ project: e.target.value })}
            aria-label="Project"
          >
            {projectIds.map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        ) : (
          <span className="proj">{model.project.name}</span>
        )}
        <nav className="tabs" aria-label="Views">
          {(
            [
              ["process", "Processes"],
              ["entity", "Entities"],
              ...(model.concepts.length ? ([["concept", "Concepts"]] as const) : []),
              ...(model.findings.length || model.issues.length ? ([["findings", "Findings"]] as const) : []),
              ["catalogue", "Catalogue"],
              ...(model.branch ? ([["changes", "Changes"]] as const) : []),
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              className={view === v ? "on" : ""}
              aria-current={view === v ? "page" : undefined}
              onClick={() => set({ view: v })}
            >
              {label}
            </button>
          ))}
        </nav>
        <span className="spacer" />
        {branches.length > 0 && (
          <label className="branch-pick">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="6" cy="5" r="2" />
              <circle cx="6" cy="19" r="2" />
              <circle cx="18" cy="8" r="2" />
              <path d="M6 7v10M18 10c0 4-6 3-11 7" />
            </svg>
            <select
              value={model.branch?.slug ?? ""}
              aria-label="Branch"
              onChange={(e) =>
                set({ branch: e.target.value || undefined, view: e.target.value ? "changes" : view === "changes" ? "process" : view })
              }
            >
              <option value="">{model.project.repo.ref} (base)</option>
              {branches.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>
        )}
        {model.branch ? (
          <span className="ref" title={`${model.branch.meta.ref} @ ${model.branch.meta.head}`}>
            <span className={`live${model.branch.meta.verifiedAt === model.branch.meta.head ? "" : " off"}`} aria-hidden="true" />
            {model.branch.meta.head.slice(0, 7)}
            {model.branch.meta.verifiedAt === model.branch.meta.head ? " · verified" : " · not verified"}
          </span>
        ) : (
        <span className="ref" title={model.project.repo.verifiedAt}>
          <span
            className={`live${model.project.repo.verifiedAt ? "" : " off"}`}
            aria-hidden="true"
          />
          {model.project.repo.ref} ·{" "}
          {model.project.repo.verifiedAt?.slice(0, 7) ?? "not verified"}
          {model.project.repo.verifiedAt ? " · verified" : ""}
          {model.linesSha &&
            model.linesSha !== model.project.repo.verifiedAt && (
              <span className="warn">
                {" "}
                · lines from {model.linesSha.slice(0, 7)}
              </span>
            )}
        </span>
        )}
        {topRight}
      </header>

      {model.problems.length > 0 && (
        <div className="problems">
          <strong>
            The model does not parse — run `shikumi check {projectId}`.
          </strong>
          <ul>
            {model.problems.slice(0, 8).map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {view === "changes" && model.branch ? (
        <div className="main scroll">
          <BranchView
            model={model}
            onProcess={openProcess}
            onStep={(p, s) => set({ view: "process", process: p, step: s, scenario: undefined })}
          />
        </div>
      ) : view === "concept" ? (
        <div className="main">
          <ConceptView
            model={model}
            concept={st.concept}
            move={st.move}
            tab={st.ctab}
            onConcept={(id) => set({ concept: id, move: undefined, ctab: undefined })}
            onMove={(key) => set({ move: key })}
            onTab={(t) => set({ ctab: t === "relations" ? t : undefined, move: undefined })}
            onEntity={openEntity}
            onStep={(p, s) => set({ view: "process", process: p, step: s, scenario: undefined })}
            onFinding={(id) => set({ view: "findings", finding: id, ftab: undefined })}
            onIssues={(ref) => set({ view: "findings", ftab: "issues", iref: ref })}
            onRef={openRef}
          />
        </div>
      ) : view === "findings" ? (
        <div className="main">
          <FindingsView
            model={model}
            finding={st.finding}
            tab={st.ftab}
            refFilter={st.iref}
            onFinding={(id) => set({ finding: id, ftab: undefined })}
            onTab={(t) => set({ ftab: t === "issues" ? t : undefined })}
            onRefFilter={(r) => set({ iref: r })}
            onRef={openRef}
          />
        </div>
      ) : view === "catalogue" ? (
        <div className="main scroll">
          <CatalogueView
            model={model}
            domain={st.domain}
            onDomain={(id) => set({ domain: id })}
            onFlow={openProcess}
            onEntity={openEntity}
          />
        </div>
      ) : view === "process" ? (
        <div className="main">
          <Navigator
            model={model}
            mode="flows"
            selected={process?.id ?? flowStub?.id ?? shownProcess?.id}
            onMode={(m) => m === "entities" && set({ view: "entity" })}
            onPick={openProcess}
          />
          {shownProcess ? (
            <>
              <div className="center">
                <ProcessHeader
                  model={model}
                  process={shownProcess}
                  scenario={scenario}
                  onScenario={(id) => set({ scenario: id, step: undefined })}
                  onProcess={openProcess}
                />
                <div className="canvas">
                  <ReactFlowProvider>
                    <ProcessView
                      key={shownProcess.id}
                      model={model}
                      process={shownProcess}
                      scenario={scenario}
                      selected={step?.id}
                      onSelect={(id) => set({ step: id })}
                      onDrill={openProcess}
                    />
                  </ReactFlowProvider>
                </div>
              </div>
              <aside className="side">
                {step ? (
                  <StepInspector
                    model={model}
                    process={shownProcess}
                    step={step}
                    onSelect={(id) => set({ step: id })}
                    onEntity={openEntity}
                    onDrill={openProcess}
                  />
                ) : (
                  <ProcessOverview
                    model={model}
                    process={shownProcess}
                    scenario={scenario}
                    onSelect={(id) => set({ step: id })}
                  />
                )}
              </aside>
            </>
          ) : flowStub ? (
            <div className="center scroll">
              <FlowOutline
                model={model}
                flow={flowStub}
                onStep={(p, s) =>
                  set({
                    view: "process",
                    process: p,
                    step: s,
                    scenario: undefined,
                  })
                }
              />
            </div>
          ) : (
            <div className="empty">Nothing to show.</div>
          )}
        </div>
      ) : (
        <div className="main">
          <Navigator
            model={model}
            mode="entities"
            selected={entity?.id ?? entityStub?.id ?? shownEntity?.id}
            onMode={(m) => m === "flows" && set({ view: "process" })}
            onPick={openEntity}
          />
          {shownEntity ? (
            <ReactFlowProvider>
              <EntityView
                model={model}
                entity={shownEntity}
                onStep={(p, s) => set({ view: "process", process: p, step: s })}
              />
            </ReactFlowProvider>
          ) : entityStub ? (
            <div className="center scroll">
              <EntityOutline model={model} entity={entityStub} />
            </div>
          ) : (
            <div className="empty">Nothing to show.</div>
          )}
        </div>
      )}
    </div>
  );
}
