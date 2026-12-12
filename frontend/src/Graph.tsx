import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  Handle,
  Position,
  ReactFlow,
  Controls,
  getViewportForBounds,
  useReactFlow,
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
  Link2,
} from "lucide-react";
import {
  motionMs,
  reducedMotion,
  popBubble,
  type BubbleStart,
} from "./bubbleMotion";
import { traceLink } from "./bubbleLinks";
import BubbleButton, { type Transition } from "./BubbleButton";
import { scopeOf } from "./domain";
import type { Course, Concept, Relation } from "./types";
import { Empty } from "./ui";

const fitOptions = { padding: 0.245, maxZoom: 1.08 };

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
    // Install the destination camera before unfolding the new level.
    // This keeps a tap under the pointer even if the two levels use different zooms.
    void flow.setViewport(target);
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
  open: (button: HTMLButtonElement, keyboard: boolean) => void;
};
function Bubble({ data }: NodeProps<Node<BubbleData>>) {
  return (
    <>
      <Handle type="target" position={Position.Top} />
      <BubbleButton
        title={data.name}
        className={
          (data.related ? "other" : "inside") + (data.active ? " focused" : "")
        }
        size={data.size}
        index={data.index}
        onOpen={data.open}
        transition={data.transition}
        keyboardTarget={data.keyboardTarget}
      >
        <span className="bubble-name">{data.name}</span>
        <span className="bubble-meta">{data.meta}</span>
      </BubbleButton>
      <Handle type="source" position={Position.Bottom} />
    </>
  );
}
const nodeTypes = { bubble: Bubble };
function LinkEdge(props: EdgeProps) {
  const { path, x, y } = props.data!.link as ReturnType<typeof traceLink>;
  return (
    <>
      <BaseEdge
        id={props.id}
        path={path}
        style={{
          stroke: "var(--graph-link)",
          strokeWidth: 1.5,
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
          <Link2 size={15} />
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
  if (!outer && !compact && count <= 4) {
    // Small sets of bubbles follow a loose wave rather than a grid.
    const offset =
      count === 4
        ? [46, -66, 55, -40]
        : count === 3
          ? [42, -52, 28]
          : [-18, 18];
    return {
      x: (index - (count - 1) / 2) * (count === 4 ? 211 : 245),
      y: offset[index],
    };
  }
  const columns = Math.max(
    2,
    Math.ceil(Math.sqrt(coreCount * (compact ? 0.85 : 1.5))),
  );
  const rows = Math.ceil(coreCount / columns);
  if (outer) {
    const angle = -Math.PI / 2 + (Math.PI * 2 * index) / count;
    return {
      x: Math.cos(angle) * Math.max(columns * 115, count * 37, 312),
      y: Math.sin(angle) * Math.max(rows * 125, count * 32, 232),
    };
  }
  const row = Math.floor(index / columns),
    col = index % columns,
    width = Math.min(columns, count - row * columns);
  return {
    x: (col - (width - 1) / 2) * (compact ? 209 : 226),
    y: (row - (rows - 1) / 2) * 195 + (width > 1 && col % 2 ? 22 : -10),
  };
}

export default function Graph({
  course,
  trail,
  start,
  setTrail,
  highlight,
  select,
  editRelation,
  upload,
}: {
  course: Course;
  trail: string[];
  start?: BubbleStart;
  highlight: string | null;
  setTrail: (trail: string[]) => void;
  select: (id: string) => void;
  editRelation: (edge: Relation) => void;
  upload: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const canvasSize = useCanvasSize(canvas);
  const passage = useRef<Transition | undefined>(
    start && trail.length
      ? {
          trail,
          origin: start.origin,
          returning: false,
          focusFirst: start.keyboard,
        }
      : undefined,
  );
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
  function navigate(next: string[], keyboard: boolean, origin?: XYPosition) {
    const scope = next.at(-1) ?? null;
    if (scope === current) return;
    passage.current = {
      trail: next,
      returning: next.length < validTrail.length,
      origin,
      focusId:
        keyboard && next.length < validTrail.length
          ? validTrail[next.length]
          : undefined,
      focusFirst: keyboard && next.length >= validTrail.length,
    };
    setTrail(next);
  }
  function explore(n: Concept, button: HTMLButtonElement, keyboard: boolean) {
    if (childCounts.has(n.id)) {
      const before = validTrail.indexOf(n.id);
      navigate(
        before < 0 ? [...validTrail, n.id] : validTrail.slice(0, before + 1),
        keyboard,
        popBubble(button, keyboard).origin,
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
    passage.current?.trail === trail ? passage.current : undefined;
  const nodes = all.map((n, i) => {
    const other = i >= local.length,
      children = childCounts.get(n.id) ?? 0;
    const size = other
      ? Math.min(148, Math.max(126, 110 + n.name.length * 4))
      : Math.min(174, 148 + Math.min(12, children * 4) + n.name.length);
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
        index: other
          ? 1 + ((i - local.length) % 2) * 2
          : (i + validTrail.length) % 4,
        active: n.id === highlight,
        center: pos,
        transition,
        keyboardTarget:
          transition?.focusId === n.id ||
          (transition?.focusFirst === true && i === 0),
        open: (button: HTMLButtonElement, keyboard: boolean) =>
          explore(n, button, keyboard),
      },
    };
  });
  const left = Math.min(...nodes.map((n) => n.position.x));
  const top = Math.min(...nodes.map((n) => n.position.y));
  const bounds = nodes.length
    ? {
        x: left,
        y: top,
        width: Math.max(...nodes.map((n) => n.position.x + n.width)) - left,
        height: Math.max(...nodes.map((n) => n.position.y + n.height)) - top,
      }
    : { x: 0, y: 0, width: 0, height: 0 };
  const bodies = nodes.map(({ id, width, data }) => ({
    id,
    radius: width / 2,
    ...data.center,
  }));
  const positionsById = new Map(bodies.map((body) => [body.id, body]));
  const edges = course.relations.flatMap((edge) => {
    const a = positionsById.get(edge.source),
      b = positionsById.get(edge.target);
    if (!a || !b) return [];
    return [
      {
        ...edge,
        type: "connection",
        data: {
          label: edge.explanation,
          open: () => editRelation(edge),
          link: traceLink(a, b, bodies),
        },
      },
    ];
  });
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
        {all.length > 0 ? (
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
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
            zoomOnDoubleClick={false}
            zoomOnScroll={expanded}
            preventScrolling={expanded}
            autoPanOnNodeFocus={false}
          >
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
          {related.length > 0
            ? "虚线环标出关联主题，点连线查看关系"
            : "点开泡泡，探索知识点"}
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
