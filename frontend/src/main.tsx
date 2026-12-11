import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { LibraryBig, ChevronLeft } from "lucide-react";
import Home from "./Home";
import Workspace from "./Workspace";
import { Brand } from "./ui";
import type { Course } from "./types";
import { courseHref, parseCourseRoute } from "./courseRoute";
import "./style.css";

function App() {
  const [id, setId] = useState(() => parseCourseRoute(location.hash).id);
  const current = useRef(id);
  const preview = useRef<Course | undefined>(undefined);
  useEffect(() => {
    const go = () => {
      const { id: next } = parseCourseRoute(location.hash);
      if (current.current === next) return;
      current.current = next;
      if (preview.current?.id !== next) preview.current = undefined;
      setId(next);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);
  const home = () => {
    location.hash = "/";
  };
  return (
    <>
      <header className="topbar">
        <div className="shell topbar-inner">
          <button
            className="brand-btn"
            onClick={home}
            aria-label="StudyLoop 课程首页"
          >
            <Brand />
          </button>
          <div className="header-divider" />
          <span className="header-caption">课程知识图谱</span>
          <button className="nav-home" onClick={home}>
            {id ? <ChevronLeft size={16} /> : <LibraryBig size={16} />}我的课程
          </button>
        </div>
      </header>
      {id ? (
        <Workspace key={id} courseId={id} initialCourse={preview.current} />
      ) : (
        <Home
          open={(c, ready) => {
            preview.current = ready?.id === c ? ready : undefined;
            location.hash = courseHref(c);
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
