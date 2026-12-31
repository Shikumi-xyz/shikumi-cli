/**
 * Entity state machine: the entity's states as nodes, and as transitions every
 * step write that names a from/to state, across all processes of the project.
 */
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  MarkerType,
  ReactFlow,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
} from "@xyflow/react";
import { useEffect, useMemo, useState } from "react";
import { Anchors, ConfBadge } from "./Inspector.tsx";
import { layoutStateMachine, type RoutedEdge } from "./layout.ts";
import type { Entity, LoadedProject } from "./model.ts";
import { ANY_STATE } from "@shikumi-xyz/core/schema";
import { AnyNode, InitialNode, StateNode } from "./nodes.tsx";

const nodeTypes = { state: StateNode, initial: InitialNode, any: AnyNode };

/** A label shows at most two step names (each cut at LABEL_CHARS) and "+N more"; all on hover. */
const LABEL_CHARS = 30;
function labelOf(names: string[]) {
  const cut = (n: string) => (n.length > LABEL_CHARS ? `${n.slice(0, LABEL_CHARS - 1)}…` : n);
  const lines = names.slice(0, 2).map(cut);
  if (names.length > 2) lines.push(`+${names.length - 2} more`);
  const longest = Math.max(...lines.map((l) => l.length));
  return { lines, title: names.join("\n"), w: Math.min(230, Math.ceil(longest * 6.9) + 18), h: lines.length * 16 + 8 };
}

/** A polyline with rounded corners through ELK's points. */
function roundedPath(pts: { x: number; y: number }[], r = 8): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const k = Math.min(r, la / 2, lb / 2);
    const s1 = { x: p.x - ((p.x - a.x) / (la || 1)) * k, y: p.y - ((p.y - a.y) / (la || 1)) * k };
    const s2 = { x: p.x + ((b.x - p.x) / (lb || 1)) * k, y: p.y + ((b.y - p.y) / (lb || 1)) * k };
    d += ` L ${s1.x} ${s1.y} Q ${p.x} ${p.y} ${s2.x} ${s2.y}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L ${z.x} ${z.y}`;
}

type RoutedEdgeT = Edge<
  { route: RoutedEdge; lines: string[]; title: string; state: "hot" | "dim" | "plain" },
  "routed"
>;

/** A transition drawn on ELK's own route, its label in the box ELK reserved for it. */
function RoutedTransition({ id, data, markerEnd, style }: EdgeProps<RoutedEdgeT>) {
  if (!data) return null;
  const { route, lines, title, state } = data;
  return (
    <>
      <BaseEdge id={id} path={roundedPath(route.points)} markerEnd={markerEnd} style={style} />
      {route.label && (
        <EdgeLabelRenderer>
          <div
            className={`state-label ${state}`}
            title={title}
            style={{ transform: `translate(${route.label.x}px, ${route.label.y}px)`, width: route.label.w, minHeight: route.label.h }}
          >
            {lines.map((l, i) => (
              <div key={i} className={l.startsWith("+") ? "more" : undefined}>
                {l}
              </div>
            ))}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
const edgeTypes = { routed: RoutedTransition };
const INITIAL = "__initial";
/** Source node of every write whose from is "*" (an update with no state guard). */
const ANY = "__any";

interface Touch {
  process: string;
  processName: string;
  step: string;
  stepName: string;
  mode: "reads" | "writes";
  from?: string;
  to?: string;
  fields: string[];
  note?: string;
}

function touchesOf(model: LoadedProject, entity: Entity): Touch[] {
  const out: Touch[] = [];
  for (const p of model.processes)
    for (const s of p.steps)
      for (const mode of ["reads", "writes"] as const)
        for (const t of s[mode])
          if (t.entity === entity.id)
            out.push({
              process: p.id,
              processName: p.name,
              step: s.id,
              stepName: s.name,
              mode,
              from: t.from,
              to: t.to,
              fields: t.fields,
              note: t.note,
            });
  return out;
}

export function EntityView({
  model,
  entity,
  onStep,
}: {
  model: LoadedProject;
  entity: Entity;
  onStep: (processId: string, stepId: string) => void;
}) {
  const touches = useMemo(() => touchesOf(model, entity), [model, entity]);
  const [selState, setSelState] = useState<string>();
  const [pos, setPos] = useState<Map<string, { x: number; y: number }>>();
  const [routes, setRoutes] = useState<Map<string, RoutedEdge>>();

  const transitions = useMemo(() => {
    const m = new Map<string, { from: string; to: string; steps: Touch[]; label?: ReturnType<typeof labelOf> }>();
    for (const t of touches) {
      if (t.mode !== "writes" || !t.to) continue;
      const from = t.from === ANY_STATE ? ANY : (t.from ?? INITIAL);
      const id = `${from}->${t.to}`;
      const e = m.get(id) ?? { from, to: t.to, steps: [] };
      e.steps.push(t);
      m.set(id, e);
    }
    for (const e of m.values()) e.label = labelOf([...new Set(e.steps.map((s) => s.stepName))]);
    return m;
  }, [touches]);

  const reachedIds = useMemo(
    () => new Set([...transitions.values()].flatMap((t) => [t.from, t.to])),
    [transitions],
  );
  const hasInitial = [...transitions.values()].some((t) => t.from === INITIAL);
  const hasAny = [...transitions.values()].some((t) => t.from === ANY);

  useEffect(() => {
    setSelState(undefined);
    setPos(undefined);
    const nodes = [
      ...(hasInitial ? [{ id: INITIAL, w: 18, h: 18 }] : []),
      ...(hasAny ? [{ id: ANY, w: 96, h: 30 }] : []),
      ...entity.states
        .filter((s) => reachedIds.has(s.id))
        .map((s) => ({ id: s.id, w: 200, h: s.summary ? 78 : 44 })),
    ];
    const edges = [...transitions.entries()].map(([id, t]) => ({
      id,
      from: t.from,
      to: t.to,
      label: t.label && { w: t.label.w, h: t.label.h },
    }));
    let live = true;
    layoutStateMachine(nodes, edges).then((l) => {
      if (!live) return;
      // States no modelled step reaches sit apart, in one row under the machine: in ELK's layout
      // they would take a row of their own at the top and widen it for nothing.
      const laid = [...l.nodes.entries()];
      const bottom = Math.max(0, ...laid.map(([id, p]) => p.y + (nodes.find((n) => n.id === id)?.h ?? 0)));
      const left = Math.min(0, ...laid.map(([, p]) => p.x));
      const right = Math.max(0, ...laid.map(([id, p]) => p.x + (nodes.find((n) => n.id === id)?.w ?? 0)));
      const apart = entity.states.filter((s) => !reachedIds.has(s.id));
      const start = (left + right) / 2 - (apart.length * 224 - 24) / 2;
      apart.forEach((s, i) => l.nodes.set(s.id, { x: start + i * 224, y: bottom + 72 }));
      setRoutes(l.edges);
      setPos(l.nodes);
    });
    return () => {
      live = false;
    };
  }, [entity, transitions, hasInitial, hasAny, reachedIds]);

  // Fit again once the layout is in and the pane has its final width: the first fit can run
  // against a wider canvas and leave the chart cut off at both sides.
  const { fitView } = useReactFlow();
  useEffect(() => {
    if (!pos) return;
    // Fit, but never below 0.75: a machine too big for that scrolls (wheel pans) instead of
    // shrinking its labels out of reach.
    const id = requestAnimationFrame(() => void fitView({ padding: "6%", maxZoom: 1, minZoom: 0.85 }));
    return () => cancelAnimationFrame(id);
  }, [pos, fitView]);

  // A selected state comes into view with the states it moves to and from.
  useEffect(() => {
    if (!pos || !selState) return;
    const near = new Set([selState]);
    for (const t of transitions.values()) {
      if (t.from === selState) near.add(t.to);
      if (t.to === selState) near.add(t.from);
    }
    void fitView({ nodes: [...near].map((id) => ({ id })), padding: "12%", maxZoom: 1, minZoom: 0.6, duration: 300 });
  }, [selState, pos, transitions, fitView]);


  const nodes: Node[] = useMemo(() => {
    if (!pos) return [];
    const out: Node[] = entity.states.map((s) => ({
      id: s.id,
      type: "state",
      position: pos.get(s.id) ?? { x: 0, y: 0 },
      selected: s.id === selState,
      data: {
        id: s.id,
        h: s.summary ? 78 : 44,
        dim: !!selState && s.id !== selState && ![...transitions.values()].some((t) => (t.from === selState && t.to === s.id) || (t.to === selState && t.from === s.id)),
        summary: s.summary,
        terminal: s.terminal,
        unreached: !reachedIds.has(s.id),
        initial: false,
        active: !!selState && s.id === selState,
      },
    }));
    if (hasInitial)
      out.push({
        id: INITIAL,
        type: "initial",
        position: pos.get(INITIAL) ?? { x: 0, y: 0 },
        data: {},
      });
    if (hasAny)
      out.push({
        id: ANY,
        type: "any",
        position: pos.get(ANY) ?? { x: 0, y: 0 },
        data: {},
      });
    return out;
  }, [pos, entity, selState, hasInitial, hasAny, transitions]);

  const edges: RoutedEdgeT[] = useMemo(
    () =>
      [...transitions.entries()]
        .filter(([id]) => routes?.has(id))
        .map(([id, t]) => {
          const hot = !!selState && (t.from === selState || t.to === selState);
          const dim = !!selState && !hot;
          const color = hot ? "#4f46e5" : dim ? "rgba(208, 213, 221, 0.35)" : "#d0d5dd";
          return {
            id,
            type: "routed" as const,
            source: t.from,
            target: t.to,
            data: { route: routes!.get(id)!, lines: t.label?.lines ?? [], title: t.label?.title ?? "", state: hot ? "hot" : dim ? "dim" : "plain" },
            style: { stroke: color, strokeWidth: hot ? 2.25 : 1.5 },
            markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
            zIndex: hot ? 2 : 0,
          };
        }),
    [transitions, selState, routes],
  );

  const shown = touches.filter((t) => !selState || t.from === selState || t.to === selState);
  const unreached = entity.states.filter(
    (s) =>
      ![...transitions.values()].some((t) => t.to === s.id || t.from === s.id),
  );

  return (
    <div className="entity-view">
      <div className="canvas">
        {entity.states.length ? (
          pos && (
          <ReactFlow
            key={entity.id}
            fitView
            fitViewOptions={{ padding: "8%", maxZoom: 1 }}
            minZoom={0.2}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            nodesDraggable={false}
            panOnScroll
            zoomOnPinch
            nodesConnectable={false}
            onNodeClick={(_, n) => n.type === "state" && setSelState(n.id)}
            onPaneClick={() => setSelState(undefined)}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={24} color="#e2e8f0" />
            <Controls showInteractive={false} />
          </ReactFlow>
          )
        ) : (
          <div className="empty">
            This entity has no modelled states — only the steps that touch it,
            on the right.
          </div>
        )}
      </div>
      <aside className="side">
        <div className="inspector">
          <div className="insp-head">
            <span className="kind-pill">entity</span>
            <ConfBadge c={entity.confidence} />
          </div>
          <h2>{entity.name}</h2>
          <p className="summary">{entity.summary}</p>
          {(entity.table || entity.stateField) && (
            <p className="small">
              {entity.table && <code>{entity.table}</code>}
              {entity.stateField && (
                <>
                  {" "}
                  · state in <code>{entity.stateField}</code>
                </>
              )}
            </p>
          )}
          {unreached.length > 0 && entity.states.length > 0 && (
            <div className="conf-banner conf-unknown">
              No modelled step moves into or out of:{" "}
              {unreached.map((s) => s.id).join(", ")}
            </div>
          )}
          <section>
            <h3>
              {selState ? (
                <>
                  Steps around <code>{selState}</code>
                </>
              ) : (
                "Touched by"
              )}
              <span className="count">{shown.length}</span>
            </h3>
            <ul className="touches">
              {touches
                .filter(
                  (t) => !selState || t.from === selState || t.to === selState,
                )
                .map((t, i) => (
                  <li key={i}>
                    <span className={`mode mode-${t.mode}`}>{t.mode}</span>{" "}
                    <button
                      className="link"
                      onClick={() => onStep(t.process, t.step)}
                    >
                      {t.stepName}
                    </button>
                    {(t.from || t.to) && (
                      <span className="transition">
                        {t.from === ANY_STATE ? (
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
                    {model.processes.length > 1 && (
                      <div className="muted small">{t.processName}</div>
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
          </section>
          <section>
            <h3>
              Code<span className="count">{entity.anchors.length}</span>
            </h3>
            <Anchors model={model} anchors={entity.anchors} />
          </section>
        </div>
      </aside>
    </div>
  );
}
