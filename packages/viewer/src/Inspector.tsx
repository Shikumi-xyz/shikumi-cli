/** Right-hand panel: the selected step, or the process overview when none is selected. */
import Markdown from "react-markdown";
import type { ReactNode } from "react";
import { KIND_LABEL } from "./nodes.tsx";
import {
  anchorLine,
  byId,
  type Anchor,
  type Confidence,
  type LoadedProject,
  type ProcessT,
  type Scenario,
  type Step,
} from "./model.ts";

export function ConfBadge({ c }: { c?: Confidence }) {
  if (!c || c === "confirmed") return null;
  return (
    <span
      className={`conf conf-${c}`}
      title={c === "inferred" ? "Deduced, not read in the code" : "A known gap"}
    >
      {c}
    </span>
  );
}

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count?: number;
  children: ReactNode;
}) {
  return (
    <section>
      <h3>
        {title}
        {count !== undefined && <span className="count">{count}</span>}
      </h3>
      {children}
    </section>
  );
}

export function Anchors({
  model,
  anchors,
}: {
  model: LoadedProject;
  anchors: Anchor[];
}) {
  if (!anchors.length) return <p className="muted">No code anchor.</p>;
  return (
    <ul className="anchors">
      {anchors.map((a, i) => {
        const line = anchorLine(model, a);
        const loc = `${a.path}${line ? `:${line}` : ""}`;
        return (
          <li key={i}>
            <button
              className="loc"
              title={`Copy · at ${model.project.repo.ref} ${model.linesSha?.slice(0, 9) ?? ""}`}
              onClick={() => navigator.clipboard?.writeText(loc)}
            >
              <span className="dir">
                {a.path.slice(0, a.path.lastIndexOf("/") + 1)}
              </span>
              <span className="file">
                {a.path.slice(a.path.lastIndexOf("/") + 1)}
              </span>
              {line && <span className="line">:{line}</span>}
            </button>
            <div className="anchor-meta">
              <span className={`akind ak-${a.kind}`}>{a.kind}</span>
              {a.symbol && <code>{a.symbol}</code>}
              {a.endpoint && <code className="ep">{a.endpoint}</code>}
            </div>
            {a.note && <div className="muted small">{a.note}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export function StepInspector({
  model,
  process,
  step,
  onSelect,
  onEntity,
  onDrill,
}: {
  model: LoadedProject;
  process: ProcessT;
  step: Step;
  onSelect: (id: string) => void;
  onEntity: (id: string) => void;
  onDrill: (id: string) => void;
}) {
  const actors = byId(model.catalog.actors);
  const gates = byId(model.catalog.gates);
  const rules = byId(model.catalog.rules);
  const sources = byId(model.catalog.sources);
  const entities = byId(model.entities);
  const steps = byId(process.steps);
  const actor = actors.get(step.actor);
  const touches = [
    ...step.reads.map((t) => ({ ...t, mode: "reads" as const })),
    ...step.writes.map((t) => ({ ...t, mode: "writes" as const })),
  ];
  const questions = process.questions.filter((q) => q.about.includes(step.id));

  return (
    <div className="inspector">
      <div className="insp-head">
        <span className={`kind-pill k-${step.kind}`}>
          {KIND_LABEL[step.kind]}
        </span>
        <span className="actor-pill">{actor?.name ?? step.actor}</span>
        <ConfBadge c={step.confidence} />
      </div>
      <h2>{step.name}</h2>
      <code className="muted small">{step.id}</code>
      {step.confidence !== "confirmed" && (
        <div className={`conf-banner conf-${step.confidence}`}>
          {step.confidence === "inferred"
            ? "Inferred — deduced from the surroundings, not read in the code."
            : "Unknown — a known gap in the model."}
        </div>
      )}
      <p className="summary">{step.summary}</p>
      {step.details && (
        <div className="md">
          <Markdown>{step.details}</Markdown>
        </div>
      )}
      {step.subprocess && (
        <p>
          Expands into{" "}
          {model.project.processes.includes(step.subprocess) ? (
            <button className="link" onClick={() => onDrill(step.subprocess!)}>
              {step.subprocess} →
            </button>
          ) : (
            <>
              <code>{step.subprocess}</code>{" "}
              <span className="muted">(not modelled yet)</span>
            </>
          )}
        </p>
      )}

      {step.returns && (
        <p>
          Returns to <code>{step.returns}</code>{" "}
          <span className="muted">in the calling process</span>
        </p>
      )}

      {step.next && (
        <Section title="Next">
          <button className="link" onClick={() => onSelect(step.next!)}>
            {steps.get(step.next)?.name ?? step.next}
          </button>
        </Section>
      )}

      {step.branches.length > 0 && (
        <Section title="Branches" count={step.branches.length}>
          <ul className="branches">
            {step.branches.map((b) => (
              <li key={b.id}>
                <div>
                  <strong>{b.label}</strong> →{" "}
                  <button className="link" onClick={() => onSelect(b.to)}>
                    {steps.get(b.to)?.name ?? b.to}
                  </button>
                </div>
                {b.condition && <code className="cond">{b.condition}</code>}
                {b.anchors.length > 0 && (
                  <Anchors model={model} anchors={b.anchors} />
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      {step.gates.length > 0 && (
        <Section title="Gates" count={step.gates.length}>
          <ul className="cards">
            {step.gates.map((id) => {
              const g = gates.get(id);
              if (!g) return <li key={id}>Unknown gate {id}</li>;
              return (
                <li key={id} className={`risk-${g.risk}`}>
                  <div className="card-head">
                    <code>{g.name}</code>
                    <span className="tag">{g.kind}</span>
                    {g.risk !== "none" && (
                      <span className={`tag risk risk-${g.risk}`}>
                        {g.risk}
                      </span>
                    )}
                    <ConfBadge c={g.confidence} />
                  </div>
                  <div className="small">{g.effect}</div>
                  <div className="muted small">read by {g.owner}</div>
                  {g.anchors.length > 0 && (
                    <Anchors model={model} anchors={g.anchors} />
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {step.rules.length > 0 && (
        <Section title="Rules" count={step.rules.length}>
          <ul className="cards">
            {step.rules.map((id) => {
              const r = rules.get(id);
              if (!r) return <li key={id}>Unknown rule {id}</li>;
              return (
                <li key={id}>
                  <div className="card-head">
                    <strong>{r.name}</strong>
                    <ConfBadge c={r.confidence} />
                  </div>
                  <div className="small">{r.statement}</div>
                  {r.why && <div className="muted small why">Why: {r.why}</div>}
                  {r.sources.length > 0 && (
                    <ul className="sources">
                      {r.sources.map((sid) => {
                        const s = sources.get(sid);
                        return (
                          <li key={sid}>
                            <span className="tag">{s?.kind ?? "?"}</span>{" "}
                            {s?.title ?? sid}
                            {s && <code className="muted small"> {s.ref}</code>}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {r.anchors.length > 0 && (
                    <Anchors model={model} anchors={r.anchors} />
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {touches.length > 0 && (
        <Section title="Entities" count={touches.length}>
          <ul className="touches">
            {touches.map((t, i) => (
              <li key={i}>
                <span className={`mode mode-${t.mode}`}>{t.mode}</span>{" "}
                <button className="link" onClick={() => onEntity(t.entity)}>
                  {entities.get(t.entity)?.name ?? t.entity}
                </button>
                {(t.from || t.to) && (
                  <span className="transition">
                    {t.from === "*" ? (
                      <span className="muted">any state</span>
                    ) : t.from ? (
                      <code>{t.from}</code>
                    ) : (
                      <span className="muted">new</span>
                    )}{" "}
                    →{" "}
                    {t.to ? (
                      <code>{t.to}</code>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </span>
                )}
                {t.fields.length > 0 && (
                  <div className="small">
                    sets <code>{t.fields.join(", ")}</code>
                  </div>
                )}
                {t.note && <div className="muted small">{t.note}</div>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Code" count={step.anchors.length}>
        <Anchors model={model} anchors={step.anchors} />
      </Section>

      {questions.length > 0 && (
        <Section title="Open questions" count={questions.length}>
          <ul className="questions">
            {questions.map((q) => (
              <li key={q.id}>{q.text}</li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

export function ProcessOverview({
  model,
  process,
  scenario,
  onSelect,
}: {
  model: LoadedProject;
  process: ProcessT;
  scenario?: Scenario;
  onSelect: (id: string) => void;
}) {
  const steps = byId(process.steps);
  const low = process.steps.filter((s) => s.confidence !== "confirmed");
  const br = model.branch;
  const diff = br?.diff.get(process.id);
  const changes = br?.meta.changes.filter((c) => c.process === process.id) ?? [];
  const commits = new Map(br?.meta.commits.map((c) => [c.sha, c]) ?? []);
  const commitOf = (sha: string) => commits.get(sha) ?? [...commits.values()].find((c) => c.sha.startsWith(sha));
  return (
    <div className="inspector">
      {br && diff && diff.status !== "same" && (
        <section className="branch-box">
          <div className="insp-head">
            <span className={`nav-change ${diff.status}`}>{diff.status === "added" ? "new on branch" : "changed on branch"}</span>
            <code className="small">{br.meta.branch}</code>
          </div>
          {changes.length > 0 ? (
            <ul className="change-list">
              {changes.map((c, i) => (
                <li key={i}>
                  <span className={`ck ck-${c.kind}`}>{c.kind}</span>{" "}
                  {c.step && steps.has(c.step) ? (
                    <button className="link" onClick={() => onSelect(c.step!)}>
                      {steps.get(c.step)!.name}
                    </button>
                  ) : (
                    c.step && <code className="small">{c.step}</code>
                  )}
                  <div>{c.summary}</div>
                  {c.commits.map((sha) => (
                    <div key={sha} className="commit small">
                      <code>{sha.slice(0, 7)}</code> {commitOf(sha)?.subject}
                    </div>
                  ))}
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">The model differs from the base, but branch.json names no change for it.</p>
          )}
          {diff.steps.size > 0 && (
            <p className="small">
              {[...diff.steps.entries()].map(([id, k], i) => (
                <span key={id}>
                  {i > 0 && " · "}
                  <button className="link" onClick={() => onSelect(id)}>
                    {steps.get(id)?.name ?? id}
                  </button>{" "}
                  <span className="muted">({k === "added" ? "new" : "changed"})</span>
                </span>
              ))}
            </p>
          )}
          {diff.removedSteps.length > 0 && (
            <p className="small">
              <b>Removed:</b> {diff.removedSteps.map((s) => s.name).join(" · ")}
            </p>
          )}
        </section>
      )}
      {scenario ? (
        <>
          <div className="insp-head">
            <span className={`outcome o-${scenario.outcome}`}>
              {scenario.outcome}
            </span>
            <span className="muted small">scenario</span>
          </div>
          <h2>{scenario.name}</h2>
          <p className="summary">{scenario.summary}</p>
          <Section title="Path" count={scenario.path.length}>
            <ol className="path">
              {scenario.path.map((id, i) => {
                const s = steps.get(id);
                return (
                  <li key={i}>
                    <button className="link" onClick={() => onSelect(id)}>
                      {s?.name ?? id}
                    </button>{" "}
                    <ConfBadge c={s?.confidence} />
                  </li>
                );
              })}
            </ol>
          </Section>
        </>
      ) : (
        <>
          <h2>{process.name}</h2>
          <p className="summary">{process.summary}</p>
          <p className="small">
            <strong>Trigger:</strong> {process.trigger}
          </p>
          <p className="muted small">
            {process.steps.length} steps · {process.scenarios.length} scenarios
            · click a step to inspect it
          </p>
        </>
      )}
      {low.length > 0 && (
        <Section title="Below confirmed" count={low.length}>
          <ul className="plain">
            {low.map((s) => (
              <li key={s.id}>
                <button className="link" onClick={() => onSelect(s.id)}>
                  {s.name}
                </button>{" "}
                <ConfBadge c={s.confidence} />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {process.questions.length > 0 && (
        <Section title="Open questions" count={process.questions.length}>
          <ul className="questions">
            {process.questions.map((q) => (
              <li key={q.id}>
                {q.text}
                {q.about.length > 0 && (
                  <div className="about">
                    {q.about.map((a) =>
                      steps.has(a) ? (
                        <button
                          key={a}
                          className="link small"
                          onClick={() => onSelect(a)}
                        >
                          {a}
                        </button>
                      ) : (
                        <code key={a} className="small">
                          {a}
                        </code>
                      ),
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
