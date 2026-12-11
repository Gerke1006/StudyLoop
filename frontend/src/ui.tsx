import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";
import { X, Orbit, Inbox } from "lucide-react";
import "./workspace-motion.css";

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

// Keep the native modal (and its focus trap) alive until the exit finishes.
export function useModalMotion(onDismiss: () => void) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const latestDismiss = useRef(onDismiss);
  useLayoutEffect(() => {
    latestDismiss.current = onDismiss;
  }, [onDismiss]);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    const leaveView = () => latestDismiss.current();
    window.addEventListener("hashchange", leaveView);
    return () => {
      window.removeEventListener("hashchange", leaveView);
      el.close();
    };
  }, []);
  function dismiss(after = onDismiss) {
    const el = ref.current;
    if (!el || el.dataset.leaving) return;
    el.dataset.leaving = "true";
    const animations = el
      .getAnimations()
      .filter(
        (animation) =>
          animation.effect instanceof KeyframeEffect &&
          animation.effect.target === el,
      );
    if (!animations.length) {
      after();
      return;
    }
    void Promise.allSettled(
      animations.map((animation) => animation.finished),
    ).then(() => {
      if (el.isConnected) after();
    });
  }
  return {
    dismiss,
    modalProps: {
      ref,
      onCancel: (event: React.SyntheticEvent<HTMLDialogElement>) => {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      },
      onPointerDown: (event: React.PointerEvent<HTMLDialogElement>) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      },
      onClick: (event: React.MouseEvent<HTMLDialogElement>) => {
        if (pressedBackdrop.current && event.target === event.currentTarget)
          dismiss();
      },
    },
  };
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
  const { modalProps, dismiss } = useModalMotion(onClose);
  return (
    <dialog {...modalProps} className="dialog" aria-label={title}>
      <div className="dialog-inner">
        <div className="panel-heading">
          <h2>{title}</h2>
          <button
            className="icon"
            onClick={() => dismiss()}
            aria-label="关闭弹窗"
          >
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
