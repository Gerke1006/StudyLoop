import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { request } from "./api";
import type { CourseSummary } from "./types";
import { Dialog, Empty, ErrorBox } from "./ui";
import BubbleButton from "./BubbleButton";
import { popBubble, type BubbleStart } from "./bubbleMotion";

export default function Home({
  open,
  creating,
  closeCreate,
}: {
  open: (id: string, start?: BubbleStart) => void;
  creating: boolean;
  closeCreate: () => void;
}) {
  const [courses, setCourses] = useState<CourseSummary[]>([]),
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
    } catch (e) {
      setError((e as Error).message);
      setLoaded(true);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);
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
  return (
    <main className="home shell">
      <h1>我的课程</h1>
      {error && <ErrorBox message={error} retry={() => void refresh()} />}
      {!loaded && (
        <div className="loading">
          <LoaderCircle className="spin" /> 加载课程中
        </div>
      )}
      {loaded && !error && courses.length === 0 && (
        <Empty>还没有课程。点击右上角「新建课程」，再导入你的学习资料。</Empty>
      )}
      {courses.length > 0 && (
        <div className="course-grid">
          {courses.map((course, index) => (
            <BubbleButton
              key={course.id}
              title={course.title}
              index={index}
              className="course-card"
              onOpen={(button, keyboard) =>
                open(
                  course.id,
                  course.conceptCount ? popBubble(button, keyboard) : undefined,
                )
              }
            >
              <span className="course-name">{course.title}</span>
              <span className="course-stats">
                {course.documentCount} 份资料 · {course.conceptCount} 个知识点
              </span>
            </BubbleButton>
          ))}
        </div>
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
                placeholder="例如：高等数学"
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
