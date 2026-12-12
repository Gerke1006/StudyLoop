import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  FileStack,
  FileText,
  FolderOpen,
  List,
  Network,
  NotebookPen,
  Plus,
  UploadCloud,
} from "lucide-react";
import { request } from "./api";
import { useCourseView } from "./useCourseView";
import { lineage } from "./domain";
import type { Course, Mutate, Relation, Tab } from "./types";
import type { TopicEntry } from "./bubbleMotion";
import Graph from "./Graph";
import Concepts from "./Concepts";
import Materials from "./Materials";
import Details from "./Details";
import { Dialog, Empty, ErrorBox, MutationError } from "./ui";

// Expose the latest choice immediately, while writing scores for a concept in order.
type Score = number | null;
const views = [
  { id: "graph", text: "知识图谱", icon: Network },
  { id: "concepts", text: "知识清单", icon: List },
  { id: "materials", text: "资料库", icon: FolderOpen },
] as const;

const ViewPanel = memo(
  function ViewPanel({
    id,
    active,
    children,
  }: {
    id: Tab;
    active: boolean;
    children: ReactNode;
  }) {
    const [visited, setVisited] = useState(active);
    useEffect(() => {
      if (active) setVisited(true);
    }, [active]);
    return (
      <div id={"course-view-" + id} className="view-panel" hidden={!active}>
        {(visited || active) && children}
      </div>
    );
  },
  (prev, next) => !prev.active && !next.active,
);

export default function Workspace({
  courseId,
  initialCourse,
  initialTopic,
}: {
  courseId: string;
  initialCourse?: Course;
  initialTopic?: TopicEntry;
}) {
  const base = "/courses/" + encodeURIComponent(courseId);
  const entry = initialCourse?.concepts.find((n) => n.id === initialTopic?.id);
  const enterBranch =
    entry && initialCourse?.concepts.some((n) => n.parentId === entry.id);
  const [savedCourse, setCourse] = useState<Course | null>(() =>
      initialCourse?.id === courseId ? initialCourse : null,
    ),
    [error, setError] = useState(""),
    [trail, setTrail] = useState<string[]>(enterBranch ? [entry.id] : []),
    [detail, setDetail] = useState<{ id: string; exam: boolean } | null>(
      entry && !enterBranch ? { id: entry.id, exam: false } : null,
    );
  const [edge, setEdge] = useState<Relation | null>(null),
    [explanation, setExplanation] = useState(""),
    [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false),
    [busy, setBusy] = useState(0);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const [tab, setTab] = useCourseView(courseId);
  const [pendingScores, setPendingScores] = useState<Record<string, Score>>({});
  const scores = useRef(new Map<string, Score>());
  const course = useMemo(() => {
    if (!savedCourse || !Object.keys(pendingScores).length) return savedCourse;
    return {
      ...savedCourse,
      concepts: savedCourse.concepts.map((n) =>
        n.id in pendingScores ? { ...n, rating: pendingScores[n.id] } : n,
      ),
    };
  }, [savedCourse, pendingScores]);
  const tabs = useRef<HTMLElement>(null);
  const ready = !!course;
  useLayoutEffect(() => {
    const bar = tabs.current;
    if (!bar) return;
    const buttons = Array.from(bar.querySelectorAll("button"));
    const active = buttons.find(
      (el) => el.getAttribute("aria-pressed") === "true",
    );
    if (!active) return;
    const measure = () => {
      bar.style.setProperty("--tab-left", active.offsetLeft + "px");
      bar.style.setProperty("--tab-width", active.offsetWidth + "px");
    };
    measure();
    const observer = new ResizeObserver(measure);
    buttons.forEach((button) => observer.observe(button));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [tab, ready]);
  const sequence = useRef(0);
  const mounted = useRef(true);
  const reload = useCallback(async () => {
    if (!mounted.current) return;
    const serial = ++sequence.current;
    try {
      const c = await request<Course>(base);
      if (serial === sequence.current) {
        setCourse(c);
        document.title = c.title + " · StudyLoop";
      }
    } catch (e) {
      if (serial === sequence.current) setError((e as Error).message);
    }
  }, [base]);
  useEffect(() => {
    mounted.current = true;
    void reload();
    return () => {
      mounted.current = false;
      sequence.current++;
      document.title = "StudyLoop · 我的课程";
    };
  }, [reload]);
  const pending = course?.documents.some(
    (d) => d.status === "queued" || d.status === "processing",
  );
  useEffect(() => {
    if (!pending) return;
    const t = window.setInterval(() => void reload(), 1500);
    return () => clearInterval(t);
  }, [pending, reload]);
  const mutate: Mutate = async (path, method, body) => {
    setBusy((n) => n + 1);
    setError("");
    try {
      await request(base + path, method, body);
      await reload();
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy((n) => n - 1);
    }
  };
  async function rate(id: string, rating: Score) {
    const queue = scores.current;
    const writing = queue.has(id);
    queue.set(id, rating);
    setError("");
    setPendingScores((prev) => ({ ...prev, [id]: rating }));
    if (writing) return;
    for (;;) {
      const value = queue.get(id) ?? null;
      try {
        await request(base + "/concepts/" + id, "PATCH", { rating: value });
        // Discard a course snapshot fetched before this save was confirmed.
        sequence.current++;
        setCourse(
          (prev) =>
            prev && {
              ...prev,
              concepts: prev.concepts.map((n) =>
                n.id === id ? { ...n, rating: value } : n,
              ),
            },
        );
      } catch (e) {
        if (queue.get(id) === value) setError((e as Error).message);
      }
      if (queue.get(id) === value) break;
    }
    queue.delete(id);
    setPendingScores((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    void reload();
  }
  if (!course)
    return (
      <main className="shell workspace" aria-busy={!error}>
        {error ? (
          <ErrorBox message={error} retry={reload} />
        ) : (
          <div className="workspace-placeholder" role="status">
            <span className="visually-hidden">正在打开课程…</span>
            <i />
            <i />
            <i />
            <div />
          </div>
        )}
      </main>
    );
  const node = course.concepts.find((n) => n.id === detail?.id);
  function locate(id: string) {
    if (!course) return;
    setDetail(null);
    setTab("graph");
    const branch = lineage(course.concepts, id).map((n) => n.id);
    const hasChildren = course.concepts.some((c) => c.parentId === id);
    setTrail(hasChildren ? branch : branch.slice(0, -1));
    if (!hasChildren) setHighlighted(id);
    else setHighlighted(null);
  }
  const roots = course.concepts.filter((n) => !n.parentId);
  return (
    <MutationError.Provider value={error}>
      <main className="shell workspace" aria-busy={busy > 0}>
        <div className="workspace-title">
          <div>
            <h1>{course.title}</h1>
            <div className="course-meta">
              <span>
                <FileStack size={14} />
                {course.documents.length} 份资料
              </span>
              <span>
                <Network size={14} />
                {course.concepts.length} 个知识点
              </span>
              {course.isDemo && <span className="demo-label">示例课程</span>}
            </div>
          </div>
          <button className="primary" onClick={() => setTab("materials")}>
            <UploadCloud size={16} />
            导入资料
          </button>
        </div>
        <nav className="tabs workspace-tabs" ref={tabs} aria-label="课程视图">
          {views.map((t, index) => (
            <button
              key={t.id}
              className={tab === t.id ? "active" : ""}
              aria-pressed={tab === t.id}
              aria-controls={"course-view-" + t.id}
              onKeyDown={(event) => {
                const next =
                  event.key === "ArrowRight"
                    ? (index + 1) % views.length
                    : event.key === "ArrowLeft"
                      ? (index + views.length - 1) % views.length
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? views.length - 1
                          : -1;
                if (next < 0) return;
                event.preventDefault();
                setTab(views[next].id);
                tabs.current?.querySelectorAll("button")[next].focus();
              }}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={17} />
              {t.text}
            </button>
          ))}
          <i className="tab-underline" aria-hidden="true" />
        </nav>
        {error && (
          <ErrorBox
            message={error}
            retry={() => {
              setError("");
              void reload();
            }}
          />
        )}
        <ViewPanel id="graph" active={tab === "graph"}>
          <div className="graph-layout">
            <Graph
              course={course}
              trail={trail}
              start={initialTopic?.start}
              setTrail={(v) => {
                setHighlighted(null);
                setTrail(v);
              }}
              highlight={highlighted}
              select={(id) => setDetail({ id, exam: false })}
              editRelation={(e) => {
                setEdge(e);
                setExplanation(e.explanation);
                setEditing(false);
                setDeleting(false);
              }}
              upload={() => setTab("materials")}
            />
            <aside className="graph-aside">
              <section className="aside-card">
                <div className="panel-heading">
                  <h2>
                    <BookOpen size={18} />
                    课程主题
                  </h2>
                  <span className="count">{roots.length}</span>
                </div>
                {roots.length ? (
                  <ul className="topic-list">
                    {roots.map((r, i) => (
                      <li key={r.id}>
                        <button
                          aria-current={
                            trail[0] === r.id ? "location" : undefined
                          }
                          onClick={() =>
                            course.concepts.some((n) => n.parentId === r.id)
                              ? locate(r.id)
                              : setDetail({ id: r.id, exam: false })
                          }
                        >
                          <span className="topic-number" aria-hidden="true">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span>{r.name}</span>
                          <ChevronRight size={15} />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty>等待导入资料</Empty>
                )}
              </section>
              <section className="aside-card">
                <div className="panel-heading">
                  <h2>
                    <FileText size={17} />
                    资料来源
                  </h2>
                  <button
                    className="icon"
                    title="打开资料库"
                    aria-label="打开资料库"
                    onClick={() => setTab("materials")}
                  >
                    <ArrowUpRight size={16} />
                  </button>
                </div>
                {course.documents.slice(0, 4).map((d) => (
                  <button
                    className="source-link"
                    key={d.id}
                    onClick={() => setTab("materials")}
                  >
                    <FileText size={15} />
                    <span>{d.name}</span>
                  </button>
                ))}
                {!course.documents.length && (
                  <button
                    className="text-action"
                    onClick={() => setTab("materials")}
                  >
                    <Plus size={15} />
                    添加第一份资料
                  </button>
                )}
              </section>
            </aside>
          </div>
        </ViewPanel>
        <ViewPanel id="concepts" active={tab === "concepts"}>
          <Concepts
            course={course}
            select={(id, exam = false) => setDetail({ id, exam })}
            locate={locate}
          />
        </ViewPanel>
        <ViewPanel id="materials" active={tab === "materials"}>
          <Materials course={course} mutate={mutate} />
        </ViewPanel>
        {node && detail && (
          <Details
            key={node.id}
            course={course}
            node={node}
            exam={detail.exam}
            close={() => setDetail(null)}
            mutate={mutate}
            rate={(value) => void rate(node.id, value)}
            saving={node.id in pendingScores}
            locate={() => locate(node.id)}
          />
        )}
        {edge && (
          <Dialog title="知识点之间的联系" onClose={() => setEdge(null)}>
            <div className="edge-pair">
              {course.concepts.find((n) => n.id === edge.source)?.name}{" "}
              <span>↔</span>{" "}
              {course.concepts.find((n) => n.id === edge.target)?.name}
            </div>
            {editing ? (
              <label className="field">
                关系说明
                <textarea
                  autoFocus
                  rows={3}
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                />
              </label>
            ) : (
              <blockquote>{edge.explanation}</blockquote>
            )}
            {deleting ? (
              <div className="actions">
                <button onClick={() => setDeleting(false)}>取消</button>
                <button
                  className="danger"
                  onClick={async () => {
                    if (await mutate("/relations/" + edge.id, "DELETE"))
                      setEdge(null);
                  }}
                >
                  确认删除连线
                </button>
              </div>
            ) : editing ? (
              <div className="actions">
                <button onClick={() => setEditing(false)}>取消</button>
                <button
                  className="primary"
                  disabled={!explanation.trim()}
                  onClick={async () => {
                    if (
                      await mutate("/relations/" + edge.id, "PATCH", {
                        explanation: explanation.trim(),
                      })
                    )
                      setEdge(null);
                  }}
                >
                  保存
                </button>
              </div>
            ) : (
              <div className="actions">
                <button onClick={() => setDeleting(true)}>删除连线</button>
                <button onClick={() => setEditing(true)}>
                  <NotebookPen size={15} />
                  改写说明
                </button>
              </div>
            )}
          </Dialog>
        )}
      </main>
    </MutationError.Provider>
  );
}
