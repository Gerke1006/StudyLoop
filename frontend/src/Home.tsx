import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  LoaderCircle,
  Telescope,
} from "lucide-react";
import { request } from "./api";
import type { Course, CourseSummary } from "./types";
import { Dialog, ErrorBox } from "./ui";
import { courseHref } from "./courseRoute";
import Observatory from "./Observatory";
import BubbleButton from "./BubbleButton";
import { popBubble, type TopicEntry } from "./bubbleMotion";

export default function Home({
  open,
  creating,
  closeCreate,
}: {
  open: (id: string, preview?: Course, topic?: TopicEntry) => void;
  creating: boolean;
  closeCreate: () => void;
}) {
  const [courses, setCourses] = useState<CourseSummary[]>([]),
    [demo, setDemo] = useState<Course>(),
    [loaded, setLoaded] = useState(false);
  const [title, setTitle] = useState(""),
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

  const closeForm = () => {
    setFormError("");
    closeCreate();
  };
  const topics = demo?.concepts.filter((n) => !n.parentId) ?? [];
  return (
    <main className="home shell">
      <h1 className="visually-hidden">我的课程</h1>
      {error && <ErrorBox message={error} retry={() => void refresh()} />}
      {!loaded && (
        <div className="loading">
          <LoaderCircle className="spin" /> 加载课程中
        </div>
      )}
      {own.length > 0 && (
        <section className="library">
          <h2>我的课程</h2>
          <div className="course-grid">
            {own.map((c, index) => (
              <button
                key={c.id}
                className="course-card"
                onClick={() => open(c.id)}
              >
                <span
                  className="course-dot"
                  data-tone={index % 4}
                  aria-hidden="true"
                />
                <span className="tile-copy">
                  <strong>{c.title}</strong>
                  <small>
                    {c.documentCount} 份资料 · {c.conceptCount} 个知识点
                  </small>
                </span>
                <ArrowUpRight size={18} />
              </button>
            ))}
          </div>
        </section>
      )}
      {sample && (
        <section aria-label="示例课程" className="showcase">
          <article className="feature">
            <Observatory />
            <div className="feature-copy">
              <div className="cover-label">
                <Telescope size={18} strokeWidth={1.65} />
                示例课程
              </div>
              <h2>{sample.title}</h2>
              <div className="cover-stats">
                <span>{sample.conceptCount} 个知识点</span>
                <i aria-hidden="true" />
                <span>{sample.documentCount} 份资料</span>
              </div>
              <button
                className="cover-cta"
                onClick={() => open(sample.id, demo)}
              >
                探索知识图 <ArrowRight size={18} />
              </button>
            </div>
          </article>
          {topics.length > 0 && (
            <section className="topic-shelf">
              <div className="library-title">
                <h2>课程主题</h2>
                <div className="chapter-rule" aria-hidden="true" />
                <a
                  className="all-notes"
                  href={courseHref(sample.id, "concepts")}
                >
                  知识清单 <ArrowUpRight size={16} />
                </a>
              </div>
              <div className="chapter-grid">
                {topics.map((t, i) => (
                  <BubbleButton
                    key={t.id}
                    className="topic-jump"
                    title={t.name}
                    index={i}
                    onOpen={(button, keyboard) =>
                      open(sample.id, demo, {
                        id: t.id,
                        start: demo?.concepts.some((n) => n.parentId === t.id)
                          ? popBubble(button, keyboard)
                          : undefined,
                      })
                    }
                  >
                    <span className="bubble-name">{t.name}</span>
                  </BubbleButton>
                ))}
              </div>
            </section>
          )}
        </section>
      )}
      {creating && (
        <Dialog title="新建课程" onClose={closeForm}>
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
              <button type="button" onClick={closeForm}>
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
