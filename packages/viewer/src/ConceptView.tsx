/**
 * Concepts: what the business deals in (models/<project>/concepts.json).
 *
 * - The map: every concept, one row per kind (parties → roles → offerings → commitments →
 *   documents → money → controls), its relations as labelled edges and a role's party dashed.
 * - A concept: its lifecycle as a state chart, each allowed move solid when a modelled step makes
 *   it and dashed when none does; or, with no lifecycle, its neighbourhood on the map.
 * - The inspector: the glossary's definition (glossary.json), relations both ways, the entities
 *   that hold it, and the steps behind each move.
 *
 * Self-contained on purpose: its own ELK layout and edge renderer, so it depends on nothing but
 * the model and the shared inspector bits.
 */
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import ELK from "elkjs/lib/elk.bundled.js";
import { useEffect, useMemo, useState } from "react";
import Markdown from "react-markdown";
import { ANY_STATE } from "@shikumi-xyz/core/schema";
import { RelatedFindings } from "./FindingsView.tsx";
import { Anchors, ConfBadge } from "./Inspector.tsx";
import type { Concept, LoadedProject } from "./model.ts";
import "./concepts.css";

type Kind = Concept["kind"];
export const KIND_ORDER: Kind[] = ["party", "role", "offering", "commitment", "document", "money", "control"];
const KIND_LABEL: Record<Kind, string> = {
  party: "Parties",
  role: "Roles",
  offering: "Offerings",
  commitment: "Commitments",
  document: "Documents",
  money: "Money",
  control: "Controls",
};

// ---------------------------------------------------------------------------
// Moves: a lifecycle's allowed moves, and the modelled steps that make each one
// ---------------------------------------------------------------------------

interface MoveStep {
  process: string;
  processName: string;
  step: string;
  stepName: string;
  /** The write has no state guard ("*"): it may make this move, or another into the same state. */
  unguarded: boolean;
}
export interface Move {
  key: string;
  /** undefined = a create into an initial state. */
  from?: string;
  to: string;
  summary?: string;
  confidence: Concept["confidence"];
  steps: MoveStep[];
}

export function movesOf(model: LoadedProject, c: Concept): Move[] {
  const lc = c.lifecycle;
  if (!lc) return [];
  const moves: Move[] = [
    ...lc.initial.map((s) => ({ key: `+${s}`, to: s, confidence: lc.confidence, steps: [] as MoveStep[] })),
    ...lc.transitions.map((t) => ({
      key: `${t.from}→${t.to}`,
      from: t.from,
      to: t.to,
      summary: t.summary,
      confidence: t.confidence,
      steps: [] as MoveStep[],
    })),
  ];
  const byKey = new Map(moves.map((m) => [m.key, m]));
  for (const p of model.processes)
    for (const s of p.steps)
      for (const w of s.writes) {
        if (w.entity !== lc.entity || !w.to) continue;
        const at = { process: p.id, processName: p.name, step: s.id, stepName: s.name };
        if (!w.from) {
          byKey.get(`+${w.to}`)?.steps.push({ ...at, unguarded: false });
        } else if (w.from === ANY_STATE) {
          for (const m of moves) if (m.from && m.to === w.to) m.steps.push({ ...at, unguarded: true });
        } else {
          byKey.get(`${w.from}→${w.to}`)?.steps.push({ ...at, unguarded: false });
        }
      }
  return moves;
}

// ---------------------------------------------------------------------------
// Layout: ELK places nodes, routes edges orthogonally and reserves a box per label
// ---------------------------------------------------------------------------

const elk = new ELK();
type Pt = { x: number; y: number };
interface Routed {
  points: Pt[];
  label?: { x: number; y: number; w: number; h: number };
}
interface LayoutIn {
  nodes: { id: string; w: number; h: number; partition?: number }[];
  edges: { id: string; from: string; to: string; label?: { w: number; h: number } }[];
}
async function layout(g: LayoutIn, direction: "RIGHT" | "DOWN") {
  const partitioned = g.nodes.some((n) => n.partition !== undefined);
  const out = await elk.layout({
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": direction,
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "28",
      "elk.layered.spacing.nodeNodeBetweenLayers": "56",
      "elk.spacing.edgeEdge": "12",
      "elk.spacing.edgeNode": "18",
      "elk.spacing.edgeLabel": "4",
      "elk.edgeLabels.inline": "false",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      ...(partitioned ? { "elk.partitioning.activate": "true" } : {}),
    },
    children: g.nodes.map((n) => ({
      id: n.id,
      width: n.w,
      height: n.h,
      ...(n.partition !== undefined
        ? { layoutOptions: { "elk.partitioning.partition": String(n.partition) } }
        : {}),
    })),
    edges: g.edges.map((e) => ({
      id: e.id,
      sources: [e.from],
      targets: [e.to],
      labels: e.label ? [{ id: `${e.id}#l`, width: e.label.w, height: e.label.h, text: "l" }] : [],
      layoutOptions: { "elk.edgeLabels.placement": "CENTER" },
    })),
  });
  const nodes = new Map((out.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]));
  const edges = new Map<string, Routed>();
  type Laid = {
    id: string;
    sections?: { startPoint: Pt; endPoint: Pt; bendPoints?: Pt[] }[];
    labels?: { x?: number; y?: number; width?: number; height?: number }[];
  };
  for (const e of (out.edges ?? []) as unknown as Laid[]) {
    const s = e.sections?.[0];
    if (!s) continue;
    const l = e.labels?.[0];
    edges.set(e.id, {
      points: [s.startPoint, ...(s.bendPoints ?? []), s.endPoint],
      label: l ? { x: l.x ?? 0, y: l.y ?? 0, w: l.width ?? 0, h: l.height ?? 0 } : undefined,
    });
  }
  return { nodes, edges };
}

/** A polyline with rounded corners through ELK's points. */
function rounded(pts: Pt[], r = 8): string {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const p = pts[i], a = pts[i - 1], b = pts[i + 1];
    const la = Math.hypot(p.x - a.x, p.y - a.y), lb = Math.hypot(b.x - p.x, b.y - p.y);
    const k = Math.min(r, la / 2, lb / 2);
    d += ` L ${p.x - ((p.x - a.x) / (la || 1)) * k} ${p.y - ((p.y - a.y) / (la || 1)) * k}`;
    d += ` Q ${p.x} ${p.y} ${p.x + ((b.x - p.x) / (lb || 1)) * k} ${p.y + ((b.y - p.y) / (lb || 1)) * k}`;
  }
  const z = pts[pts.length - 1];
  return `${d} L ${z.x} ${z.y}`;
}

const labelBox = (lines: string[]) => ({
  w: Math.min(220, Math.ceil(Math.max(...lines.map((l) => l.length)) * 6.6) + 14),
  h: lines.length * 15 + 6,
});
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// ---------------------------------------------------------------------------
// React Flow nodes and edges
// ---------------------------------------------------------------------------

function Handles() {
  return (
    <>
      <Handle type="target" position={Position.Top} className="h" />
      <Handle type="source" position={Position.Bottom} className="h" />
    </>
  );
}

type ConceptNodeT = Node<{ c: Concept; inGlossary: boolean; dim: boolean; focus: boolean; w: number; h: number }, "concept">;
function ConceptNode({ data, selected }: NodeProps<ConceptNodeT>) {
  const { c } = data;
  return (
    <div
      className={`cnode ck-${c.kind}${data.dim ? " dim" : ""}${data.focus || selected ? " focus" : ""} c-${c.confidence}`}
      style={{ width: data.w, height: data.h }}
      title={c.summary}
    >
      <Handles />
      <span className="ckind">{c.kind}</span>
      <span className="cterm">{c.term}</span>
      {c.lifecycle && <span className="clc" title="Has a lifecycle">◷</span>}
      {!data.inGlossary && <span className="cnogl" title="Not a glossary term">?</span>}
    </div>
  );
}

type StateNodeT = Node<{ id: string; summary?: string; terminal: boolean; dim: boolean; focus: boolean; h: number }, "lcstate">;
function LcStateNode({ data }: NodeProps<StateNodeT>) {
  return (
    <div
      className={`lcstate${data.terminal ? " terminal" : ""}${data.dim ? " dim" : ""}${data.focus ? " focus" : ""}`}
      style={{ height: data.h }}
    >
      <Handles />
      <code>{data.id}</code>
      {data.summary && <span className="lcsum">{data.summary}</span>}
    </div>
  );
}
function StartNode() {
  return (
    <div className="lcstart" title="Created">
      <Handles />
    </div>
  );
}

type RoutedEdgeT = Edge<
  { route: Routed; lines: string[]; title: string; tone: "hot" | "dim" | "plain" | "ghost"; onPick?: () => void },
  "routed"
>;
function RoutedEdge({ id, data, markerEnd, style }: EdgeProps<RoutedEdgeT>) {
  if (!data) return null;
  const { route, lines, title, tone, onPick } = data;
  return (
    <>
      <BaseEdge id={id} path={rounded(route.points)} markerEnd={markerEnd} style={style} interactionWidth={0} />
      <path d={rounded(route.points)} fill="none" stroke="transparent" strokeWidth={14} className="ehit" onClick={onPick}>
        <title>{title}</title>
      </path>
      {route.label && lines.length > 0 && (
        <EdgeLabelRenderer>
          <button
            className={`elabel ${tone}`}
            title={title}
            onClick={onPick}
            style={{ transform: `translate(${route.label.x}px, ${route.label.y}px)`, width: route.label.w, minHeight: route.label.h }}
          >
            {lines.map((l, i) => (
              <span key={i}>{l}</span>
            ))}
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
const nodeTypes = { concept: ConceptNode, lcstate: LcStateNode, lcstart: StartNode };
const edgeTypes = { routed: RoutedEdge };

const TONE_COLOR = { hot: "#4f46e5", plain: "#98a2b3", dim: "rgba(152, 162, 179, 0.25)", ghost: "#c0c6d0" };
function edgeStyle(tone: keyof typeof TONE_COLOR, dashed: boolean) {
  const color = TONE_COLOR[tone];
  return {
    style: { stroke: color, strokeWidth: tone === "hot" ? 2 : 1.4, strokeDasharray: dashed ? "5 4" : undefined },
    markerEnd: { type: MarkerType.ArrowClosed, color, width: 13, height: 13 },
    zIndex: tone === "hot" ? 2 : 0,
  };
}

/** Fit once the layout is in, and again whenever the focus moves. */
function useFit(ready: boolean, focusIds: string[] | undefined) {
  const { fitView } = useReactFlow();
  const key = focusIds?.join(",");
  useEffect(() => {
    if (!ready) return;
    const id = requestAnimationFrame(() =>
      void fitView(
        focusIds?.length
          ? { nodes: focusIds.map((id) => ({ id })), padding: "14%", maxZoom: 1, duration: 250 }
          : { padding: "4%", maxZoom: 1, minZoom: 0.6 },
      ),
    );
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, key, fitView]);
}

// ---------------------------------------------------------------------------
// The concept map
// ---------------------------------------------------------------------------

interface MapEdge {
  id: string;
  from: string;
  to: string;
  verb: string;
  role: boolean;
  title: string;
  confidence: Concept["confidence"];
}
function mapEdges(concepts: Concept[]): MapEdge[] {
  const ids = new Set(concepts.map((c) => c.id));
  const out: MapEdge[] = [];
  for (const c of concepts) {
    if (c.roleOf && ids.has(c.roleOf))
      out.push({ id: `${c.id}|role`, from: c.id, to: c.roleOf, verb: "role of", role: true, title: `${c.term} is a role of ${c.roleOf}`, confidence: c.confidence });
    c.relations.forEach((r, i) => {
      if (!ids.has(r.to)) return;
      const card = r.cardinality === "1" ? "" : ` (${r.cardinality})`;
      out.push({
        id: `${c.id}|${i}`,
        from: c.id,
        to: r.to,
        verb: `${r.verb}${card}`,
        role: false,
        title: `${c.term} ${r.verb} ${r.to}${card}${r.when ? ` — ${r.when}` : ""}${r.note ? `\n${r.note}` : ""}`,
        confidence: r.confidence,
      });
    });
  }
  return out;
}

function ConceptMap({
  model,
  concepts,
  focus,
  onPick,
}: {
  model: LoadedProject;
  /** The concepts to draw: all of them, or one concept's neighbourhood. */
  concepts: Concept[];
  focus?: string;
  onPick: (id: string) => void;
}) {
  const [laid, setLaid] = useState<Awaited<ReturnType<typeof layout>>>();
  const edges = useMemo(() => mapEdges(concepts), [concepts]);
  const sizes = useMemo(
    () => new Map(concepts.map((c) => [c.id, { w: Math.max(132, Math.ceil(c.term.length * 7.6) + 44), h: 48 }])),
    [concepts],
  );
  // The whole map draws no verbs: 45 labels would push it too wide to read. A concept's own
  // neighbourhood is small enough to label; on the whole map the verb is the edge's tooltip.
  const labelled = !!focus;
  const labels = useMemo(
    () => new Map(edges.map((e) => [e.id, labelled ? [cut(e.verb, 30)] : []])),
    [edges, labelled],
  );

  useEffect(() => {
    let live = true;
    setLaid(undefined);
    const kinds = KIND_ORDER.filter((k) => concepts.some((c) => c.kind === k));
    layout(
      {
        nodes: concepts.map((c) => ({ id: c.id, ...sizes.get(c.id)!, partition: kinds.indexOf(c.kind) })),
        edges: edges.map((e) => {
          const lines = labels.get(e.id)!;
          return { id: e.id, from: e.from, to: e.to, label: lines.length ? labelBox(lines) : undefined };
        }),
      },
      // One row per kind, top to bottom: seven kinds side by side would be far wider than the pane.
      "DOWN",
    ).then((l) => live && setLaid(l));
    return () => {
      live = false;
    };
  }, [concepts, edges, sizes, labels]);

  const near = useMemo(() => {
    if (!focus) return undefined;
    const s = new Set([focus]);
    for (const e of edges) {
      if (e.from === focus) s.add(e.to);
      if (e.to === focus) s.add(e.from);
    }
    return s;
  }, [focus, edges]);

  useFit(!!laid, undefined);

  const nodes: ConceptNodeT[] = laid
    ? concepts.map((c) => ({
        id: c.id,
        type: "concept",
        position: laid.nodes.get(c.id) ?? { x: 0, y: 0 },
        data: {
          c,
          inGlossary: !Object.keys(model.glossary).length || !!model.glossary[c.term],
          dim: !!near && !near.has(c.id),
          focus: c.id === focus,
          ...sizes.get(c.id)!,
        },
      }))
    : [];
  const rfEdges: RoutedEdgeT[] = laid
    ? edges
        .filter((e) => laid.edges.has(e.id))
        .map((e) => {
          const tone = !focus ? "plain" : e.from === focus || e.to === focus ? "hot" : "dim";
          return {
            id: e.id,
            type: "routed" as const,
            source: e.from,
            target: e.to,
            data: { route: laid.edges.get(e.id)!, lines: labels.get(e.id)!, title: e.title, tone, onPick: () => onPick(e.from) },
            ...edgeStyle(tone, e.role || e.confidence !== "confirmed"),
          };
        })
    : [];

  return (
    <ReactFlow
      nodes={nodes}
      edges={rfEdges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      panOnScroll
      minZoom={0.2}
      onNodeClick={(_, n) => onPick(n.id)}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={24} color="#e2e8f0" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

// ---------------------------------------------------------------------------
// A lifecycle as a state chart
// ---------------------------------------------------------------------------

const START = "__start";

function LifecycleChart({
  model,
  concept,
  moves,
  selMove,
  onMove,
}: {
  model: LoadedProject;
  concept: Concept;
  moves: Move[];
  selMove?: string;
  onMove: (key?: string) => void;
}) {
  const entity = model.entities.find((e) => e.id === concept.lifecycle!.entity);
  const [laid, setLaid] = useState<Awaited<ReturnType<typeof layout>>>();
  const [selState, setSelState] = useState<string>();
  useEffect(() => setSelState(undefined), [concept.id]);

  const states = useMemo(() => {
    const used = new Set(moves.flatMap((m) => (m.from ? [m.from, m.to] : [m.to])));
    return (entity?.states ?? []).filter((s) => used.has(s.id));
  }, [entity, moves]);
  const labels = useMemo(
    () =>
      new Map(
        moves.map((m) => {
          const names = [...new Set(m.steps.map((s) => s.stepName))];
          const lines = names.slice(0, 2).map((n) => cut(n, 28));
          if (names.length > 2) lines.push(`+${names.length - 2} more`);
          return [m.key, lines];
        }),
      ),
    [moves],
  );

  useEffect(() => {
    let live = true;
    setLaid(undefined);
    layout(
      {
        nodes: [
          { id: START, w: 18, h: 18 },
          ...states.map((s) => ({ id: s.id, w: 196, h: s.summary ? 70 : 40 })),
        ],
        edges: moves.map((m) => {
          const lines = labels.get(m.key)!;
          return { id: m.key, from: m.from ?? START, to: m.to, label: lines.length ? labelBox(lines) : undefined };
        }),
      },
      "DOWN",
    ).then((l) => live && setLaid(l));
    return () => {
      live = false;
    };
  }, [states, moves, labels]);

  const sel = moves.find((m) => m.key === selMove);
  const hotEdge = (m: Move) =>
    m.key === selMove || (!!selState && (m.from === selState || m.to === selState));
  const focusStates = sel ? [sel.from ?? START, sel.to] : undefined;
  useFit(!!laid, focusStates);

  const lit = new Set<string>();
  for (const m of moves) if (hotEdge(m)) [m.from ?? START, m.to].forEach((x) => lit.add(x));
  const anyFocus = !!selMove || !!selState;

  const nodes: Node[] = laid
    ? [
        { id: START, type: "lcstart", position: laid.nodes.get(START) ?? { x: 0, y: 0 }, data: {} },
        ...states.map((s) => ({
          id: s.id,
          type: "lcstate",
          position: laid.nodes.get(s.id) ?? { x: 0, y: 0 },
          data: {
            id: s.id,
            summary: s.summary,
            terminal: s.terminal,
            h: s.summary ? 70 : 40,
            dim: anyFocus && !lit.has(s.id),
            focus: s.id === selState,
          },
        })),
      ]
    : [];
  const rfEdges: RoutedEdgeT[] = laid
    ? moves
        .filter((m) => laid.edges.has(m.key))
        .map((m) => {
          const made = m.steps.length > 0;
          const tone = hotEdge(m) ? "hot" : anyFocus ? "dim" : made ? "plain" : "ghost";
          return {
            id: m.key,
            type: "routed" as const,
            source: m.from ?? START,
            target: m.to,
            data: {
              route: laid.edges.get(m.key)!,
              lines: labels.get(m.key)!,
              title: `${m.from ?? "create"} → ${m.to}${m.summary ? `\n${m.summary}` : ""}${made ? "" : "\nNo modelled step makes this move"}`,
              tone,
              onPick: () => onMove(m.key),
            },
            ...edgeStyle(tone, !made),
          };
        })
    : [];

  if (!entity) return <div className="empty">Lifecycle entity {concept.lifecycle!.entity} is not in entities.json.</div>;
  return (
    <ReactFlow
      nodes={nodes}
      edges={rfEdges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      panOnScroll
      minZoom={0.2}
      onNodeClick={(_, n) => n.type === "lcstate" && (setSelState(n.id), onMove(undefined))}
      onEdgeClick={(_, e) => onMove(e.id)}
      onPaneClick={() => (setSelState(undefined), onMove(undefined))}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={24} color="#e2e8f0" />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}

// ---------------------------------------------------------------------------
// Navigator, inspector and the page
// ---------------------------------------------------------------------------

function ConceptNav({
  model,
  selected,
  onPick,
}: {
  model: LoadedProject;
  selected?: string;
  onPick: (id?: string) => void;
}) {
  const [filter, setFilter] = useState("");
  const q = filter.trim().toLowerCase();
  const glossed = model.concepts.filter((c) => model.glossary[c.term]).length;
  return (
    <aside className="nav">
      <div className="nav-head">
        <label className="filter">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter concepts" aria-label="Filter concepts" />
        </label>
        <div className="coverage-text cnav-meta">
          <span>
            <b>{model.concepts.length}</b> concepts · {model.concepts.filter((c) => c.lifecycle).length} lifecycles
          </span>
          {Object.keys(model.glossary).length > 0 && <span>{glossed} in glossary</span>}
        </div>
      </div>
      <div className="nav-list">
        <ul>
          <li>
            <button className={`nav-item${!selected ? " on" : ""}`} style={{ paddingLeft: 14 }} onClick={() => onPick(undefined)}>
              <span className="iname">Concept map</span>
            </button>
          </li>
        </ul>
        {KIND_ORDER.map((k) => {
          const items = model.concepts.filter(
            (c) => c.kind === k && (!q || `${c.term} ${c.summary} ${c.id}`.toLowerCase().includes(q)),
          );
          if (!items.length) return null;
          return (
            <div key={k} className="nav-group">
              <div className="nav-group-head static">
                <span className={`kdot ck-${k}`} aria-hidden="true" />
                <span className="gname">{KIND_LABEL[k]}</span>
                <span className="gcount">{items.length}</span>
              </div>
              <ul>
                {items.map((c) => (
                  <li key={c.id}>
                    <button
                      className={`nav-item${c.id === selected ? " on" : ""}`}
                      style={{ paddingLeft: 28 }}
                      aria-current={c.id === selected ? "page" : undefined}
                      title={c.summary}
                      onClick={() => onPick(c.id)}
                    >
                      <span className="iname">{c.term}</span>
                      {c.lifecycle && <span className="clc-sm" title="Has a lifecycle">◷</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </aside>
  );
}

function ConceptLink({ model, id, onPick }: { model: LoadedProject; id: string; onPick: (id: string) => void }) {
  const c = model.concepts.find((x) => x.id === id);
  return (
    <button className={`clink ck-${c?.kind ?? "control"}`} onClick={() => onPick(id)}>
      {c?.term ?? id}
    </button>
  );
}

function ConceptInspector({
  model,
  concept: c,
  moves,
  selMove,
  onMove,
  onPick,
  onEntity,
  onStep,
  onFinding,
  onIssues,
  onRef,
}: {
  model: LoadedProject;
  concept: Concept;
  moves: Move[];
  selMove?: string;
  onMove: (key?: string) => void;
  onPick: (id: string) => void;
  onEntity: (id: string) => void;
  onStep: (process: string, step: string) => void;
  onFinding: (id: string) => void;
  onIssues: (ref: string) => void;
  onRef: (ref: string) => void;
}) {
  const g = model.glossary[c.term];
  const haveGlossary = Object.keys(model.glossary).length > 0;
  const incoming = model.concepts.flatMap((o) => [
    ...o.relations.filter((r) => r.to === c.id).map((r) => ({ from: o.id, r })),
  ]);
  const roles = model.concepts.filter((o) => o.roleOf === c.id);
  const sel = moves.find((m) => m.key === selMove);
  const made = moves.filter((m) => m.steps.length).length;
  const entityName = (id: string) =>
    model.entities.find((e) => e.id === id)?.name ?? model.inventory.entities.find((e) => e.id === id)?.name ?? id;

  return (
    <div className="inspector">
      <div className="insp-head">
        <span className={`kind-pill ck-${c.kind}`}>{c.kind}</span>
        <ConfBadge c={c.confidence} />
      </div>
      <h2>{c.term}</h2>
      {g ? (
        <div className="gloss">
          <div className="gloss-def">
            <Markdown>{g.definition}</Markdown>
          </div>
          {g.avoid && (
            <div className="small">
              <span className="muted">Avoid:</span> {g.avoid}
            </div>
          )}
          <div className="muted small">
            Glossary · {g.section}
          </div>
        </div>
      ) : haveGlossary ? (
        <div className="conf-banner conf-inferred">Not a glossary term — propose it in {model.project.glossary}.</div>
      ) : (
        <p className="muted small">No glossary.json yet: `shikumi check {model.project.id} --stamp` writes the definitions.</p>
      )}
      <p className="summary">{c.summary}</p>
      {c.note && <p className="muted small">{c.note}</p>}

      {c.lifecycle && (
        <section>
          <h3>
            Lifecycle
            <span className="count">
              {made} / {moves.length} made
            </span>
          </h3>
          {sel ? (
            <div className="move-detail">
              <button className="link small" onClick={() => onMove(undefined)}>
                ← all moves
              </button>
              <div className="move-head">
                {sel.from ? <code>{sel.from}</code> : <span className="muted">create</span>} → <code>{sel.to}</code>{" "}
                <ConfBadge c={sel.confidence} />
              </div>
              {sel.summary && <p>{sel.summary}</p>}
              {sel.steps.length ? (
                <ul className="touches">
                  {sel.steps.map((s, i) => (
                    <li key={i}>
                      <button className="link" onClick={() => onStep(s.process, s.step)}>
                        {s.stepName}
                      </button>
                      {s.unguarded && <span className="muted small"> · from any state</span>}
                      <div className="muted small">{s.processName}</div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="conf-banner conf-unknown">No modelled step makes this move yet.</div>
              )}
              {model.findings
                .filter((f) => f.about.includes(`move:${c.id}/${sel.key}`))
                .map((f) => (
                  <div key={f.id} className="conf-banner conf-inferred move-finding">
                    Suspect:{" "}
                    <button className="link" onClick={() => onFinding(f.id)}>
                      {f.title}
                    </button>
                  </div>
                ))}
            </div>
          ) : (
            <ul className="moves">
              {moves.map((m) => (
                <li key={m.key}>
                  <button className={`move${m.steps.length ? "" : " unmade"}`} onClick={() => onMove(m.key)} title={m.summary}>
                    {m.from ? <code>{m.from}</code> : <span className="muted">create</span>}
                    <span className="arrow">→</span>
                    <code>{m.to}</code>
                    <span className="mcount">{m.steps.length || "—"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="muted small">
            On <button className="link" onClick={() => onEntity(c.lifecycle!.entity)}>{entityName(c.lifecycle.entity)}</button>
            {c.lifecycle.confidence !== "confirmed" && " · moves not read from one map in the code"}
          </p>
        </section>
      )}

      {(c.roleOf || roles.length > 0) && (
        <section>
          <h3>Roles</h3>
          {c.roleOf && (
            <p>
              A role of <ConceptLink model={model} id={c.roleOf} onPick={onPick} />
            </p>
          )}
          {roles.length > 0 && (
            <p>
              Played as{" "}
              {roles.map((r, i) => (
                <span key={r.id}>
                  {i > 0 && ", "}
                  <ConceptLink model={model} id={r.id} onPick={onPick} />
                </span>
              ))}
            </p>
          )}
        </section>
      )}

      <section>
        <h3>
          Relations<span className="count">{c.relations.length + incoming.length}</span>
        </h3>
        <ul className="rels">
          {c.relations.map((r, i) => (
            <li key={`o${i}`}>
              <span className="muted">{c.term}</span> {r.verb} <ConceptLink model={model} id={r.to} onPick={onPick} />{" "}
              <span className="rcard">{r.cardinality}</span> <ConfBadge c={r.confidence} />
              {r.when && <div className="when">{r.when}</div>}
              {r.note && <div className="muted small">{r.note}</div>}
            </li>
          ))}
          {incoming.map(({ from, r }, i) => (
            <li key={`i${i}`}>
              <ConceptLink model={model} id={from} onPick={onPick} /> {r.verb} <span className="muted">{c.term}</span>{" "}
              <span className="rcard">{r.cardinality}</span> <ConfBadge c={r.confidence} />
              {r.when && <div className="when">{r.when}</div>}
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>
          Held by<span className="count">{c.realisedBy.length}</span>
        </h3>
        {c.realisedBy.length ? (
          <ul className="rels">
            {c.realisedBy.map((r) => (
              <li key={r.entity}>
                <button className="link" onClick={() => onEntity(r.entity)}>
                  {entityName(r.entity)}
                </button>{" "}
                {(model.entities.find((e) => e.id === r.entity)?.table ??
                  model.inventory.entities.find((e) => e.id === r.entity)?.table) && (
                  <code className="small">
                    {model.entities.find((e) => e.id === r.entity)?.table ??
                      model.inventory.entities.find((e) => e.id === r.entity)?.table}
                  </code>
                )}
                {r.note && <div className="muted small">{r.note}</div>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">No table holds it.</p>
        )}
      </section>

      <RelatedFindings
        model={model}
        refs={[`concept:${c.id}`]}
        onFinding={onFinding}
        onRef={onRef}
        onIssues={() => onIssues(`concept:${c.id}`)}
      />

      {(c.anchors.length > 0 || (c.lifecycle?.anchors.length ?? 0) > 0) && (
        <section>
          <h3>Code</h3>
          <Anchors model={model} anchors={[...(c.lifecycle?.anchors ?? []), ...c.anchors]} />
        </section>
      )}
    </div>
  );
}

function MapLegend({ model }: { model: LoadedProject }) {
  return (
    <div className="cmap-legend">
      {KIND_ORDER.filter((k) => model.concepts.some((c) => c.kind === k)).map((k) => (
        <span key={k}>
          <span className={`kdot ck-${k}`} aria-hidden="true" /> {KIND_LABEL[k]}
        </span>
      ))}
      <span className="muted">· dashed: a role of a party, or not confirmed in code · ◷ has a lifecycle</span>
    </div>
  );
}

export function ConceptView({
  model,
  concept: conceptId,
  move,
  tab,
  onConcept,
  onMove,
  onTab,
  onEntity,
  onStep,
  onFinding,
  onIssues,
  onRef,
}: {
  model: LoadedProject;
  concept?: string;
  move?: string;
  tab?: string;
  onConcept: (id?: string) => void;
  onMove: (key?: string) => void;
  onTab: (tab: "lifecycle" | "relations") => void;
  onEntity: (id: string) => void;
  onStep: (process: string, step: string) => void;
  onFinding: (id: string) => void;
  onIssues: (ref: string) => void;
  onRef: (ref: string) => void;
}) {
  const concept = model.concepts.find((c) => c.id === conceptId);
  const moves = useMemo(() => (concept ? movesOf(model, concept) : []), [model, concept]);
  const neighbourhood = useMemo(() => {
    if (!concept) return model.concepts;
    const ids = new Set([concept.id]);
    for (const e of mapEdges(model.concepts)) {
      if (e.from === concept.id) ids.add(e.to);
      if (e.to === concept.id) ids.add(e.from);
    }
    return model.concepts.filter((c) => ids.has(c.id));
  }, [model.concepts, concept]);
  const showLifecycle = !!concept?.lifecycle && tab !== "relations";

  return (
    <>
      <ConceptNav model={model} selected={concept?.id} onPick={onConcept} />
      <div className="center">
        <div className="proc-head">
          <div className="crumbs">
            <button className="crumb" onClick={() => onConcept(undefined)}>
              Concepts
            </button>
            {concept && (
              <>
                {" "}
                <span>/</span> {KIND_LABEL[concept.kind]} <span>/</span> <b>{concept.term}</b>
              </>
            )}
          </div>
          <div className="title-row">
            <h1>{concept ? concept.term : "Concept map"}</h1>
            <span className="meta">
              {concept
                ? concept.summary
                : `${model.concepts.length} concepts · what the business deals in, and how they relate`}
            </span>
          </div>
          {concept?.lifecycle && (
            <div className="chips" role="tablist">
              <button className={`chip-btn${showLifecycle ? " on" : ""}`} onClick={() => onTab("lifecycle")}>
                Lifecycle
              </button>
              <button className={`chip-btn${!showLifecycle ? " on" : ""}`} onClick={() => onTab("relations")}>
                Relations
              </button>
            </div>
          )}
          {!concept && <MapLegend model={model} />}
        </div>
        <div className="canvas">
          <ReactFlowProvider key={`${concept?.id ?? "map"}-${showLifecycle}`}>
            {showLifecycle ? (
              <LifecycleChart model={model} concept={concept!} moves={moves} selMove={move} onMove={onMove} />
            ) : (
              <ConceptMap model={model} concepts={neighbourhood} focus={concept?.id} onPick={onConcept} />
            )}
          </ReactFlowProvider>
        </div>
      </div>
      <aside className="side">
        {concept ? (
          <ConceptInspector
            model={model}
            concept={concept}
            moves={moves}
            selMove={move}
            onMove={onMove}
            onPick={onConcept}
            onEntity={onEntity}
            onStep={onStep}
            onFinding={onFinding}
            onIssues={onIssues}
            onRef={onRef}
          />
        ) : (
          <div className="inspector">
            <h2>Concepts</h2>
            <p className="summary">
              The glossary's words with structure: what kind of thing each one is, how it relates to the others, which tables
              hold it, and — for those with a lifecycle — which states it moves through and which modelled steps move it.
            </p>
            <p className="muted small">Pick a concept on the map or in the list.</p>
            <section>
              <h3>Lifecycles</h3>
              <ul className="rels">
                {model.concepts
                  .filter((c) => c.lifecycle)
                  .map((c) => {
                    const ms = movesOf(model, c);
                    return (
                      <li key={c.id}>
                        <ConceptLink model={model} id={c.id} onPick={onConcept} />{" "}
                        <span className="muted small">
                          {ms.filter((m) => m.steps.length).length} of {ms.length} moves modelled
                        </span>
                      </li>
                    );
                  })}
              </ul>
            </section>
          </div>
        )}
      </aside>
    </>
  );
}
