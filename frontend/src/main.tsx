import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Plus } from "lucide-react";
import Home from "./Home";
import type { BubbleStart } from "./bubbleMotion";
import Workspace from "./Workspace";
import { Brand } from "./ui";
import { AgentProvider, AgentButton } from "./Agent";
import { courseHref, parseCourseRoute } from "./courseRoute";
import "./style.css";

function App() {
  const [id, setId] = useState(() => parseCourseRoute(location.hash).id);
  const [creating, setCreating] = useState(false);
  const current = useRef(id);
  const entry = useRef<{ id: string; start?: BubbleStart } | null>(null);
  useEffect(() => {
    const go = () => {
      const { id: next } = parseCourseRoute(location.hash);
      if (current.current === next) return;
      current.current = next;
      if (entry.current?.id !== next) entry.current = null;
      setCreating(false);
      setId(next);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  const home = () => {
    if (id) location.hash = "/";
    else window.scrollTo(0, 0);
  };
  return (
    <>
      <header className="shell topbar">
        <button
          className="brand-btn"
          onClick={home}
          aria-label="StudyLoop 课程首页"
        >
          <Brand />
        </button>
        <div className="nav-actions">
          <AgentButton />
          {id ? (
            <button className="nav-home" onClick={home}>
              <ChevronLeft size={16} />
              我的课程
            </button>
          ) : (
            <button className="nav-home" onClick={() => setCreating(true)}>
              <Plus size={16} />
              新建课程
            </button>
          )}
        </div>
      </header>
      {id ? (
        <Workspace key={id} courseId={id} start={entry.current?.start} />
      ) : (
        <Home
          creating={creating}
          closeCreate={() => setCreating(false)}
          open={(courseId, start) => {
            entry.current = { id: courseId, start };
            location.hash = courseHref(courseId);
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  <AgentProvider>
    <App />
  </AgentProvider>,
);
