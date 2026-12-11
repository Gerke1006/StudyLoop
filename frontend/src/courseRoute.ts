import type { Tab } from "./types.ts";

const prefix = "/courses/";

export function courseHref(id: string, tab: Tab = "graph") {
  return "#" + prefix + encodeURIComponent(id) + (tab === "graph" ? "" : "?view=" + tab);
}

export function parseCourseRoute(hash: string): { id: string | null; tab: Tab } {
  const [path, query] = hash.slice(1).split("?", 2);
  const tab = new URLSearchParams(query).get("view");
  if (path.startsWith(prefix)) {
    try {
      const id = decodeURIComponent(path.slice(prefix.length));
      if (id) return { id, tab: tab === "materials" || tab === "concepts" ? tab : "graph" };
    } catch {
      // An incomplete pasted URL still opens the course library.
    }
  }
  return { id: null, tab: "graph" };
}
