/**
 * Changes: what a branch does to the business, against the base model — its summary, the
 * commits since the merge base, and every flow it adds, changes or removes, each change
 * tied to the commits that made it.
 */
import type { LoadedProject } from "./model.ts";

export function BranchView({
  model,
  onProcess,
  onStep,
}: {
  model: LoadedProject;
  onProcess: (id: string) => void;
  onStep: (process: string, step: string) => void;
}) {
  const br = model.branch!;
  const m = br.meta;
  const names = new Map(
    [...model.processes, ...br.removedProcesses].map((p) => [p.id, p.name]),
  );
  const touched = [...br.diff.entries()].filter(([, d]) => d.status !== "same");
  const byCommit = new Map<string, number>();
  for (const c of m.changes)
    for (const sha of c.commits)
      byCommit.set(sha.slice(0, 7), (byCommit.get(sha.slice(0, 7)) ?? 0) + 1);
  const date = (iso: string) =>
    new Date(iso).toLocaleString(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    });

  return (
    <div className="catalogue">
      <div className="cat-intro">
        <div>
          <div className="crumbs">
            {model.project.name} <span>/</span> <b>branch</b>
          </div>
          <h1>{m.branch}</h1>
          <p>{m.summary}</p>
        </div>
        <div className="stats">
          <div className="stat">
            <span>Flows touched</span>
            <b>{touched.length + br.removedProcesses.length}</b>
            <span>
              {touched.filter(([, d]) => d.status === "added").length} new ·{" "}
              {br.removedProcesses.length} removed
            </span>
          </div>
          <div className="stat">
            <span>Commits</span>
            <b>{m.commits.length}</b>
            <span>since {m.base.mergeBase.slice(0, 7)}</span>
          </div>
          <div className="stat">
            <span>Head</span>
            <b className="mono-b">{m.head.slice(0, 7)}</b>
            <span>
              {m.verifiedAt === m.head
                ? "anchors verified"
                : "anchors not verified at head"}
            </span>
          </div>
        </div>
      </div>

      <div className="branch-grid">
        <section className="table-panel">
          <div className="table-head">
            <h2>What changed</h2>
            <span className="muted">
              base <code>{m.base.ref}</code> → <code>{m.ref}</code>
            </span>
          </div>
          <ul className="change-rows">
            {m.changes.map((c, i) => (
              <li key={i}>
                <span className={`ck ck-${c.kind}`}>{c.kind}</span>
                <div>
                  <div className="cr-where">
                    {c.process ? (
                      <button
                        className="link"
                        onClick={() =>
                          c.step
                            ? onStep(c.process!, c.step)
                            : onProcess(c.process!)
                        }
                      >
                        {names.get(c.process) ?? c.process}
                        {c.step
                          ? ` › ${model.processes.find((p) => p.id === c.process)?.steps.find((s) => s.id === c.step)?.name ?? c.step}`
                          : ""}
                      </button>
                    ) : (
                      <span>{c.entity ? `Entity ${c.entity}` : "Catalog"}</span>
                    )}
                    {c.confidence !== "confirmed" && (
                      <span className={`conf conf-${c.confidence}`}>
                        {c.confidence}
                      </span>
                    )}
                  </div>
                  <div className="cr-summary">{c.summary}</div>
                  <div className="cr-commits">
                    {c.commits.map((sha) => (
                      <code key={sha}>{sha.slice(0, 7)}</code>
                    ))}
                  </div>
                </div>
              </li>
            ))}
            {touched
              .filter(([id]) => !m.changes.some((c) => c.process === id))
              .map(([id, d]) => (
                <li key={id}>
                  <span className={`ck ck-${d.status}`}>{d.status}</span>
                  <div>
                    <div className="cr-where">
                      <button className="link" onClick={() => onProcess(id)}>
                        {names.get(id) ?? id}
                      </button>
                    </div>
                    <div className="cr-summary muted">
                      Differs from the base; branch.json names no change for it.
                    </div>
                  </div>
                </li>
              ))}
            {!m.changes.length && !touched.length && (
              <li className="muted">No flow changes on this branch.</li>
            )}
          </ul>
          {m.questions.length > 0 && (
            <div className="branch-questions">
              <h3>Open questions</h3>
              <ul className="questions">
                {m.questions.map((q) => (
                  <li key={q.id}>{q.text}</li>
                ))}
              </ul>
            </div>
          )}
        </section>

        <section className="table-panel">
          <div className="table-head">
            <h2>Commits</h2>
            <span className="muted">newest first</span>
          </div>
          <ol className="timeline">
            {m.commits.map((c) => (
              <li
                key={c.sha}
                className={byCommit.has(c.sha.slice(0, 7)) ? "hit" : ""}
              >
                <span className="tl-dot" aria-hidden="true" />
                <div>
                  <div className="tl-subject">{c.subject}</div>
                  <div className="tl-meta">
                    <code>{c.sha.slice(0, 7)}</code> · {date(c.date)}
                    {byCommit.has(c.sha.slice(0, 7)) &&
                      ` · ${byCommit.get(c.sha.slice(0, 7))} flow change${byCommit.get(c.sha.slice(0, 7)) === 1 ? "" : "s"}`}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
