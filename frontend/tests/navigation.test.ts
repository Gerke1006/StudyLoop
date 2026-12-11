import assert from "node:assert/strict";
import test from "node:test";
import { lineage, scopeOf } from "../src/domain.ts";
import type { Course } from "../src/types.ts";

test("钻入后父节点从画布消失，重复关联仅产生一个外围节点", () => {
  const concepts = [
    ["locks", null],
    ["dead", "locks"],
    ["a", "dead"],
    ["b", "dead"],
    ["other", null],
  ].map(([id, parentId]) => ({
    id: id!,
    name: id!,
    summary: "",
    rating: null,
    sources: [],
    examCount: 0,
    questionCount: 0,
    parentId,
  }));
  const course: Course = {
    id: "x",
    title: "x",
    isDemo: false,
    concepts,
    relations: [
      ["a", "other"],
      ["other", "b"],
      ["dead", "a"],
    ].map(([source, target], i) => ({
      id: String(i),
      source,
      target,
      explanation: "relation",
    })),
    questions: [],
    documents: [],
  };
  const scope = scopeOf(course, "dead");
  assert.deepEqual(
    scope.local.map((n) => n.id),
    ["a", "b"],
  );
  assert.deepEqual(
    scope.related.map((n) => n.id),
    ["other"],
  );
  assert.deepEqual(
    lineage(concepts, "a").map((n) => n.id),
    ["locks", "dead", "a"],
  );
});
