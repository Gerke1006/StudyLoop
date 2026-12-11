import { useState } from "react";
import { FileText, Pencil } from "lucide-react";
import { Dialog, Empty } from "./ui";
import type { Course, Question, Mutate } from "./types";

export default function QuestionList({
  course,
  questions,
  mutate,
}: {
  course: Course;
  questions: Question[];
  mutate: Mutate;
}) {
  const [edit, setEdit] = useState<Question | null>(null),
    [selected, setSelected] = useState<string[]>([]);
  if (!questions.length) return <Empty>当前没有匹配的试题。</Empty>;
  return (
    <>
      {questions.map((q) => (
        <article key={q.id} className="quote">
          <h4>
            <FileText size={15} />
            {course.documents.find((d) => d.id === q.documentId)?.name}
          </h4>
          <p>{q.text}</p>
          <small>
            {q.conceptIds
              .map((id) => course.concepts.find((n) => n.id === id)?.name)
              .filter(Boolean)
              .join(" · ") || "待匹配考点"}
          </small>
          <div>
            <button
              className="text-action"
              onClick={() => {
                setEdit(q);
                setSelected(q.conceptIds);
              }}
            >
              <Pencil size={13} />
              修正考点
            </button>
          </div>
        </article>
      ))}
      {edit && (
        <Dialog title="修正试题考点" onClose={() => setEdit(null)}>
          <p>{edit.text}</p>
          <div className="checklist">
            {course.concepts.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  checked={selected.includes(c.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, c.id]
                        : selected.filter((id) => id !== c.id),
                    )
                  }
                />
                {c.name}
              </label>
            ))}
          </div>
          <div className="actions">
            <button
              className="primary"
              onClick={async () => {
                if (
                  await mutate("/questions/" + edit.id, "PATCH", {
                    conceptIds: selected,
                  })
                )
                  setEdit(null);
              }}
            >
              保存考点
            </button>
          </div>
        </Dialog>
      )}
    </>
  );
}
