import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  ChevronRight,
  FileStack,
  FileText,
  FolderOpen,
  LibraryBig,
  List,
  Network,
  NotebookPen,
  Plus,
  UploadCloud,
} from "lucide-react";
import { request } from "./api";
import { lineage } from "./domain";
import type { Course, Mutate, Relation, Tab } from "./types";
import Graph from "./Graph";
import Concepts from "./Concepts";
import Materials from "./Materials";
import Details from "./Details";
import { Dialog, Empty, ErrorBox, MutationError } from "./ui";

export default function Workspace({ courseId }: { courseId: string }) {
  const base = "/courses/" + encodeURIComponent(courseId);
  const [course, setCourse] = useState<Course | null>(null),
    [error, setError] = useState(""),
    [tab, setTab] = useState<Tab>("graph"),
    [trail, setTrail] = useState<string[]>([]),
    [detail, setDetail] = useState<{ id: string; exam: boolean } | null>(null);
  const [edge, setEdge] = useState<Relation | null>(null),
    [explanation, setExplanation] = useState(""),
    [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false),
    [busy, setBusy] = useState(0);
  const [highlighted, setHighlighted] = useState<string | null>(null);
  const sequence = useRef(0);
  const reload = useCallback(async () => {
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
    void reload();
    return () => {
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
  if (!course)
    return (
      <main className="shell loading">
        {error ? <ErrorBox message={error} retry={reload} /> : "正在打开课程…"}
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
        <div className="workspace-path">
          <a href="#/">
            <LibraryBig size={14} />
            我的课程
          </a>
          <ChevronRight size={13} />
          <span>{course.title}</span>
        </div>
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
        <nav className="tabs" aria-label="课程视图">
          {(
            [
              { id: "graph", text: "知识图谱", icon: Network },
              { id: "concepts", text: "知识清单", icon: List },
              { id: "materials", text: "资料库", icon: FolderOpen },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              className={tab === t.id ? "active" : ""}
              aria-pressed={tab === t.id}
              onClick={() => setTab(t.id)}
            >
              <t.icon size={17} />
              {t.text}
            </button>
          ))}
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
        {tab === "graph" ? (
          <div className="graph-layout">
            <Graph
              course={course}
              trail={trail}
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
              <section className="surface aside-card">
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
                          onClick={() =>
                            course.concepts.some((n) => n.parentId === r.id)
                              ? locate(r.id)
                              : setDetail({ id: r.id, exam: false })
                          }
                        >
                          <i className={"topic-dot c" + (i % 3)} />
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
              <section className="surface aside-card">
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
        ) : tab === "concepts" ? (
          <Concepts
            course={course}
            select={(id, exam = false) => setDetail({ id, exam })}
            locate={locate}
          />
        ) : (
          <Materials course={course} mutate={mutate} />
        )}
        {node && detail && (
          <Details
            key={node.id}
            course={course}
            node={node}
            exam={detail.exam}
            close={() => setDetail(null)}
            mutate={mutate}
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
