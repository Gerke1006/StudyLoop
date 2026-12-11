import { useEffect, useState } from "react";
import {
  Plus,
  ArrowUpRight,
  BookOpen,
  Layers3,
  Network,
  FolderOpen,
  ArrowRight,
  CircuitBoard,
  LoaderCircle,
} from "lucide-react";
import { request } from "./api";
import type { Course, CourseSummary } from "./types";
import { Dialog, ErrorBox } from "./ui";

// Exploded processor diagram for the operating-systems sample. All paths are original.
function Cover() {
  return (
    <svg className="cover-art" viewBox="0 0 520 300" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="cover-grid" width="30" height="18" patternUnits="userSpaceOnUse">
          <path d="m0 0 30 18m0-18L0 18" stroke="var(--art-grid)" strokeWidth=".6" />
        </pattern>
        <linearGradient id="plate" x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="var(--art-top)" /><stop offset="1" stopColor="var(--art-rim)" />
        </linearGradient>
        <linearGradient id="metal" x1="0" y1="0" x2="1" y2="1">
          <stop stopColor="var(--art-metal)" /><stop offset="1" stopColor="var(--art-light)" />
        </linearGradient>
        <g id="processor-layer">
          <path d="m170 142 102-58 102 58-102 58z" fill="url(#plate)" stroke="var(--art-line)" />
          <path d="m170 142 102 58v10l-102-59z" fill="var(--art-left)" stroke="var(--art-rim)" />
          <path d="m272 200 102-58v9l-102 59z" fill="var(--art-right)" stroke="var(--art-rim)" />
        </g>
      </defs>
      <rect width="520" height="300" fill="url(#cover-grid)" opacity=".52" />
      <g stroke="var(--art-trace)" strokeWidth="1.3" strokeLinejoin="round">
        <path d="m238 201-64 37-47-27-36 21H52m197-24-77 44-47-27-41 24H46m218-29-65 38v20m95-71 62 36 44-25 41 24h34m-177-43 58 34 44-25 42 24h53m-176-51 72-41 43 25 46-27h28m-256 35-73-42-44 25-39-23H29" />
        {[ [52,232], [46,249], [199,278], [474,242], [494,232], [508,157], [29,136] ].map(([cx,cy]) =>
          <circle key={cx} cx={cx} cy={cy} r="2.3" fill="var(--art-bright)" />)}
      </g>
      <use href="#processor-layer" y="38" />
      <use href="#processor-layer" y="18" />
      <g stroke="var(--art-line)" strokeWidth="1.3" opacity=".9">
        {Array.from({length: 11}, (_,i) => <g key={i}>
          <path d={`M${179+i*8} ${153+i*4.55}l-8 5v5M${286+i*8} ${197-i*4.55}l 8 5v5`} />
        </g>)}
      </g>
      <g className="chip-cap">
        <use href="#processor-layer" y="-5" />
        <path d="m197 137 75-43 75 43-75 43z" fill="url(#metal)" stroke="var(--art-bright)" strokeWidth="1.5" />
        <g transform="matrix(.95 .54 -.95 .54 273 119)" stroke="var(--art-etch)" strokeWidth="2.1">
          <rect x="-2" y="1" width="32" height="32" rx="3" />
          <rect x="5" y="8" width="18" height="18" rx="1" />
          {[4, 11, 18, 25].map(i => <path key={i} d={`M${i} 1v-5m0 37v5M-2 ${i+2}h-5m37 0h5`} />)}
        </g>
      </g>
      <g className="figure-callouts" fill="var(--art-note)">
        <path fill="none" d="M305 99l46-26h54M223 185l-39 23h-57" stroke="var(--art-line)" strokeDasharray="3 4" />
        <text x="358" y="66">01 / CORE</text><text x="124" y="222">02 / I/O</text>
      </g>
    </svg>
  );
}

export default function Home({ open }: { open: (id: string, preview?: Course) => void }) {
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
      setLoaded(true);
      const sample = list.find((x) => x.isDemo);
      if (sample) {
        // The full graph only warms navigation. Opening the course loads it
        // normally if this optional request fails.
        void request<Course>("/courses/" + encodeURIComponent(sample.id))
          .then(setDemo)
          .catch(() => {});
      }
    } catch (e) {
      setError((e as Error).message);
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
            <span className="eyeline-rule" aria-hidden="true" /> COURSE LIBRARY
          </div>
          <h1>我的课程</h1>
          <p className="home-intro">把课件、笔记和试卷整理成一张知识图。</p>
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
              <CircuitBoard size={14} /> 示例课程
            </span>
            <h2>{sample.title}</h2>
            <p>从锁到死锁，顺着知识图读懂并发控制。</p>
            <div className="cover-stats">
              <span><Network size={14} />{sample.conceptCount} 个知识点</span>
              <i aria-hidden="true" />
              <span><Layers3 size={14} />{sample.documentCount} 份资料</span>
            </div>
            <button className="cover-cta" onClick={() => open(sample.id, demo)}>
              探索知识图 <ArrowRight size={17} />
            </button>
          </div>
          <div className="cover-figure"><Cover /></div>
        </article>
      )}
      <div className="library-title">
        <h2>
          <FolderOpen size={21} /> 课程书架
        </h2>
        <span className="library-total">{own.length} 门课程</span>
      </div>
      {!loaded ? (
        <div className="loading">
          <LoaderCircle className="spin" />
          加载课程中
        </div>
      ) : (
        <div className="course-grid" data-empty={!own.length || undefined}>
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
            <small>{own.length ? "导入课件、笔记和试卷" : "建立你的第一门课，收好讲义和笔记"}</small>
            <ArrowRight className="add-arrow" size={18} />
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
