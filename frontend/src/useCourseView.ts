import { useEffect, useState } from "react";
import { courseHref, parseCourseRoute } from "./courseRoute";
import type { Tab } from "./types";

export function useCourseView(courseId: string) {
  const [tab, setTab] = useState(() => parseCourseRoute(location.hash).tab);
  useEffect(() => {
    const restore = () => {
      const next = parseCourseRoute(location.hash);
      if (next.id === courseId) setTab(next.tab);
    };
    window.addEventListener("hashchange", restore);
    return () => window.removeEventListener("hashchange", restore);
  }, [courseId]);
  function navigate(next: Tab) {
    if (next === tab) return;
    history.pushState(null, "", courseHref(courseId, next));
    setTab(next);
  }
  return [tab, navigate] as const;
}
