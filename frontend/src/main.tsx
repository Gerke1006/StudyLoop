import { createRoot } from "react-dom/client";
import { useEffect, useState } from "react";
import { LibraryBig, ChevronLeft } from "lucide-react";
import Home from "./Home";
import Workspace from "./Workspace";
import { Brand } from "./ui";
import "./style.css";

function route() {
  const p = location.hash.slice(1);
  try {
    return p.startsWith("/courses/") ? decodeURIComponent(p.slice(9)) : null;
  } catch {
    return null;
  }
}
function App() {
  const [id, setId] = useState(route);
  useEffect(() => {
    const go = () => {
      setId(route());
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
        <Workspace key={id} courseId={id} />
      ) : (
        <Home
          open={(c) => {
            location.hash = "/courses/" + encodeURIComponent(c);
          }}
        />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
