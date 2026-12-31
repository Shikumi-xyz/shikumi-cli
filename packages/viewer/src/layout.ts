/**
 * Process layout: ELK decides the order of steps top to bottom (its layered
 * algorithm minimises crossings), then each step is moved into its actor's
 * lane — one column per actor. ELK has no swimlanes, so lanes are ours:
 * steps of one lane that share a row sit side by side in sub-columns.
 */
import ELK from "elkjs/lib/elk.bundled.js";
import type { Actor, Branch, ProcessT, Step } from "./model.ts";

export const NODE_W = 188;
export const LANE_PAD = 14;
const SUB_GAP = 16;
const ROW_SNAP = 30;
/** Height of one wrapped line: a card plus room for the edges between lines. */
const WRAP_STEP = 64 + 44;
const LANE_GAP = 8;
export const LANE_HEADER = 44;

export function nodeSize(kind: Step["kind"]): { w: number; h: number } {
  switch (kind) {
    case "start":
    case "end":
      return { w: NODE_W, h: 48 };
    default:
      return { w: NODE_W, h: 64 };
  }
}

/** One drawn edge; several branches with the same target are merged into it. */
export interface FlowEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
  branches: Branch[];
}

export function processEdges(p: ProcessT): FlowEdge[] {
  const edges = new Map<string, FlowEdge>();
  for (const s of p.steps) {
    if (s.next) {
      const id = `${s.id}->${s.next}`;
      edges.set(id, { id, from: s.id, to: s.next, branches: [] });
    }
    for (const b of s.branches) {
      const id = `${s.id}->${b.to}`;
      const e = edges.get(id) ?? { id, from: s.id, to: b.to, branches: [] };
      e.branches.push(b);
      edges.set(id, e);
    }
  }
  for (const e of edges.values())
    if (e.branches.length) e.label = e.branches.map((b) => b.label).join(" · ");
  return [...edges.values()];
}

export interface Lane {
  actor: Actor | { id: string; name: string; kind: "unknown" };
  x: number;
  width: number;
}

export interface Layout {
  positions: Map<string, { x: number; y: number; w: number; h: number }>;
  lanes: Lane[];
  height: number;
}

const elk = new ELK();

export async function layoutProcess(
  p: ProcessT,
  actors: Actor[],
  edges: FlowEdge[],
  /** Canvas width to aim for: lanes take two columns only when that still fits it. */
  fitWidth = Infinity,
): Promise<Layout> {
  const graph = await elk.layout({
    id: p.id,
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.spacing.nodeNode": "40",
      "elk.layered.spacing.nodeNodeBetweenLayers": "64",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.cycleBreaking.strategy": "MODEL_ORDER",
    },
    children: p.steps.map((s) => {
      const { w, h } = nodeSize(s.kind);
      return { id: s.id, width: w, height: h };
    }),
    edges: edges.map((e) => ({ id: e.id, sources: [e.from], targets: [e.to] })),
  });
  const elkPos = new Map(
    (graph.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]),
  );

  // Lanes in catalog order, only the actors this process uses.
  const used = new Set(p.steps.map((s) => s.actor));
  const laneActors: Lane["actor"][] = actors.filter((a) => used.has(a.id));
  for (const id of used)
    if (!laneActors.some((a) => a.id === id))
      laneActors.push({ id, name: id, kind: "unknown" });

  const wide = place(p, laneActors, elkPos, 2);
  const lastLane = wide.lanes[wide.lanes.length - 1];
  return lastLane && lastLane.x + lastLane.width <= fitWidth ? wide : place(p, laneActors, elkPos, 1);
}

/** Lanes and positions from ELK's order, with at most maxCols steps of one lane side by side. */
function place(
  p: ProcessT,
  laneActors: Lane["actor"][],
  elkPos: Map<string, { x: number; y: number }>,
  maxCols: number,
): Layout {
  // ELK's rows (layers): steps whose tops are within ROW_SNAP of each other share a row.
  const order = [...p.steps].sort(
    (a, b) => elkPos.get(a.id)!.y - elkPos.get(b.id)!.y || elkPos.get(a.id)!.x - elkPos.get(b.id)!.x,
  );
  const rows: Step[][] = [];
  let rowTop = -Infinity;
  for (const s of order) {
    const y = elkPos.get(s.id)!.y;
    if (y > rowTop + ROW_SNAP) {
      rows.push([]);
      rowTop = y;
    }
    rows[rows.length - 1].push(s);
  }

  // Inside a lane, the steps of one row sit side by side, at most MAX_COLS wide; the rest
  // wrap onto extra lines under that row, and every later row moves down to make room.
  const col = new Map<string, number>();
  const line = new Map<string, number>();
  const cols = new Map<string, number>();
  const rowLines: number[] = [];
  for (const row of rows) {
    let lines = 1;
    for (const lane of laneActors) {
      const inLane = row
        .filter((s) => s.actor === lane.id)
        .sort((a, b) => elkPos.get(a.id)!.x - elkPos.get(b.id)!.x);
      inLane.forEach((s, i) => {
        col.set(s.id, i % maxCols);
        line.set(s.id, Math.floor(i / maxCols));
      });
      cols.set(lane.id, Math.max(cols.get(lane.id) ?? 1, Math.min(maxCols, inLane.length)));
      lines = Math.max(lines, Math.ceil(inLane.length / maxCols));
    }
    rowLines.push(lines);
  }

  const lanes: Lane[] = [];
  let x = 0;
  for (const actor of laneActors) {
    const n = cols.get(actor.id) ?? 1;
    const width = LANE_PAD * 2 + n * NODE_W + (n - 1) * SUB_GAP;
    lanes.push({ actor, x, width });
    x += width + LANE_GAP;
  }
  const laneX = new Map(lanes.map((l) => [l.actor.id, l.x]));

  const positions: Layout["positions"] = new Map();
  let height = 0;
  let shift = 0;
  rows.forEach((row, r) => {
    for (const s of row) {
      const { w, h } = nodeSize(s.kind);
      const y = elkPos.get(s.id)!.y + LANE_HEADER + 28 + shift + line.get(s.id)! * WRAP_STEP;
      positions.set(s.id, {
        x: laneX.get(s.actor)! + LANE_PAD + col.get(s.id)! * (NODE_W + SUB_GAP),
        y,
        w,
        h,
      });
      height = Math.max(height, y + h);
    }
    shift += (rowLines[r] - 1) * WRAP_STEP;
  });
  return { positions, lanes, height: height + 40 };
}

/** Entity state machine: states as nodes, transitions from step writes. */
export async function layoutStates(
  nodes: { id: string; w: number; h: number }[],
  edges: { id: string; from: string; to: string }[],
) {
  const g = await elk.layout({
    id: "states",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "RIGHT",
      "elk.spacing.nodeNode": "48",
      "elk.layered.spacing.nodeNodeBetweenLayers": "120",
      "elk.edgeLabels.inline": "false",
    },
    children: nodes.map((n) => ({ id: n.id, width: n.w, height: n.h })),
    edges: edges.map((e) => ({ id: e.id, sources: [e.from], targets: [e.to] })),
  });
  return new Map(
    (g.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]),
  );
}

/** A routed edge: the polyline ELK drew, and where its label box goes (top-left). */
export interface RoutedEdge {
  points: { x: number; y: number }[];
  label?: { x: number; y: number; w: number; h: number };
}

/**
 * Entity state machine with ELK doing all of it: node places, orthogonal edge routes, and a
 * box for every label, so labels sit in reserved space instead of on top of edges and states.
 */
export async function layoutStateMachine(
  nodes: { id: string; w: number; h: number }[],
  edges: { id: string; from: string; to: string; label?: { w: number; h: number } }[],
): Promise<{ nodes: Map<string, { x: number; y: number }>; edges: Map<string, RoutedEdge> }> {
  const g = await elk.layout({
    id: "states",
    layoutOptions: {
      "elk.algorithm": "layered",
      // Top to bottom: a label then adds a line of height between rows, not its width between
      // columns, so the machine stays narrow enough to read in the pane at full size.
      "elk.direction": "DOWN",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.spacing.nodeNode": "36",
      "elk.layered.spacing.nodeNodeBetweenLayers": "40",
      "elk.layered.spacing.edgeEdgeBetweenLayers": "14",
      "elk.layered.spacing.edgeNodeBetweenLayers": "24",
      "elk.spacing.edgeEdge": "14",
      "elk.spacing.edgeNode": "20",
      "elk.spacing.edgeLabel": "6",
      "elk.edgeLabels.inline": "false",
      "elk.layered.edgeLabels.sideSelection": "SMART_DOWN",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
    },
    children: nodes.map((n) => ({ id: n.id, width: n.w, height: n.h })),
    edges: edges.map((e) => ({
      id: e.id,
      sources: [e.from],
      targets: [e.to],
      labels: e.label ? [{ id: `${e.id}#label`, width: e.label.w, height: e.label.h, text: "label" }] : [],
      layoutOptions: { "elk.edgeLabels.placement": "CENTER" },
    })),
  });
  const pos = new Map((g.children ?? []).map((c) => [c.id, { x: c.x ?? 0, y: c.y ?? 0 }]));
  const routed = new Map<string, RoutedEdge>();
  type Laid = {
    id: string;
    sections?: { startPoint: { x: number; y: number }; endPoint: { x: number; y: number }; bendPoints?: { x: number; y: number }[] }[];
    labels?: { x?: number; y?: number; width?: number; height?: number }[];
  };
  for (const e of (g.edges ?? []) as unknown as Laid[]) {
    const s = e.sections?.[0];
    if (!s) continue;
    const l = e.labels?.[0];
    routed.set(e.id, {
      points: [s.startPoint, ...(s.bendPoints ?? []), s.endPoint],
      label: l ? { x: l.x ?? 0, y: l.y ?? 0, w: l.width ?? 0, h: l.height ?? 0 } : undefined,
    });
  }
  return { nodes: pos, edges: routed };
}
