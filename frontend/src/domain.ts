import type { Concept, Course } from "./types.ts";

export function lineage(
  nodes: Concept[],
  id: string,
  byId: ReadonlyMap<string, Concept> = new Map(nodes.map((n) => [n.id, n])),
) {
  const path: Concept[] = [];
  const seen = new Set<string>();
  let node = byId.get(id);
  while (node && !seen.has(node.id)) {
    seen.add(node.id);
    path.unshift(node);
    node = node.parentId ? byId.get(node.parentId) : undefined;
  }
  return path;
}

export function questionsForConcept(course: Course, id: string) {
  const byId = new Map(course.concepts.map((n) => [n.id, n]));
  const descendants = new Set(
    course.concepts
      .filter((n) =>
        lineage(course.concepts, n.id, byId).some((c) => c.id === id),
      )
      .map((c) => c.id),
  );
  return course.questions.filter((q) =>
    q.conceptIds.some((cid) => descendants.has(cid)),
  );
}
export function scopeOf(course: Course, focus: string | null) {
  const local = course.concepts.filter((n) => n.parentId === focus);
  const visible = new Set(local.map((n) => n.id));
  const others = new Set<string>();
  if (focus)
    for (const edge of course.relations) {
      if (
        visible.has(edge.source) &&
        !visible.has(edge.target) &&
        edge.target !== focus
      )
        others.add(edge.target);
      if (
        visible.has(edge.target) &&
        !visible.has(edge.source) &&
        edge.source !== focus
      )
        others.add(edge.source);
    }
  return { local, related: course.concepts.filter((n) => others.has(n.id)) };
}
