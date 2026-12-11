import {
  createContext,
  useContext,
  useEffect,
  useRef,
  type ReactNode,
} from "react";
import { X, Orbit, Inbox } from "lucide-react";

export const MutationError = createContext("");
export function MutationFeedback() {
  const message = useContext(MutationError);
  return message ? <ErrorBox message={message} /> : null;
}

export function Brand() {
  return (
    <span className="brand">
      <span className="brand-icon">
        <Orbit size={23} />
      </span>
      StudyLoop
    </span>
  );
}

export function Dialog({
  title,
  children,
  onClose,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <div className="dialog-inner">
        <div className="panel-heading">
          <h2>{title}</h2>
          <button className="icon" onClick={onClose} aria-label="关闭弹窗">
            <X size={18} />
          </button>
        </div>
        {children}
        <MutationFeedback />
      </div>
    </dialog>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={24} strokeWidth={1.4} />
      <span>{children}</span>
    </div>
  );
}
export function ErrorBox({
  message,
  retry,
}: {
  message: string;
  retry?: () => void;
}) {
  return (
    <div role="alert" className="error">
      {message}
      {retry && <button onClick={retry}>重试</button>}
    </div>
  );
}
