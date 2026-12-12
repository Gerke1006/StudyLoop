import QuestionList from "./QuestionList";
import { useRef, useState } from "react";
import { UploadCloud, FileText, Trash2, RotateCw } from "lucide-react";
import type { Course, DocKind, Material, Mutate } from "./types";
import { Dialog, Empty, ErrorBox } from "./ui";
import { AgentButton, dataNotice, useAgent } from "./Agent";

const statuses = {
  queued: "排队中",
  processing: "整理中",
  ready: "已整理",
  error: "处理失败",
};
const stages = {
  read: "读取原文",
  select: "筛选候选知识点",
  extract: "提取知识点和关系",
  match: "匹配试题与知识点",
  lookup: "查找相关知识点",
  verify: "核对原文",
  repair: "修正结果",
  merge: "合并结果",
  done: "整理完成",
};
const modes = { local: "本地规则", model: "模型", curated: "外部导入" };

function DocumentStatus({ doc }: { doc: Material }) {
  const run = doc.agent;
  const stage = run && [
    stages[run.stage],
    run.batch > 0 && run.batches > 0 && `第 ${run.batch}/${run.batches} 批`,
  ].filter(Boolean).join(" · ");
  return (
    <>
      <small className={"status " + doc.status}>
        {statuses[doc.status]}
        {doc.status === "ready" && doc.mode && " · " + (run?.provider || modes[doc.mode])}
        {stage && doc.status !== "ready" && " · " + stage}
        {doc.error && " · " + doc.error}
      </small>
      {run && (
        <details className="agent-record">
          <summary>整理记录</summary>
          <div>{run.provider} · {run.model}</div>
          {doc.status === "ready" && <div>{stage}</div>}
          <div>
            模型调用 {run.calls} 次 · 查找 {run.lookups} 次 · 修正 {run.repairs} 次
            {run.tokens !== null && " · " + run.tokens.toLocaleString() + " tokens"}
          </div>
          {run.stage === "done" && (
            <div>
              {doc.kind === "exam"
                ? `${run.questions} 道题 · ${run.unmatched} 道未匹配`
                : `${run.concepts} 个知识点 · ${run.relations} 条关系`}
            </div>
          )}
        </details>
      )}
    </>
  );
}

export default function Materials({
  course,
  mutate,
}: {
  course: Course;
  mutate: Mutate;
}) {
  const { config, failed, refresh } = useAgent();
  const disabled = !config?.configured;
  const input = useRef<HTMLInputElement>(null),
    [kind, setKind] = useState<DocKind>("material"),
    [uploading, setUploading] = useState(false),
    [drag, setDrag] = useState(false),
    [exam, setExam] = useState<Material | null>(null),
    [reanalyze, setReanalyze] = useState<Material | null>(null),
    [submitting, setSubmitting] = useState(false),
    [remove, setRemove] = useState<Material | null>(null),
    [issue, setIssue] = useState("");
  async function send(files: FileList | null) {
    if (!files || uploading || disabled) return;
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
        disabled={disabled || uploading}
        className="visually-hidden"
        multiple
        accept=".pdf,.pptx,.md,.markdown,.txt"
        aria-label="选择课程资料"
        onChange={(e) => void send(e.target.files)}
      />
      <button
        className={"dropzone " + (drag ? "drag" : "")}
        disabled={disabled || uploading}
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
      <div className="upload-note">
        <span>
          {config
            ? (config.model && config.configured ? "上传、重试或更改文件类型时，" : "") + dataNotice(config)
            : failed ? "无法读取配置，请打开模型配置重试。" : "正在读取整理方式…"}
        </span>
        <AgentButton />
      </div>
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
                <DocumentStatus doc={d} />
              </div>
              <select
                aria-label={d.name + "的类型"}
                value={d.kind}
                disabled={disabled}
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
              {d.status === "ready" && (
                <button
                  className="text-action"
                  disabled={disabled || submitting}
                  onClick={() => {
                    refresh();
                    setReanalyze(d);
                  }}
                >
                  重新整理
                </button>
              )}
              {d.status === "error" && (
                <button
                  className="icon"
                  disabled={disabled}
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
      {reanalyze && (
        <Dialog title="重新整理" onClose={() => setReanalyze(null)}>
          <p className="agent-target">重新整理《{reanalyze.name}》？</p>
          {failed ? (
            <ErrorBox message="无法读取当前配置。" retry={refresh} />
          ) : config ? (
            <div className="agent-info">
              <strong>{config.provider}{config.model && " · " + config.model}</strong>
              <p>{dataNotice(config)}</p>
            </div>
          ) : (
            <p role="status">正在读取当前配置…</p>
          )}
          <p>成功后将替换这份文件的整理结果，同名知识点的评分会保留。</p>
          <div className="actions">
            <button disabled={submitting} onClick={() => setReanalyze(null)}>取消</button>
            <button
              className="primary"
              disabled={disabled || submitting}
              onClick={async () => {
                setSubmitting(true);
                const ok = await mutate("/documents/" + reanalyze.id + "/reanalyze", "POST");
                setSubmitting(false);
                if (ok) setReanalyze(null);
              }}
            >
              {submitting ? "正在提交…" : "确认重新整理"}
            </button>
          </div>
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
