/** Custom React Flow nodes: a step (shape by kind), a lane, an entity state. */
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import type { Step } from "./model.ts";

const SIDES = [Position.Top, Position.Bottom, Position.Left, Position.Right];

/** A source and a target handle on every side; edges pick the sides they need. */
function Handles() {
  return (
    <>
      {SIDES.map((p) => (
        <Handle
          key={`s-${p}`}
          id={`s-${p}`}
          type="source"
          position={p}
          className="h"
        />
      ))}
      {SIDES.map((p) => (
        <Handle
          key={`t-${p}`}
          id={`t-${p}`}
          type="target"
          position={p}
          className="h"
        />
      ))}
    </>
  );
}

export const KIND_LABEL: Record<Step["kind"], string> = {
  start: "start",
  action: "action",
  decision: "decision",
  wait: "wait",
  external: "external call",
  error: "error",
  end: "end",
};

/** A small outline of each step kind, for the legend: the same corners the step cards use. */
export function Shape({
  kind,
  w,
  h,
}: {
  kind: Step["kind"];
  w: number;
  h: number;
}) {
  const i = 2; // inset, so the stroke is not clipped
  const W = w - 2 * i;
  const H = h - 2 * i;
  switch (kind) {
    case "start":
      return <rect x={i} y={i} width={W} height={H} rx={H / 2} />;
    case "end":
      return (
        <>
          <rect x={i} y={i} width={W} height={H} rx={H / 2} />
          <rect x={i + 3} y={i + 3} width={W - 6} height={H - 6} rx={(H - 6) / 2} className="inner" />
        </>
      );
    case "external":
      return (
        <path
          d={`M${i + 2},${i} H${w - i - 8} Q${w - i},${i} ${w - i},${i + 8} V${h - i - 2} Q${w - i},${h - i} ${w - i - 2},${h - i} H${i + 8} Q${i},${h - i} ${i},${h - i - 8} V${i + 2} Q${i},${i} ${i + 2},${i} Z`}
        />
      );
    case "decision":
      return <rect x={i} y={i} width={W} height={H} rx={7} />;
    default:
      return <rect x={i} y={i} width={W} height={H} rx={5} />;
  }
}

export type StepNodeData = {
  step: Step;
  w: number;
  h: number;
  /** Positions of this step in the selected scenario's path (1-based). */
  order: number[];
  dim: boolean;
  onPath: boolean;
  drillable: boolean;
  /** On a branch: the step is new there, or differs from the base. */
  change?: "added" | "changed";
};
export type StepNodeT = Node<StepNodeData, "step">;

/** A step as a card: its corners say its kind (pill = start/end, soft = decision, tab = external call). */
export function StepNode({ data, selected }: NodeProps<StepNodeT>) {
  const { step, w, h } = data;
  const low = step.confidence !== "confirmed";
  const cls = [
    "card",
    `k-${step.kind}`,
    low && `c-${step.confidence}`,
    data.dim && "dim",
    data.onPath && "on-path",
    selected && "sel",
    step.subprocess && data.drillable && "drillable",
    data.change && `ch-${data.change}`,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={cls} style={{ width: w, height: h }} title={step.summary}>
      <span className="kind-tag">{KIND_LABEL[step.kind]}</span>
      <span className="name">{step.name}</span>
      {low && <span className="conf-badge">{step.confidence}</span>}
      {data.change && (
        <span className="change-badge" title={data.change === "added" ? "New on this branch" : "Changed on this branch"}>
          {data.change === "added" ? "new" : "changed"}
        </span>
      )}
      {data.order.length > 0 && <span className="order">{data.order.join(",")}</span>}
      {step.subprocess && (
        <span
          className={`sub-badge${data.drillable ? "" : " missing"}`}
          title={data.drillable ? `Double-click to open ${step.subprocess}` : `${step.subprocess} is not modelled yet`}
        >
          {data.drillable ? "open ›" : "not modelled"}
        </span>
      )}
      <Handles />
    </div>
  );
}

export type LaneNodeT = Node<
  { name: string; kind: string; w: number; h: number; alt?: boolean },
  "lane"
>;

export function LaneNode({ data }: NodeProps<LaneNodeT>) {
  return (
    <div
      className={`lane lane-${data.kind}${data.alt ? " alt" : ""}`}
      style={{ width: data.w, height: data.h }}
    >
      <div className="lane-head">
        <span className="lane-name">{data.name}</span>
        <span className="lane-kind">{data.kind}</span>
      </div>
    </div>
  );
}

export type StateNodeT = Node<
  {
    id: string;
    /** Height ELK laid the state out with: the card must match it, or edges stop short. */
    h: number;
    dim?: boolean;
    /** No modelled step moves into or out of it. */
    unreached?: boolean;
    summary?: string;
    terminal: boolean;
    initial: boolean;
    active: boolean;
  },
  "state"
>;

export function StateNode({ data, selected }: NodeProps<StateNodeT>) {
  return (
    <div
      className={`state${data.terminal ? " terminal" : ""}${data.active ? " active" : ""}${selected ? " sel" : ""}${data.dim ? " dim" : ""}${data.unreached ? " unreached" : ""}`}
      style={{ height: data.h }}
      title={data.summary}
    >
      {data.unreached && <span className="unreached-tag">not reached</span>}
      <code>{data.id}</code>
      {data.summary && <span className="state-sum">{data.summary}</span>}
      <Handles />
    </div>
  );
}

export function AnyNode() {
  return (
    <div className="any-state">
      <Handles />
      any state
    </div>
  );
}

export function InitialNode() {
  return (
    <div className="initial-dot">
      <Handles />
    </div>
  );
}
