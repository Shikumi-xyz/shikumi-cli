/**
 * Pages for what the inventory knows only at outline depth: a flow not modelled step by
 * step yet, and an entity with no state machine yet. Both show where they live in the code
 * and how to have them modelled.
 */
import { useState } from "react";
import { Anchors } from "./Inspector.tsx";
import type { Anchor, EntityStub, FlowStub, LoadedProject } from "./model.ts";

function CopyRequest({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <aside className="model-this">
      <h2>Model this</h2>
      <p>
        Ask Claude in the Shikumi repo. It reads the code from these entry
        points, draws the steps, decisions and scenarios, and links each one to
        the line that does it.
      </p>
      <code className="request">{text}</code>
      <button
        onClick={() => {
          void navigator.clipboard?.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        }}
      >
        {done ? "Copied" : "Copy the request"}
      </button>
    </aside>
  );
}

/** Modelled steps that point at the same files: where this flow already meets the model. */
function sameFiles(model: LoadedProject, anchors: Anchor[]) {
  const paths = new Set(anchors.map((a) => a.path));
  const out: {
    process: string;
    processName: string;
    step: string;
    stepName: string;
  }[] = [];
  for (const p of model.processes)
    for (const s of p.steps)
      if (
        [...s.anchors, ...s.branches.flatMap((b) => b.anchors)].some((a) =>
          paths.has(a.path),
        )
      )
        out.push({
          process: p.id,
          processName: p.name,
          step: s.id,
          stepName: s.name,
        });
  return out;
}

export function FlowOutline({
  model,
  flow,
  onStep,
}: {
  model: LoadedProject;
  flow: FlowStub;
  onStep: (process: string, step: string) => void;
}) {
  const domain = model.catalog.domains.find((d) => d.id === flow.domain);
  const actors = new Map(model.catalog.actors.map((a) => [a.id, a]));
  const meets = sameFiles(model, flow.entry);
  return (
    <div className="page">
      <div className="page-main">
        <div className="crumbs">
          {domain?.name ?? flow.domain} <span>/</span> <b>{flow.name}</b>
        </div>
        <div className="badges">
          <span className="outline-badge">Outline · not modelled yet</span>
          <span className="muted">
            {flow.confidence === "confirmed"
              ? "Entry points read in code"
              : `Confidence: ${flow.confidence}`}
          </span>
        </div>
        <h1>{flow.name}</h1>
        <p className="lead">{flow.summary}</p>
        {flow.note && <p className="note">{flow.note}</p>}

        {flow.actors.length > 0 && (
          <section className="panel">
            <h2>Who takes part</h2>
            <div className="chips">
              {flow.actors.map((a) => (
                <span
                  key={a}
                  className={`chip actor-${actors.get(a)?.kind ?? "service"}`}
                  title={actors.get(a)?.summary}
                >
                  {actors.get(a)?.name ?? a}
                </span>
              ))}
            </div>
          </section>
        )}

        <section className="panel">
          <h2>Where it starts in the code</h2>
          <Anchors model={model} anchors={flow.entry} />
        </section>

        {meets.length > 0 && (
          <section className="panel">
            <h2>Modelled steps in the same files</h2>
            <ul className="plain">
              {meets.slice(0, 12).map((m) => (
                <li key={`${m.process}/${m.step}`}>
                  <button
                    className="link"
                    onClick={() => onStep(m.process, m.step)}
                  >
                    {m.processName} › {m.stepName}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
      <CopyRequest text={`add the ${flow.id} process`} />
    </div>
  );
}

export function EntityOutline({
  model,
  entity,
}: {
  model: LoadedProject;
  entity: EntityStub;
}) {
  return (
    <div className="page">
      <div className="page-main">
        <div className="crumbs">
          {entity.table?.split(".")[0] ?? "entities"} <span>/</span>{" "}
          <b>{entity.name}</b>
        </div>
        <div className="badges">
          <span className="outline-badge">Outline · no state machine yet</span>
          <span className="muted">owned by {entity.service}</span>
        </div>
        <h1>{entity.name}</h1>
        {entity.table && <code className="table-name">{entity.table}</code>}
        <p className="lead">
          {entity.summary ?? "No description in the code."}
        </p>
        {entity.note && <p className="note">{entity.note}</p>}
        {entity.states.length > 0 && (
          <section className="panel">
            <h2>Status values</h2>
            <div className="chips">
              {entity.states.map((s) => (
                <code key={s} className="chip state-chip">
                  {s}
                </code>
              ))}
            </div>
          </section>
        )}
        <section className="panel">
          <h2>Where it is defined</h2>
          <Anchors model={model} anchors={entity.anchors} />
        </section>
      </div>
      <CopyRequest text={`model the ${entity.id} entity and its states`} />
    </div>
  );
}
