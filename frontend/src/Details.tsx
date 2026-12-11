import QuestionList from "./QuestionList";
import { useMemo, useState } from "react";
import {
  X,
  FileText,
  Scissors,
  BookOpen,
  Sparkles,
  ArrowUpRight,
} from "lucide-react";
import type { Course, Concept, Mutate } from "./types";
import { lineage, questionsForConcept } from "./domain";
import { Dialog, Empty, MutationFeedback, useModalMotion } from "./ui";

export default function Details({
  course,
  node,
  exam,
  close,
  rate,
  saving,
  mutate,
  locate,
}: {
  course: Course;
  node: Concept;
  exam: boolean;
  close: () => void;
  rate: (value: number | null) => void;
  saving: boolean;
  mutate: Mutate;
  locate: () => void;
}) {
  const { modalProps, dismiss } = useModalMotion(close);
  const [tab, setTab] = useState(exam ? "exam" : "content"),
    [split, setSplit] = useState(false),
    [name, setName] = useState(""),
    [doc, setDoc] = useState("");
  const questions = useMemo(
    () => (tab === "exam" ? questionsForConcept(course, node.id) : []),
    [tab, course, node.id],
  );
  const groups = [...new Set(node.sources.map((s) => s.documentId))].map((id) =>
    node.sources.filter((s) => s.documentId === id),
  );
  return (
    <>
      <dialog
        {...modalProps}
        className="drawer"
        aria-label={node.name + " · 知识点详情"}
      >
        <div className="drawer-body">
          <div className="panel-heading">
            <div className="eyeline">
              <BookOpen size={14} />
              知识点详情
            </div>
            <button
              className="icon"
              onClick={() => dismiss()}
              aria-label="关闭详情"
            >
              <X size={19} />
            </button>
          </div>
          <div className="detail-path">
            {lineage(course.concepts, node.id)
              .map((n) => n.name)
              .join(" › ")}
          </div>
          <h2>{node.name}</h2>
          <MutationFeedback />
          <button
            className="text-action locate"
            onClick={() => dismiss(locate)}
          >
            在知识图中查看 <ArrowUpRight size={14} />
          </button>
          <div className="rating">
            <span className="rating-label">
              我的熟悉度
              <small role="status">
                {saving ? "保存中…" : node.rating ? "已保存" : "未评分"}
              </small>
            </span>
            <div>
              {[1, 2, 3, 4, 5].map((v) => (
                <button
                  key={v}
                  aria-label={"熟悉度 " + v + " 分"}
                  aria-pressed={node.rating === v}
                  className={v === node.rating ? "chosen" : ""}
                  onClick={() => {
                    if (v !== node.rating) rate(v);
                  }}
                >
                  {v}
                </button>
              ))}
              <button
                className="clear-rating"
                style={{ visibility: node.rating ? "visible" : "hidden" }}
                onClick={() => rate(null)}
              >
                清除
              </button>
            </div>
          </div>
          <div className="small-tabs">
            <button
              className={tab === "content" ? "active" : ""}
              aria-pressed={tab === "content"}
              onClick={() => setTab("content")}
            >
              概述与原文
            </button>
            <button
              className={tab === "exam" ? "active" : ""}
              aria-pressed={tab === "exam"}
              onClick={() => setTab("exam")}
            >
              相关试卷 · {node.examCount}
            </button>
          </div>
          {tab === "content" ? (
            <>
              <div className="summary">
                <h3>
                  <Sparkles size={16} />
                  知识概述
                </h3>
                <p>{node.summary || "当前知识点还没有概述。"}</p>
              </div>
              <h3 className="subheading">资料原文</h3>
              {groups.length ? (
                groups.map((list) => (
                  <section key={list[0].documentId} className="quote">
                    <h4>
                      <FileText size={15} />
                      {list[0].filename}
                    </h4>
                    {list.map((s, i) => (
                      <p key={i}>{s.text}</p>
                    ))}
                  </section>
                ))
              ) : (
                <Empty>暂时没有关联的原文。</Empty>
              )}
              {groups.length > 1 && (
                <button
                  className="text-action"
                  onClick={() => {
                    setDoc(groups[0][0].documentId);
                    setSplit(true);
                  }}
                >
                  <Scissors size={14} />
                  拆分误合并的知识点
                </button>
              )}
            </>
          ) : (
            <QuestionList
              course={course}
              questions={questions}
              mutate={mutate}
            />
          )}
        </div>
      </dialog>
      {split && (
        <Dialog title="拆分知识点" onClose={() => setSplit(false)}>
          <p>将选中文件的原文归入新的知识点。</p>
          <label className="field">
            原文来源
            <select value={doc} onChange={(e) => setDoc(e.target.value)}>
              {groups.map((g) => (
                <option key={g[0].documentId} value={g[0].documentId}>
                  {g[0].filename}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            新知识点名称
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <div className="actions">
            <button
              className="primary"
              disabled={!name.trim()}
              onClick={async () => {
                if (
                  await mutate("/concepts/" + node.id + "/split", "POST", {
                    name: name.trim(),
                    documentId: doc,
                  })
                )
                  setSplit(false);
              }}
            >
              保存拆分
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
