/** The process flowchart: lanes per actor, step shapes by kind, scenario highlight. */
import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getSmoothStepPath,
  MarkerType,
  MiniMap,
  ReactFlow,
  useReactFlow,
  useViewport,
  type Edge,
  type EdgeProps,
  type Node,
} from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  layoutProcess,
  processEdges,
  type Layout,
} from "./layout.ts";
import type { LoadedProject, ProcessT, Scenario } from "./model.ts";
import {
  LaneNode,
  StepNode,
  type LaneNodeT,
  type StepNodeT,
} from "./nodes.tsx";

const nodeTypes = { step: StepNode, lane: LaneNode };

type FlowEdgeT = Edge<{ state: "on" | "dim" | "plain" }, "flow">;

/** A rounded orthogonal edge whose label is an HTML pill, so a long branch label wraps. */
function FlowEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  label,
  markerEnd,
  style,
  data,
}: EdgeProps<FlowEdgeT>) {
  const [path, lx, ly] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
    offset: 20,
  });
  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} style={style} />
      {label && (
        <EdgeLabelRenderer>
          <div
            className={`edge-label ${data?.state ?? "plain"}`}
            style={{ transform: `translate(-50%, -50%) translate(${lx}px, ${ly}px)` }}
          >
            {label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
const edgeTypes = { flow: FlowEdge };

type Box = { x: number; y: number; w: number; h: number };

/** Which sides an edge leaves and enters by, so back-edges and blocked drops do not cut through. */
function sides(a: Box, b: Box, all: Box[] = []): { s: string; t: string } {
  const dx = b.x + b.w / 2 - (a.x + a.w / 2);
  if (b.y >= a.y + a.h - 4) {
    // Straight down but another card sits in between (a step wrapped under it): go round it.
    const cx = a.x + a.w / 2;
    const blocked =
      Math.abs(dx) < 40 &&
      all.some((o) => o !== a && o !== b && o.x < cx && o.x + o.w > cx && o.y >= a.y + a.h && o.y + o.h <= b.y);
    return blocked ? { s: "right", t: "right" } : { s: "bottom", t: "top" };
  }
  if (b.y + b.h <= a.y + 4) {
    if (Math.abs(dx) < 40) return { s: "left", t: "left" };
    return dx > 0 ? { s: "right", t: "left" } : { s: "left", t: "right" };
  }
  return dx > 0 ? { s: "right", t: "left" } : { s: "left", t: "right" };
}

/**
 * The lane headers, pinned to the top of the canvas once the graph's own headers have
 * scrolled out of view. They follow the viewport's x and zoom, never its y.
 */
function StickyLaneHeads({ layout }: { layout: Layout }) {
  const { x: tx, y: ty, zoom } = useViewport();
  if (ty >= 0) return null;
  return (
    <div className="sticky-lanes">
      {layout.lanes.map((l) => (
        <div
          key={l.actor.id}
          className={`lane-head lane-${l.actor.kind}`}
          style={{ left: l.x * zoom + tx, width: l.width * zoom }}
        >
          <span className="lane-name">{l.actor.name}</span>
          <span className="lane-kind">{l.actor.kind}</span>
        </div>
      ))}
    </div>
  );
}

const OUTCOME_COLOR: Record<Scenario["outcome"], string> = {
  success: "#067647",
  pending: "#b54708",
  compensated: "#6941c6",
  failure: "#d92d20",
};

export function ProcessView({
  model,
  process,
  scenario,
  selected,
  onSelect,
  onDrill,
}: {
  model: LoadedProject;
  process: ProcessT;
  scenario?: Scenario;
  selected?: string;
  onSelect: (stepId?: string) => void;
  onDrill: (processId: string) => void;
}) {
  const edges = useMemo(() => processEdges(process), [process]);
  const [layout, setLayout] = useState<Layout>();
  const { setViewport, setCenter, getViewport } = useReactFlow();
  const box = useRef<HTMLDivElement>(null);
  const size = () => ({ width: box.current?.clientWidth ?? 1000, height: box.current?.clientHeight ?? 800 });

  useEffect(() => {
    let live = true;
    // Two columns per lane only if the chart still fits the canvas at a readable zoom (0.85).
    layoutProcess(process, model.catalog.actors, edges, (size().width - 32) / 0.85).then(
      (l) => live && setLayout(l),
    );
    return () => {
      live = false;
    };
  }, [process, model, edges]);

  // A step chosen from the inspector (or the URL) may be off screen: bring it into view.
  const reveal = (id: string | undefined, l: Layout) => {
    const pos = id && l.positions.get(id);
    if (!pos) return;
    const { width, height } = size();
    const { x, y, zoom } = getViewport();
    const sx = pos.x * zoom + x;
    const sy = pos.y * zoom + y;
    const inside = sx >= 0 && sy >= 0 && sx + pos.w * zoom <= width && sy + pos.h * zoom <= height;
    if (!inside) setCenter(pos.x + pos.w / 2, pos.y + pos.h / 2, { zoom, duration: 300 });
  };

  // Start fitted to the canvas WIDTH, at the top: a process is tall, and fitting
  // all of it would make every label unreadable. Scroll down to follow it.
  useEffect(() => {
    if (!layout) return;
    requestAnimationFrame(() => {
      const { width } = size();
      const last = layout.lanes[layout.lanes.length - 1];
      const graphW = last ? last.x + last.width : 1000;
      // Readable first: never start below 0.85 (13px labels stay ≥ 11px); scroll for the rest.
      const zoom = Math.max(0.85, Math.min(1, (width - 32) / graphW));
      // Centre a chart narrower than the canvas; a wider one starts at its left edge.
      setViewport({ x: Math.max(16, (width - graphW * zoom) / 2), y: 8, zoom });
      reveal(selected, layout);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout]);

  useEffect(() => {
    if (layout) reveal(selected, layout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected]);

  const onPath = useMemo(() => {
    const steps = new Map<string, number[]>();
    const pairs = new Set<string>();
    scenario?.path.forEach((id, i) => {
      steps.set(id, [...(steps.get(id) ?? []), i + 1]);
      if (i > 0) pairs.add(`${scenario.path[i - 1]}->${id}`);
    });
    return { steps, pairs };
  }, [scenario]);

  const modelled = new Set(model.project.processes);

  const nodes: Node[] = useMemo(() => {
    if (!layout) return [];
    const lanes: LaneNodeT[] = layout.lanes.map((l) => ({
      id: `lane:${l.actor.id}`,
      type: "lane",
      position: { x: l.x, y: 0 },
      data: {
        name: l.actor.name,
        kind: l.actor.kind,
        alt: layout.lanes.indexOf(l) % 2 === 1,
        w: l.width,
        h: layout.height,
      },
      draggable: false,
      selectable: false,
      zIndex: -1,
    }));
    const steps: StepNodeT[] = process.steps.map((s) => {
      const pos = layout.positions.get(s.id)!;
      return {
        id: s.id,
        type: "step",
        position: { x: pos.x, y: pos.y },
        selected: s.id === selected,
        data: {
          step: s,
          w: pos.w,
          h: pos.h,
          order: onPath.steps.get(s.id) ?? [],
          dim: !!scenario && !onPath.steps.has(s.id),
          onPath: onPath.steps.has(s.id),
          drillable: !!s.subprocess && modelled.has(s.subprocess),
          change: model.branch?.diff.get(process.id)?.steps.get(s.id),
        },
      };
    });
    return [...lanes, ...steps];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, process, selected, onPath, scenario]);

  const rfEdges: FlowEdgeT[] = useMemo(() => {
    if (!layout) return [];
    const boxes = [...layout.positions.values()];
    const names = new Map(process.steps.map((st) => [st.id, st.name.toLowerCase()]));
    // A label that only repeats the target's name ("booked" → Booked) says nothing: drop it.
    const says = (label: string | undefined, to: string) => {
      const l = label?.toLowerCase().trim();
      const n = names.get(to) ?? "";
      return l && !(n === l || n.startsWith(l) || l.startsWith(n)) ? label : undefined;
    };
    return edges.map((e) => {
      const { s, t } = sides(
        layout.positions.get(e.from)!,
        layout.positions.get(e.to)!,
        boxes,
      );
      const on = onPath.pairs.has(e.id);
      const dim = !!scenario && !on;
      const color =
        on && scenario ? OUTCOME_COLOR[scenario.outcome] : dim ? "#d0d5dd" : "#98a2b3";
      return {
        id: e.id,
        type: "flow" as const,
        source: e.from,
        target: e.to,
        sourceHandle: `s-${s}`,
        targetHandle: `t-${t}`,
        label: says(e.label, e.to),
        data: { state: on ? "on" : dim ? "dim" : "plain" },
        style: { stroke: color, strokeWidth: on ? 2.5 : 1.5 },
        markerEnd: { type: MarkerType.ArrowClosed, color, width: 14, height: 14 },
        zIndex: 0,
      };
    });
  }, [layout, edges, onPath, scenario, process]);

  return (
    <div ref={box} className={`chart${scenario ? ` o-${scenario.outcome}` : ""}`} style={{ width: "100%", height: "100%", position: "relative" }}>
    <ReactFlow
      nodes={nodes}
      edges={rfEdges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      nodesDraggable={false}
      nodesConnectable={false}
      minZoom={0.15}
      panOnScroll
      zoomOnPinch
      onNodeClick={(_, n) => n.type === "step" && onSelect(n.id)}
      onNodeDoubleClick={(_, n) => {
        const s = process.steps.find((x) => x.id === n.id);
        if (s?.subprocess && modelled.has(s.subprocess)) onDrill(s.subprocess);
      }}
      onEdgeClick={(_, e) => onSelect(e.source)}
      onPaneClick={() => onSelect(undefined)}
      proOptions={{ hideAttribution: true }}
    >
      <Background gap={24} size={1} color="#e4e7ec" />
      <Controls showInteractive={false} />
      <MiniMap
        pannable
        zoomable
        style={{ width: 150, height: 104 }}
        maskColor="rgba(246, 247, 249, 0.72)"
        nodeBorderRadius={4}
        nodeColor={(n) =>
          n.type === "lane"
            ? "#ffffff"
            : (n.data as { dim?: boolean }).dim
              ? "#e4e7ec"
              : (n.data as { onPath?: boolean }).onPath
                ? "#12b76a"
                : "#98a2b3"
        }
      />
    </ReactFlow>
    {layout && <StickyLaneHeads layout={layout} />}
    </div>
  );
}
