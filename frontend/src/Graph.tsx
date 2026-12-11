import { useMemo, useRef, useState } from "react";
import {
  Background,
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  Controls,
  getStraightPath,
  type EdgeProps,
  type NodeProps,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowUpRight,
  ChevronRight,
  CornerUpLeft,
  Maximize2,
  Network,
  ScanText,
  Waypoints,
} from "lucide-react";
import { lineage, scopeOf } from "./domain";
import type { Course, Concept, Relation } from "./types";
import { Empty } from "./ui";

type BubbleData = {
  name: string;
  meta: string;
  related: boolean;
  index: number;
  active: boolean;
  size: number;
  open: (origin: DOMRect) => void;
};
function Bubble({ data }: NodeProps<Node<BubbleData>>) {
  return (
    <>
      <Handle type="target" position={Position.Top} />
      <button
        title={data.name}
        className={
          "bubble " +
          (data.related ? "other" : "inside") +
          " tint-" +
          (data.index % 3) +
          (data.active ? " focused" : "")
        }
        onClick={(event) =>
          data.open(event.currentTarget.getBoundingClientRect())
        }
        style={
          {
            "--size": data.size + "px",
          } as React.CSSProperties
        }
      >
        <span className="bubble-name">{data.name}</span>
        <span className="bubble-meta">{data.meta}</span>
      </button>
      <Handle type="source" position={Position.Bottom} />
    </>
  );
}
const nodeTypes = { bubble: Bubble };
function LinkEdge(props: EdgeProps) {
  const [path, x, y] = getStraightPath(props);
  return (
    <>
      <BaseEdge
        id={props.id}
        path={path}
        style={{
          stroke: "var(--graph-link)",
          strokeWidth: 2,
          strokeDasharray: "4 5",
        }}
        interactionWidth={34}
      />
      <EdgeLabelRenderer>
        <button
          title="查看关系说明"
          aria-label={"查看关系说明：" + props.data?.label}
          className="edge-dot nodrag nopan"
          style={{
            transform:
              "translate(-50%, -50%) translate(" + x + "px," + y + "px)",
          }}
          onClick={() => {
            (props.data?.open as () => void)();
          }}
        >
          <Waypoints size={13} />
        </button>
      </EdgeLabelRenderer>
    </>
  );
}
const edgeTypes = { connection: LinkEdge };
function positions(
  count: number,
  index: number,
  outer: boolean,
  coreCount: number,
) {
  if (!outer && count === 1) return { x: 0, y: 0 };
  const columns = Math.max(2, Math.ceil(Math.sqrt(coreCount * 1.5)));
  const rows = Math.ceil(coreCount / columns);
  if (outer) {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / count;
    return {
      x: Math.cos(angle) * Math.max(columns * 115, count * 32, 285),
      y: Math.sin(angle) * Math.max(rows * 107, count * 20, 210),
    };
  }
  const row = Math.floor(index / columns),
    col = index % columns,
    width = Math.min(columns, count - row * columns);
  return {
    x: (col - (width - 1) / 2) * 197,
    y: (row - (rows - 1) / 2) * 154 + (width > 1 && col % 2 ? 22 : -10),
  };
}

export default function Graph({
  course,
  trail,
  setTrail,
  highlight,
  select,
  editRelation,
  upload,
}: {
  course: Course;
  trail: string[];
  highlight: string | null;
  setTrail: (trail: string[]) => void;
  select: (id: string) => void;
  editRelation: (edge: Relation) => void;
  upload: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const transitionOrigin = useRef<DOMRect | null>(null);
  const validTrail = trail.filter((id) =>
    course.concepts.some((c) => c.id === id),
  );
  const current = validTrail.at(-1) ?? null,
    focus = course.concepts.find((n) => n.id === current);
  const { local, related } = useMemo(
    () => scopeOf(course, current),
    [course, current],
  );
  function explore(n: Concept, origin: DOMRect) {
    if (course.concepts.some((c) => c.parentId === n.id)) {
      transitionOrigin.current = origin;
      const before = validTrail.indexOf(n.id);
      setTrail(
        before < 0 ? [...validTrail, n.id] : validTrail.slice(0, before + 1),
      );
    } else select(n.id);
  }
  const all = [...local, ...related];
  const nodes = all.map((n, i) => {
    const other = i >= local.length,
      children = course.concepts.filter((x) => x.parentId === n.id).length;
    const size = other
      ? Math.min(136, Math.max(108, 91 + n.name.length * 4))
      : Math.min(148, Math.max(117, 103 + n.name.length * 3));
    const pos = positions(
      other ? related.length : local.length,
      other ? i - local.length : i,
      other,
      local.length,
    );
    const parent = lineage(course.concepts, n.id).at(-2);
    return {
      id: n.id,
      type: "bubble",
      position: { x: pos.x - size / 2, y: pos.y - size / 2 },
      width: size,
      height: size,
      data: {
        name: n.name,
        size,
        meta: other
          ? "关联 · " + (parent?.name ?? "课程主题")
          : children
            ? children + " 个子知识点"
            : "查看内容",
        related: other,
        index: i,
        active: n.id === highlight,
        open: (origin: DOMRect) => explore(n, origin),
      },
    };
  });
  const ids = new Set(all.map((n) => n.id));
  const edges = course.relations
    .filter((e) => ids.has(e.source) && ids.has(e.target))
    .map((e) => ({
      ...e,
      type: "connection",
      data: { label: e.explanation, open: () => editRelation(e) },
    }));
  return (
    <div className={"graph-panel " + (expanded ? "expanded" : "")}>
      <div className="graph-crumbs">
        <div className="path">
          <button onClick={() => setTrail([])}>
            <Network size={16} />
            全图
          </button>
          {validTrail.map((id, i) => (
            <span key={id}>
              <ChevronRight size={13} />
              <button onClick={() => setTrail(validTrail.slice(0, i + 1))}>
                {course.concepts.find((n) => n.id === id)?.name}
              </button>
            </span>
          ))}
        </div>
        <button
          className="icon"
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? "收起画布" : "放大画布"}
          title={expanded ? "收起画布" : "放大画布"}
        >
          <Maximize2 size={16} />
        </button>
      </div>
      <div className="canvas" ref={canvas}>
        <div className="map-key">
          <span>
            <i />
            当前主题
          </span>
          <span>
            <i />
            关联主题
          </span>
        </div>
        {all.length > 0 ? (
          <ReactFlow
            key={[course.id, current, all.length, expanded].join("/")}
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={() => {
              const origin = transitionOrigin.current;
              transitionOrigin.current = null;
              if (
                !origin ||
                window.matchMedia("(prefers-reduced-motion: reduce)").matches
              )
                return;
              requestAnimationFrame(() => {
                for (const bubble of canvas.current?.querySelectorAll<HTMLButtonElement>(
                  "button.bubble",
                ) ?? []) {
                  const target = bubble.getBoundingClientRect();
                  const zoom = target.width / bubble.offsetWidth;
                  if (!zoom) continue;
                  const x =
                    (origin.x +
                      origin.width / 2 -
                      target.x -
                      target.width / 2) /
                    zoom;
                  const y =
                    (origin.y +
                      origin.height / 2 -
                      target.y -
                      target.height / 2) /
                    zoom;
                  bubble.animate(
                    [
                      {
                        transform: `translate(${x}px,${y}px) scale(.35)`,
                        opacity: 0.25,
                      },
                      { transform: "translate(0,0) scale(1)", opacity: 1 },
                    ],
                    { duration: 390, easing: "cubic-bezier(.2,.68,.3,1)" },
                  );
                }
              });
            }}
            onEdgeClick={(_, e) =>
              editRelation(course.relations.find((r) => r.id === e.id)!)
            }
            fitView
            fitViewOptions={{ padding: 0.28, maxZoom: 1.05 }}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            minZoom={0.05}
            maxZoom={2}
            panOnScroll={false}
            zoomOnScroll={false}
          >
            <Background gap={20} size={1.1} color="var(--graph-grid)" />
            <Controls showInteractive={false} position="bottom-left" />
          </ReactFlow>
        ) : (
          <div className="canvas-empty">
            <Empty>上传课程资料后，知识泡泡会出现在这里。</Empty>
            <button onClick={upload}>
              前往资料库
              <ArrowUpRight size={15} />
            </button>
          </div>
        )}
        {focus && (
          <div className="canvas-actions">
            <button onClick={() => setTrail(validTrail.slice(0, -1))}>
              <CornerUpLeft size={15} />
              上一层
            </button>
            <button onClick={() => select(focus.id)}>
              <ScanText size={15} />
              查看内容
            </button>
          </div>
        )}
      </div>
      <div className="graph-hint">
        <Waypoints size={14} />
        <span>点开泡泡探索子主题，点击连线查看关系。</span>
      </div>
    </div>
  );
}
