/**
 * Catalogue: what the project has, modelled or not — totals, one card per domain with its
 * coverage, and a table of the flows (or entities) of the chosen domain.
 */
import { useRef, useState } from "react";
import { schemaOf, type LoadedProject } from "./model.ts";

export function CatalogueView({
  model,
  domain,
  onDomain,
  onFlow,
  onEntity,
}: {
  model: LoadedProject;
  domain?: string;
  onDomain: (id?: string) => void;
  onFlow: (id: string) => void;
  onEntity: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const table = useRef<HTMLElement>(null);
  const [tab, setTab] = useState<"flows" | "entities">("flows");
  const modelled = new Set(model.processes.map((p) => p.id));
  const modelledEntities = new Set(model.entities.map((e) => e.id));
  const flows = model.inventory.flows;
  const actors = new Map(model.catalog.actors.map((a) => [a.id, a.name]));
  const anchorCount = Object.keys(model.lines).length;
  const domains = model.catalog.domains
    .map((d) => {
      const fs = flows.filter((f) => f.domain === d.id);
      return {
        ...d,
        flows: fs,
        done: fs.filter((f) => modelled.has(f.id)).length,
      };
    })
    .filter((d) => d.flows.length);
  const current = domains.find((d) => d.id === domain);
  const q = filter.trim().toLowerCase();
  const rows = (current ? current.flows : flows).filter(
    (f) => !q || `${f.name} ${f.summary} ${f.id}`.toLowerCase().includes(q),
  );
  const entities = model.inventory.entities.filter(
    (e) =>
      !q ||
      `${e.name} ${e.table ?? ""} ${e.summary ?? ""}`.toLowerCase().includes(q),
  );
  const short = (path: string) => path.split("/").slice(-1)[0];

  return (
    <div className="catalogue">
      <div className="cat-intro">
        <div>
          <h1>Catalogue</h1>
          <p>
            Every flow and entity found in the {model.project.name} code. A
            filled dot is modelled step by step; a hollow one is an outline: a
            name, a summary and where it starts in the code.
          </p>
        </div>
        <div className="stats">
          <div className="stat">
            <span>Flows</span>
            <b>{flows.length}</b>
            <span>
              <em>{flows.filter((f) => modelled.has(f.id)).length}</em> modelled
            </span>
          </div>
          <div className="stat">
            <span>Entities</span>
            <b>{model.inventory.entities.length}</b>
            <span>
              <em>
                {
                  model.inventory.entities.filter((e) =>
                    modelledEntities.has(e.id),
                  ).length
                }
              </em>{" "}
              modelled
            </span>
          </div>
          <div className="stat">
            <span>Code links</span>
            <b>{anchorCount}</b>
            <span>
              verified at {model.project.repo.verifiedAt?.slice(0, 7) ?? "—"}
            </span>
          </div>
        </div>
      </div>

      <section className="cards-grid" aria-label="Domains">
        {domains.map((d) => (
          <button
            key={d.id}
            className={`domain-card${d.id === domain ? " on" : ""}`}
            aria-pressed={d.id === domain}
            onClick={() => {
              setTab("flows");
              onDomain(d.id === domain ? undefined : d.id);
              requestAnimationFrame(() => table.current?.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
            }}
          >
            <span className="dc-head">
              <span className="dc-name">{d.name}</span>
              <span className="dc-count">
                {d.done ? `${d.done} / ` : ""}
                {d.flows.length} {d.flows.length === 1 ? "flow" : "flows"}
              </span>
            </span>
            <span className="bar">
              <span style={{ width: `${(d.done / d.flows.length) * 100}%` }} />
            </span>
            <span className="dc-sample">
              {d.flows
                .slice(0, 4)
                .map((f) => f.name)
                .join(" · ")}
            </span>
          </button>
        ))}
      </section>

      <section className="table-panel" ref={table}>
        <div className="table-head">
          <div className="seg small" role="tablist" aria-label="Table">
            <button
              role="tab"
              aria-selected={tab === "flows"}
              className={tab === "flows" ? "on" : ""}
              onClick={() => setTab("flows")}
            >
              Flows
            </button>
            <button
              role="tab"
              aria-selected={tab === "entities"}
              className={tab === "entities" ? "on" : ""}
              onClick={() => setTab("entities")}
            >
              Entities
            </button>
          </div>
          <h2>
            {tab === "flows"
              ? (current?.name ?? "All domains")
              : "All entities"}
          </h2>
          <span className="muted">
            {tab === "flows"
              ? `${rows.length} flows · ${rows.filter((f) => modelled.has(f.id)).length} modelled`
              : `${entities.length} entities`}
          </span>
          {current && tab === "flows" && (
            <button className="link" onClick={() => onDomain(undefined)}>
              Show all domains
            </button>
          )}
          <span className="spacer" />
          <label className="filter">
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            <input
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Filter"
              aria-label="Filter the table"
            />
          </label>
        </div>
        <div className="table-scroll">
          {tab === "flows" ? (
            <table>
              <thead>
                <tr>
                  <th>Flow</th>
                  <th>Who</th>
                  <th>Starts in code</th>
                  <th>Note</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.id}>
                    <td>
                      <button
                        className="row-link"
                        onClick={() => onFlow(f.id)}
                        title={f.summary}
                      >
                        <span
                          className={modelled.has(f.id) ? "pip" : "pip hollow"}
                          aria-hidden="true"
                        />
                        {f.name}
                      </button>
                    </td>
                    <td className="muted">
                      {f.actors.map((a) => actors.get(a) ?? a).join(", ")}
                    </td>
                    <td className="mono">
                      {f.entry[0]
                        ? `${short(f.entry[0].path)}${f.entry[0].symbol ? ` › ${f.entry[0].symbol}` : ""}`
                        : "—"}
                    </td>
                    <td className="note-cell">{f.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Entity</th>
                  <th>Table</th>
                  <th>Owner</th>
                  <th>Summary</th>
                </tr>
              </thead>
              <tbody>
                {entities.map((e) => (
                  <tr key={e.id}>
                    <td>
                      <button
                        className="row-link"
                        onClick={() => onEntity(e.id)}
                      >
                        <span
                          className={
                            modelledEntities.has(e.id) ? "pip" : "pip hollow"
                          }
                          aria-hidden="true"
                        />
                        {e.name}
                      </button>
                    </td>
                    <td className="mono">{e.table ?? schemaOf(e.table)}</td>
                    <td className="muted">{e.service}</td>
                    <td className="muted clamp">{e.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
