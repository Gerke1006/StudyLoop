import { useEffect, useState } from "react";
import {
  Plus,
  ArrowUpRight,
  BookOpen,
  Layers3,
  Network,
  FolderOpen,
  LibraryBig,
  LoaderCircle,
} from "lucide-react";
import { request } from "./api";
import type { Course, CourseSummary } from "./types";
import { Dialog, ErrorBox } from "./ui";

function Cover({ demo }: { demo?: Course }) {
  const names =
    demo?.concepts
      .filter((n) => !n.parentId)
      .slice(0, 3)
      .map((n) => n.name) ?? [];
  return (
    <div className="cover-art" aria-hidden="true">
      <div className="cover-orbit orbit-a" />
      <div className="cover-orbit orbit-b" />
      <div className="cover-orbit orbit-c" />
      <div className="cover-center">
        <Network size={30} strokeWidth={1.4} />
      </div>
      {names.map((name, i) => (
        <div key={name} className={"cover-satellite sat-" + i}>
          {name}
        </div>
      ))}
      <i className="spark sp1" />
      <i className="spark sp2" />
      <i className="spark sp3" />
    </div>
  );
}

export default function Home({ open }: { open: (id: string) => void }) {
  const [courses, setCourses] = useState<CourseSummary[]>([]),
    [demo, setDemo] = useState<Course>(),
    [loaded, setLoaded] = useState(false);
  const [creating, setCreating] = useState(false),
    [title, setTitle] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [formError, setFormError] = useState("");
  async function refresh() {
    setError("");
    try {
      const list = await request<CourseSummary[]>("/courses");
      setCourses(list);
      const sample = list.find((x) => x.isDemo);
      if (sample)
        setDemo(
          await request<Course>("/courses/" + encodeURIComponent(sample.id)),
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
  const sample = courses.find((c) => c.isDemo),
    own = courses.filter((c) => !c.isDemo);
  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setFormError("");
    try {
      const c = await request<CourseSummary>("/courses", "POST", {
        title: title.trim(),
      });
      open(c.id);
    } catch (e) {
      setFormError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const showCreate = () => {
    setCreating(true);
    setFormError("");
  };
  return (
    <main className="home shell">
      <div className="section-title">
        <div>
          <div className="eyeline">
            <LibraryBig size={15} /> 个人工作区
          </div>
          <h1>我的课程</h1>
        </div>
        <button className="primary" onClick={showCreate}>
          <Plus size={18} />
          新建课程
        </button>
      </div>
      {error && <ErrorBox message={error} retry={() => void refresh()} />}
      {sample && (
        <article className="feature">
          <div className="feature-copy">
            <span className="cover-label">
              <span /> 示例课程
            </span>
            <h2>{sample.title}</h2>
            <p>沿着知识点之间的联系探索课程，对照课件原文，查看常考内容。</p>
            <button className="cover-cta" onClick={() => open(sample.id)}>
              探索知识图 <ArrowUpRight size={17} />
            </button>
          </div>
          <Cover demo={demo} />
        </article>
      )}
      <div className="library-title">
        <h2>
          <FolderOpen size={21} /> 课程书架
        </h2>
        <span>{own.length} 门课程</span>
      </div>
      {!loaded ? (
        <div className="loading">
          <LoaderCircle className="spin" />
          加载课程中
        </div>
      ) : (
        <div className="course-grid">
          {own.map((c) => (
            <button
              className="course-card"
              key={c.id}
              onClick={() => open(c.id)}
            >
              <span className="tile-icon">
                <BookOpen size={25} />
              </span>
              <h3>{c.title}</h3>
              <div className="course-meta">
                <span>
                  <Layers3 size={14} />
                  {c.documentCount} 份资料
                </span>
                <span>
                  <Network size={14} />
                  {c.conceptCount} 个知识点
                </span>
              </div>
              <ArrowUpRight className="tile-arrow" size={18} />
            </button>
          ))}
          <button className="add-card" onClick={showCreate}>
            <span>
              <Plus size={22} />
            </span>
            <strong>创建课程</strong>
            <small>导入课件、笔记和试卷</small>
          </button>
        </div>
      )}
      {creating && (
        <Dialog title="新建课程" onClose={() => setCreating(false)}>
          <form onSubmit={create}>
            <label className="field">
              课程名称
              <input
                autoFocus
                required
                maxLength={100}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：操作系统"
              />
            </label>
            {formError && <ErrorBox message={formError} />}
            <div className="actions">
              <button type="button" onClick={() => setCreating(false)}>
                取消
              </button>
              <button className="primary" disabled={!title.trim() || busy}>
                {busy ? "创建中…" : "创建课程"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </main>
  );
}
