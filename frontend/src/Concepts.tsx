import { useState } from "react";
import { Search, SlidersHorizontal, ArrowUpRight } from "lucide-react";
import type { Course } from "./types";
import { lineage } from "./domain";
import { Empty } from "./ui";

export default function Concepts({
  course,
  select,
  locate,
}: {
  course: Course;
  select: (id: string, exam?: boolean) => void;
  locate: (id: string) => void;
}) {
  const [search, setSearch] = useState(""),
    [filter, setFilter] = useState("all"),
    [sort, setSort] = useState("priority"),
    [group, setGroup] = useState(false);

  const ranked = course.concepts
    .filter(
      (n) =>
        n.name
          .toLocaleLowerCase()
          .includes(search.trim().toLocaleLowerCase()) &&
        (filter === "all" || String(n.rating ?? 0) === filter),
    )
    .sort((a, b) => {
      if (sort === "low" || sort === "high")
        return (
          ((a.rating ?? 0) - (b.rating ?? 0)) * (sort === "low" ? 1 : -1) ||
          a.name.localeCompare(b.name, "zh")
        );
      if (sort === "priority") {
        const delta =
          b.examCount - a.examCount || b.questionCount - a.questionCount;
        if (delta) return delta;
      }
      return lineage(course.concepts, a.id)
        .map((n) => n.name)
        .join("/")
        .localeCompare(
          lineage(course.concepts, b.id)
            .map((n) => n.name)
            .join("/"),
          "zh",
        );
    });
  const groups = group
    ? [0, 1, 2, 3, 4, 5]
        .map((n) => ({
          label: n ? n + " 分" : "未评分",
          items: ranked.filter((v) => (v.rating ?? 0) === n),
        }))
        .filter((g) => g.items.length)
    : [{ label: "", items: ranked }];
  return (
    <section className="surface pad">
      <div className="panel-heading">
        <h2>知识点清单</h2>
        <span className="muted">{ranked.length} 个知识点</span>
      </div>
      <div className="filters">
        <label className="search">
          <Search size={16} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="查找知识点"
            aria-label="查找知识点"
          />
        </label>
        <select
          value={filter}
          aria-label="筛选熟悉度"
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="all">全部熟悉度</option>
          <option value="0">未评分</option>
          {[1, 2, 3, 4, 5].map((v) => (
            <option key={v} value={v}>
              {v} 分
            </option>
          ))}
        </select>
        <select
          value={sort}
          aria-label="知识点排序"
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="priority">常考优先</option>
          <option value="hierarchy">按课程层级</option>
          <option value="low">熟悉度从低到高</option>
          <option value="high">熟悉度从高到低</option>
        </select>
        <button
          className={"group-toggle " + (group ? "active" : "")}
          aria-pressed={group}
          onClick={() => setGroup(!group)}
        >
          <SlidersHorizontal size={15} />
          按评分分组
        </button>
      </div>
      {groups.map((g) => (
        <div key={g.label}>
          {g.label && <h3 className="group-heading">{g.label}</h3>}
          {g.items.map((n) => (
            <div className="concept-row" key={n.id}>
              <button className="concept-title" onClick={() => select(n.id)}>
                <strong>{n.name}</strong>
                <small>
                  {lineage(course.concepts, n.id)
                    .slice(0, -1)
                    .map((v) => v.name)
                    .join(" › ") || "课程主题"}
                </small>
              </button>
              <button
                className="text-action"
                title="查看涉及的试卷和原题"
                onClick={() => select(n.id, true)}
              >
                {n.examCount} 份卷 · {n.questionCount} 题
              </button>
              <button className="rating-badge" onClick={() => select(n.id)}>
                {n.rating ? n.rating + " 分" : "未评分"}
              </button>
              <button
                className="icon"
                aria-label={"在图中定位 " + n.name}
                title="在图中定位"
                onClick={() => locate(n.id)}
              >
                <ArrowUpRight size={17} />
              </button>
            </div>
          ))}
        </div>
      ))}
      {!ranked.length && (
        <Empty>
          {course.concepts.length
            ? "没有符合条件的知识点。"
            : "资料整理完成后可在这里评分和排序。"}
        </Empty>
      )}
    </section>
  );
}
