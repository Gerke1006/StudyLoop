import QuestionList from "./QuestionList";
import { useRef, useState } from "react";
import { UploadCloud, FileText, Trash2, RotateCw } from "lucide-react";
import type { Course, DocKind, Material, Mutate } from "./types";
import { Dialog, Empty, ErrorBox } from "./ui";

const statuses = {
  queued: "排队中",
  processing: "解析中",
  ready: "已整理",
  error: "处理失败",
};
export default function Materials({
  course,
  mutate,
}: {
  course: Course;
  mutate: Mutate;
}) {
  const input = useRef<HTMLInputElement>(null),
    [kind, setKind] = useState<DocKind>("material"),
    [uploading, setUploading] = useState(false),
    [drag, setDrag] = useState(false),
    [exam, setExam] = useState<Material | null>(null),
    [remove, setRemove] = useState<Material | null>(null),
    [issue, setIssue] = useState("");
  async function send(files: FileList | null) {
    if (!files || uploading) return;
    setUploading(true);
    setIssue("");
    for (const file of Array.from(files)) {
      if (!/\.(pdf|pptx|md|markdown|txt)$/i.test(file.name)) {
        setIssue("支持 PDF、PPTX、Markdown 和 TXT 文件。");
        continue;
      }
      const form = new FormData();
      form.set("file", file);
      form.set("kind", kind);
      await mutate("/documents", "POST", form);
    }
    if (input.current) input.current.value = "";
    setUploading(false);
  }
  return (
    <section className="surface pad">
      <div className="panel-heading">
        <h2>课程资料</h2>
        <label className="select-inline">
          上传为
          <select
            value={kind}
            onChange={(e) => setKind(e.target.value as DocKind)}
          >
            <option value="material">学习资料</option>
            <option value="exam">往年试卷</option>
          </select>
        </label>
      </div>
      <input
        ref={input}
        type="file"
        className="visually-hidden"
        multiple
        accept=".pdf,.pptx,.md,.markdown,.txt"
        aria-label="选择课程资料"
        onChange={(e) => void send(e.target.files)}
      />
      <button
        className={"dropzone " + (drag ? "drag" : "")}
        disabled={uploading}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void send(e.dataTransfer.files);
        }}
      >
        <UploadCloud size={28} />
        <strong>{uploading ? "正在上传…" : "选择文件或拖到这里"}</strong>
        <small>PDF · PPTX · Markdown · TXT</small>
      </button>
      <p className="upload-note">
        启用 AI 整理时，本次导入的资料片段会提交给配置的模型服务。
      </p>
      {issue && <ErrorBox message={issue} />}
      {course.documents.length === 0 ? (
        <Empty>课程里还没有资料。</Empty>
      ) : (
        <div className="docs">
          {course.documents.map((d) => (
            <article key={d.id} className="doc-item">
              <span className="file-icon">
                <FileText size={20} />
              </span>
              <div className="doc-main">
                <strong>{d.name}</strong>
                <small className={"status " + d.status}>
                  {statuses[d.status]}
                  {d.error ? " · " + d.error : ""}
                </small>
              </div>
              <select
                aria-label={d.name + "的类型"}
                value={d.kind}
                onChange={(e) =>
                  void mutate("/documents/" + d.id, "PATCH", {
                    kind: e.target.value,
                  })
                }
              >
                <option value="material">资料</option>
                <option value="exam">试卷</option>
              </select>
              {d.kind === "exam" && d.status === "ready" && (
                <button className="text-action" onClick={() => setExam(d)}>
                  原题
                </button>
              )}
              {d.status === "error" && (
                <button
                  className="icon"
                  aria-label={"重试 " + d.name}
                  onClick={() =>
                    void mutate("/documents/" + d.id + "/retry", "POST")
                  }
                >
                  <RotateCw size={16} />
                </button>
              )}
              <button
                className="icon"
                aria-label={"删除 " + d.name}
                onClick={() => setRemove(d)}
              >
                <Trash2 size={16} />
              </button>
            </article>
          ))}
        </div>
      )}
      {exam && (
        <Dialog title={exam.name} onClose={() => setExam(null)}>
          <QuestionList
            course={course}
            questions={course.questions.filter((q) => q.documentId === exam.id)}
            mutate={mutate}
          />
        </Dialog>
      )}
      {remove && (
        <Dialog title="移除资料" onClose={() => setRemove(null)}>
          <p>移除《{remove.name}》后，相关摘录和试卷统计将同步更新。</p>
          <div className="actions">
            <button onClick={() => setRemove(null)}>取消</button>
            <button
              className="danger"
              onClick={async () => {
                if (await mutate("/documents/" + remove.id, "DELETE"))
                  setRemove(null);
              }}
            >
              确认移除
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
