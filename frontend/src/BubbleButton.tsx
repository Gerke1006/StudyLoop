import { useLayoutEffect, useRef, type ReactNode } from "react";
import {
  bindSpring,
  reducedMotion,
  springIntoPlace,
  type BubbleStart,
} from "./bubbleMotion";

export type Transition = {
  trail: string[];
  origin?: BubbleStart["origin"];
  returning: boolean;
  focusId?: string;
  focusFirst?: boolean;
};

export default function BubbleButton({
  title,
  index,
  className,
  size,
  children,
  transition,
  keyboardTarget,
  onOpen,
}: {
  title: string;
  index: number;
  className: string;
  size?: number;
  children: ReactNode;
  transition?: Transition;
  keyboardTarget?: boolean;
  onOpen: (button: HTMLButtonElement, keyboard: boolean) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const entrance = useRef<Animation | null>(null);
  useLayoutEffect(() => bindSpring(button.current!), []);
  useLayoutEffect(() => {
    const el = button.current;
    if (!el || !transition) return;
    if (keyboardTarget) el.focus({ preventScroll: true });
    if (reducedMotion()) return;
    // React Flow mounts after its camera updates. Project the visible
    // source point back through the actual destination zoom.
    el.style.opacity = "0";
    el.style.pointerEvents = "none";
    const frame = requestAnimationFrame(() => {
      el.style.opacity = "";
      el.style.pointerEvents = "";
      const rect = el.getBoundingClientRect();
      if (!rect.width) return;
      const zoom = rect.width / el.offsetWidth;
      const delta = transition.origin && {
        x: (transition.origin.x - rect.left - rect.width / 2) / zoom,
        y: (transition.origin.y - rect.top - rect.height / 2) / zoom,
      };
      entrance.current = springIntoPlace(
        el,
        delta,
        index,
        transition.returning,
      );
    });
    return () => {
      cancelAnimationFrame(frame);
      el.style.opacity = "";
      el.style.pointerEvents = "";
      entrance.current?.cancel();
      entrance.current = null;
    };
  }, [transition, keyboardTarget, index]);
  return (
    <button
      ref={button}
      title={title}
      className={"bubble " + className}
      data-tone={index % 4}
      style={size ? { width: size, height: size } : undefined}
      onClick={(event) => onOpen(event.currentTarget, event.detail === 0)}
    >
      <span className="bubble-face">{children}</span>
    </button>
  );
}
