/**
 * The left pane: every flow (by domain) or every entity (by DB schema) of the project,
 * modelled or outline, with a filter and a coverage bar. Replaces the process dropdown.
 */
import { useMemo, useState } from "react";
import { callers, schemaOf, type LoadedProject } from "./model.ts";

export type NavMode = "flows" | "entities";

interface Item {
  id: string;
  name: string;
  summary?: string;
  modelled: boolean;
  depth: number;
  change?: "added" | "changed";
}
interface Group {
  id: string;
  name: string;
  items: Item[];
}

/** Flows grouped by domain: modelled processes first (each sub-process under its caller), then outlines. */
function flowGroups(model: LoadedProject): Group[] {
  const modelled = new Map(model.processes.map((p) => [p.id, p]));
  const flows = new Map(model.inventory.flows.map((f) => [f.id, f]));
  const parents = callers(model);
  const domainOf = (id: string) =>
    flows.get(id)?.domain ?? modelled.get(id)?.domain ?? "other";
  const children = (id: string) =>
    model.processes
      .filter((p) => parents.get(p.id)?.[0] === id)
      .map((p) => p.id);

  const groups = model.catalog.domains.map((d) => ({
    id: d.id,
    name: d.name,
    items: [] as Item[],
  }));
  const byDomain = new Map(groups.map((g) => [g.id, g]));
  const group = (id: string) => {
    if (!byDomain.has(id)) {
      const g = { id, name: id, items: [] as Item[] };
      groups.push(g);
      byDomain.set(id, g);
    }
    return byDomain.get(id)!;
  };
  const placed = new Set<string>();
  const addTree = (id: string, depth: number) => {
    if (placed.has(id)) return;
    placed.add(id);
    const p = modelled.get(id)!;
    group(domainOf(id)).items.push({
      id,
      name: flows.get(id)?.name ?? p.name,
      summary: p.summary,
      modelled: true,
      depth,
    });
    for (const c of children(id)) addTree(c, depth + 1);
  };
  for (const p of model.processes) if (!parents.has(p.id)) addTree(p.id, 0);
  for (const p of model.processes) addTree(p.id, 0); // a caller loop, if any
  for (const f of [...model.inventory.flows].sort((a, b) =>
    a.name.localeCompare(b.name),
  ))
    if (!modelled.has(f.id))
      group(f.domain).items.push({
        id: f.id,
        name: f.name,
        summary: f.summary,
        modelled: false,
        depth: 0,
      });
  return groups.filter((g) => g.items.length);
}

/** Entities grouped by the schema their table lives in; modelled ones first. */
function entityGroups(model: LoadedProject): Group[] {
  const modelled = new Map(model.entities.map((e) => [e.id, e]));
  const groups = new Map<string, Group>();
  const add = (schema: string, it: Item) => {
    if (!groups.has(schema))
      groups.set(schema, { id: schema, name: schema, items: [] });
    groups.get(schema)!.items.push(it);
  };
  const stubs = new Map(model.inventory.entities.map((e) => [e.id, e]));
  for (const e of model.entities)
    add(schemaOf(e.table ?? stubs.get(e.id)?.table), {
      id: e.id,
      name: e.name,
      summary: e.summary,
      modelled: true,
      depth: 0,
    });
  for (const e of model.inventory.entities)
    if (!modelled.has(e.id))
      add(schemaOf(e.table), {
        id: e.id,
        name: e.name,
        summary: e.summary,
        modelled: false,
        depth: 0,
      });
  return [...groups.values()]
    .map((g) => ({
      ...g,
      items: [...g.items].sort(
        (a, b) =>
          Number(b.modelled) - Number(a.modelled) ||
          a.name.localeCompare(b.name),
      ),
    }))
    .sort(
      (a, b) =>
        b.items.filter((i) => i.modelled).length -
          a.items.filter((i) => i.modelled).length ||
        b.items.length - a.items.length,
    );
}

export function Navigator({
  model,
  mode,
  selected,
  onMode,
  onPick,
}: {
  model: LoadedProject;
  mode: NavMode;
  selected?: string;
  onMode: (m: NavMode) => void;
  onPick: (id: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const change = (id: string) => {
    if (mode !== "flows") return undefined;
    const st = model.branch?.diff.get(id)?.status;
    return st === "added" || st === "changed" ? st : undefined;
  };
  const [open, setOpen] = useState<Set<string>>(new Set());
  const groups = useMemo(
    () => (mode === "flows" ? flowGroups(model) : entityGroups(model)),
    [model, mode],
  );
  const all = groups.flatMap((g) => g.items);
  const done = all.filter((i) => i.modelled).length;
  const q = filter.trim().toLowerCase();
  const holds = (g: Group) => g.items.some((i) => i.id === selected);
  const flowCount = new Set([
    ...model.inventory.flows.map((f) => f.id),
    ...model.processes.map((p) => p.id),
  ]).size;
  const entityCount = new Set([
    ...model.inventory.entities.map((e) => e.id),
    ...model.entities.map((e) => e.id),
  ]).size;

  return (
    <aside className="nav">
      <div className="nav-head">
        <div className="seg" role="tablist" aria-label="List">
          <button
            role="tab"
            aria-selected={mode === "flows"}
            className={mode === "flows" ? "on" : ""}
            onClick={() => onMode("flows")}
          >
            Flows <span className="n">{flowCount}</span>
          </button>
          <button
            role="tab"
            aria-selected={mode === "entities"}
            className={mode === "entities" ? "on" : ""}
            onClick={() => onMode("entities")}
          >
            Entities <span className="n">{entityCount}</span>
          </button>
        </div>
        <label className="filter">
          <svg
            width="15"
            height="15"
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
            placeholder={mode === "flows" ? "Filter flows" : "Filter entities"}
            aria-label={mode === "flows" ? "Filter flows" : "Filter entities"}
          />
        </label>
        <div className="coverage">
          <div className="coverage-text">
            <span>
              <b>{done}</b> modelled · {all.length - done} outline
            </span>
            <span>
              {all.length ? Math.round((done / all.length) * 100) : 0}%
            </span>
          </div>
          <div className="bar">
            <div
              style={{
                width: `${all.length ? (done / all.length) * 100 : 0}%`,
              }}
            />
          </div>
        </div>
      </div>
      <div className="nav-list">
        {groups.map((g) => {
          const items = q
            ? g.items.filter((i) =>
                `${i.name} ${i.summary ?? ""} ${i.id}`
                  .toLowerCase()
                  .includes(q),
              )
            : g.items;
          if (!items.length) return null;
          const changed = g.items.filter((i) => change(i.id)).length;
          const expanded =
            !!q || open.has(g.id) || (!open.has(`-${g.id}`) && (holds(g) || changed > 0));
          const m = g.items.filter((i) => i.modelled).length;
          return (
            <div key={g.id} className="nav-group">
              <button
                className="nav-group-head"
                aria-expanded={expanded}
                onClick={() =>
                  setOpen((s) => {
                    const n = new Set(s);
                    if (expanded) {
                      n.delete(g.id);
                      n.add(`-${g.id}`);
                    } else {
                      n.add(g.id);
                      n.delete(`-${g.id}`);
                    }
                    return n;
                  })
                }
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  aria-hidden="true"
                >
                  <path d={expanded ? "m6 9 6 6 6-6" : "m9 6 6 6-6 6"} />
                </svg>
                <span className="gname">{g.name}</span>
                {changed > 0 && <span className="nav-change changed" title="Changed on this branch">{changed}</span>}
                <span className="gcount">
                  {m ? `${m} / ${g.items.length}` : g.items.length}
                </span>
              </button>
              {expanded && (
                <ul>
                  {items.map((i) => (
                    <li key={i.id}>
                      <button
                        className={`nav-item${i.id === selected ? " on" : ""}${i.modelled ? "" : " outline"}`}
                        style={{ paddingLeft: 28 + (q ? 0 : i.depth) * 16 }}
                        aria-current={i.id === selected ? "page" : undefined}
                        title={i.summary}
                        onClick={() => onPick(i.id)}
                      >
                        <span
                          className={i.modelled ? "pip" : "pip hollow"}
                          aria-hidden="true"
                        />
                        <span className="iname">{i.name}</span>
                        {change(i.id) && <span className={`nav-change ${change(i.id)}`}>{change(i.id) === "added" ? "new" : "changed"}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
