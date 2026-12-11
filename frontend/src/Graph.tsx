import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  Background,
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  Controls,
  getStraightPath,
  getNodesBounds,
  getViewportForBounds,
  useReactFlow,
  type ReactFlowInstance,
  type Rect,
  type Viewport,
  type XYPosition,
  type EdgeProps,
  type NodeProps,
  type Node,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./graph-motion.css";
import {
  ArrowUpRight,
  ChevronRight,
  CornerUpLeft,
  Maximize2,
  Network,
  ScanText,
  Waypoints,
} from "lucide-react";
import { scopeOf } from "./domain";
import type { Course, Concept, Relation } from "./types";
import { Empty } from "./ui";

const fitOptions = { padding: 0.28, maxZoom: 1.05 };
const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const motionMs = 310;
type Transition = {
  scope: string | null;
  origin?: XYPosition;
  focusId?: string;
  focusFirst?: boolean;
};
type Frame = {
  scope: string | null;
  width: number;
  height: number;
  geometry: string;
};

function useCanvasSize(canvas: RefObject<HTMLDivElement | null>) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  // Measure after the canvas is attached. A hidden tab must not replace the last real size.
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const measure = () => {
      const width = el.clientWidth,
        height = el.clientHeight;
      if (width && height)
        setSize((s) =>
          s.width === width && s.height === height ? s : { width, height },
        );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [canvas]);

  return size;
}

// Keep one camera mounted. Remember a branch as the student actually left it,
// including manual pans/zoom. Ignore hidden tabs and course data refreshes.
function Camera({
  scope,
  bounds,
  canvas,
  size,
}: {
  scope: string | null;
  bounds: Rect;
  size: { width: number; height: number };
  canvas: RefObject<HTMLDivElement | null>;
}) {
  const flow = useReactFlow();
  const previous = useRef<Frame | null>(null);
  const visits = useRef(new Map<string | null, Frame & { view: Viewport }>());

  useLayoutEffect(() => {
    const { width, height } = size;
    if (
      !flow.viewportInitialized ||
      !width ||
      !height ||
      !canvas.current?.clientWidth
    )
      return;
    const geometry = [bounds.x, bounds.y, bounds.width, bounds.height].join(
      "/",
    );
    const last = previous.current;
    if (
      last?.scope === scope &&
      last.width === width &&
      last.height === height &&
      last.geometry === geometry
    )
      return;
    const current = flow.getViewport();
    if (last && last.scope !== scope)
      visits.current.set(last.scope, { ...last, view: current });
    const saved = visits.current.get(scope);
    const fitted = getViewportForBounds(
      bounds,
      width,
      height,
      0.05,
      fitOptions.maxZoom,
      fitOptions.padding,
    );
    // A saved desktop camera can put every node outside a portrait screen.
    // Restore manual framing only when the canvas and visible layout still match.
    const target =
      last?.scope !== scope &&
      saved?.width === width &&
      saved.height === height &&
      saved.geometry === geometry
        ? saved.view
        : fitted;
    previous.current = { scope, width, height, geometry };
    void flow.setViewport(target, {
      duration: !last || last.scope === scope || reducedMotion() ? 0 : motionMs,
      interpolate: "linear",
    });
  }, [bounds, canvas, flow, scope, size]);
  return null;
}

type BubbleData = {
  name: string;
  meta: string;
  related: boolean;
  index: number;
  active: boolean;
  size: number;
  center: XYPosition;
  transition?: Transition;
  keyboardTarget: boolean;
  open: (origin: DOMRect, keyboard: boolean) => void;
};
function Bubble({ data }: NodeProps<Node<BubbleData>>) {
  const button = useRef<HTMLButtonElement>(null);
  const { transition, center, keyboardTarget } = data;
  useLayoutEffect(() => {
    const el = button.current;
    if (!el || !transition) return;
    if (keyboardTarget) el.focus({ preventScroll: true });
    if (reducedMotion()) return;
    const origin = transition.origin;
    const start = origin
      ? `translate(${origin.x - center.x}px, ${origin.y - center.y}px) scale(.36)`
      : "scale(.88)";
    const easing = getComputedStyle(el).getPropertyValue("--ease-out").trim();
    const animation = el.animate(
      [
        { transform: start, opacity: origin ? 0.22 : 0.55 },
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
      ],
      { duration: motionMs, easing },
    );
    return () => animation.cancel();
  }, [transition, center.x, center.y, keyboardTarget]);
  return (
    <>
      <Handle type="target" position={Position.Top} />
      <button
        ref={button}
        title={data.name}
        className={
          "bubble " +
          (data.related ? "other" : "inside") +
          " tint-" +
          (data.index % 3) +
          (data.active ? " focused" : "")
        }
        onClick={(event) =>
          data.open(
            event.currentTarget.getBoundingClientRect(),
            event.detail === 0,
          )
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
  compact: boolean,
) {
  if (!outer && count === 1) return { x: 0, y: 0 };
  const columns = Math.max(
    2,
    Math.ceil(Math.sqrt(coreCount * (compact ? 0.85 : 1.5))),
  );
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
    x: (col - (width - 1) / 2) * (compact ? 165 : 197),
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
  const canvasSize = useCanvasSize(canvas);
  const flow = useRef<Pick<ReactFlowInstance, "screenToFlowPosition"> | null>(
    null,
  );
  const passage = useRef<Transition | undefined>(undefined);
  const { byId, childCounts } = useMemo(() => {
    const byId = new Map(course.concepts.map((n) => [n.id, n]));
    const childCounts = new Map<string, number>();
    for (const n of course.concepts)
      if (n.parentId)
        childCounts.set(n.parentId, (childCounts.get(n.parentId) ?? 0) + 1);
    return { byId, childCounts };
  }, [course.concepts]);
  const validTrail = trail.filter((id) => byId.has(id));
  const current = validTrail.at(-1) ?? null,
    focus = current ? byId.get(current) : null;
  const { local, related } = useMemo(
    () => scopeOf(course, current),
    [course, current],
  );
  function navigate(next: string[], keyboard: boolean, origin?: DOMRect) {
    const scope = next.at(-1) ?? null;
    if (scope === current) return;
    passage.current = {
      scope,
      origin:
        origin &&
        flow.current?.screenToFlowPosition({
          x: origin.x + origin.width / 2,
          y: origin.y + origin.height / 2,
        }),
      focusId:
        keyboard && next.length < validTrail.length
          ? validTrail[next.length]
          : undefined,
      focusFirst: keyboard && next.length >= validTrail.length,
    };
    setTrail(next);
  }
  function explore(n: Concept, origin: DOMRect, keyboard: boolean) {
    if (childCounts.has(n.id)) {
      const before = validTrail.indexOf(n.id);
      navigate(
        before < 0 ? [...validTrail, n.id] : validTrail.slice(0, before + 1),
        keyboard,
        origin,
      );
    } else select(n.id);
  }
  useEffect(() => {
    if (!expanded) return;
    const dismiss = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector("dialog[open]"))
        setExpanded(false);
    };
    window.addEventListener("keydown", dismiss);
    return () => window.removeEventListener("keydown", dismiss);
  }, [expanded]);
  const all = [...local, ...related];
  const transition =
    passage.current?.scope === current ? passage.current : undefined;
  const nodes = all.map((n, i) => {
    const other = i >= local.length,
      children = childCounts.get(n.id) ?? 0;
    const size = other
      ? Math.min(136, Math.max(108, 91 + n.name.length * 4))
      : Math.min(148, Math.max(117, 103 + n.name.length * 3));
    const pos = positions(
      other ? related.length : local.length,
      other ? i - local.length : i,
      other,
      local.length,
      canvasSize.width > 0 && canvasSize.width < 480,
    );
    const parent = n.parentId ? byId.get(n.parentId) : undefined;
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
        center: pos,
        transition,
        keyboardTarget:
          transition?.focusId === n.id ||
          (transition?.focusFirst === true && i === 0),
        open: (origin: DOMRect, keyboard: boolean) =>
          explore(n, origin, keyboard),
      },
    };
  });
  const bounds = getNodesBounds(nodes);
  const ids = new Set(all.map((n) => n.id));
  const edges = course.relations
    .filter((e) => ids.has(e.source) && ids.has(e.target))
    .map((e) => ({
      ...e,
      type: "connection",
      data: { label: e.explanation, open: () => editRelation(e) },
    }));
  return (
    <div
      className={"graph-panel " + (expanded ? "expanded" : "")}
      style={{ "--branch-duration": `${motionMs}ms` } as React.CSSProperties}
    >
      <div className="graph-crumbs">
        <div className="path">
          <button onClick={(event) => navigate([], event.detail === 0)}>
            <Network size={16} />
            全图
          </button>
          {validTrail.map((id, i) => (
            <span key={id}>
              <ChevronRight size={13} />
              <button
                aria-current={
                  i === validTrail.length - 1 ? "location" : undefined
                }
                onClick={(event) =>
                  navigate(validTrail.slice(0, i + 1), event.detail === 0)
                }
              >
                {byId.get(id)?.name}
              </button>
            </span>
          ))}
        </div>
        <button
          className="icon"
          onClick={() => setExpanded(!expanded)}
          aria-pressed={expanded}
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
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            onInit={(instance) => {
              flow.current = instance;
            }}
            ariaLabelConfig={{
              "controls.ariaLabel": "画布视角",
              "controls.zoomIn.ariaLabel": "放大知识图",
              "controls.zoomOut.ariaLabel": "缩小知识图",
              "controls.fitView.ariaLabel": "显示全部知识点",
            }}
            onEdgeClick={(_, e) => e.data?.open()}
            fitView
            fitViewOptions={fitOptions}
            nodesFocusable={false}
            nodesDraggable={false}
            nodesConnectable={false}
            elementsSelectable={false}
            minZoom={0.05}
            maxZoom={2}
            panOnScroll={false}
            zoomOnScroll={expanded}
            preventScrolling={expanded}
            autoPanOnNodeFocus={false}
          >
            <Background gap={20} size={1.1} color="var(--graph-grid)" />
            <Controls
              showInteractive={false}
              position="bottom-left"
              fitViewOptions={{
                ...fitOptions,
                duration: reducedMotion() ? 0 : motionMs,
                interpolate: "linear",
              }}
            />
            <Camera
              scope={current}
              bounds={bounds}
              canvas={canvas}
              size={canvasSize}
            />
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
      </div>
      <div className="graph-footer">
        <div className="graph-hint">
          <Waypoints size={14} />
          <span>点开泡泡探索子主题，点连线看关系。拖动画布可移动视角。</span>
        </div>
        {focus && (
          <div className="canvas-actions">
            <button
              onClick={(event) =>
                navigate(validTrail.slice(0, -1), event.detail === 0)
              }
            >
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
    </div>
  );
}
