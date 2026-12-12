import type { XYPosition } from "@xyflow/react";

export const reducedMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export const motionMs = 440;
export type BubbleStart = { origin: XYPosition; keyboard: boolean };
export type TopicEntry = { id: string; start?: BubbleStart };

// A damped spring moves the face inside a stationary hit area. Only the
// hovered bubble needs frames, and the spring sleeps once it settles.
export function bindSpring(button: HTMLButtonElement) {
  const face = button.firstElementChild as HTMLElement;
  let x = 0,
    y = 0,
    vx = 0,
    vy = 0,
    tx = 0,
    ty = 0;
  let frame = 0,
    last = 0,
    inside = false;
  function tick(time: number) {
    const dt = Math.max(0.001, Math.min(0.024, (time - last) / 1000));
    last = time;
    if (reducedMotion()) {
      x = y = vx = vy = tx = ty = 0;
      inside = false;
    }
    vx += (350 * (tx - x) - 21 * vx) * dt;
    vy += (350 * (ty - y) - 21 * vy) * dt;
    x += vx * dt;
    y += vy * dt;
    // Stretch along the pull and compress the other axis. The velocity
    // term lets the surface wobble briefly when the cursor changes course.
    const stretch = (x * x - y * y) * 0.042 + (vx - vy) * 0.002;
    const shear = x * y * 0.075 + (vx + vy) * 0.002;
    const size = 1 + Math.min(1.2, Math.hypot(x, y)) * 0.048;
    face.style.transform =
      "translate(" +
      x * 7 +
      "%," +
      y * 7 +
      "%) matrix(" +
      [size + stretch, shear, shear, size - stretch, 0, 0].join(",") +
      ")";
    if (Math.hypot(tx - x, ty - y, vx / 18, vy / 18) < 0.003) {
      frame = 0;
      if (!inside) face.style.transform = "";
    } else frame = requestAnimationFrame(tick);
  }
  function wake() {
    if (!frame) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }
  function pull(e: PointerEvent) {
    if (e.pointerType === "touch" || reducedMotion()) return;
    const rect = button.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    tx = Math.max(
      -1,
      Math.min(1, ((e.clientX - rect.left) * 2) / rect.width - 1),
    );
    ty =
      Math.max(
        -1,
        Math.min(1, ((e.clientY - rect.top) * 2) / rect.height - 1),
      ) - 0.2;
    // A quick sweep can enter and leave between two frames.
    if (!inside) {
      vx += tx * 10;
      vy += ty * 10 - 3;
      inside = true;
    }
    wake();
  }
  function release() {
    if (!inside) return;
    inside = false;
    tx = ty = 0;
    wake();
  }
  button.addEventListener("pointerenter", pull);
  button.addEventListener("pointermove", pull);
  button.addEventListener("pointerleave", release);
  button.addEventListener("pointercancel", release);
  return () => {
    cancelAnimationFrame(frame);
    button.removeEventListener("pointerenter", pull);
    button.removeEventListener("pointermove", pull);
    button.removeEventListener("pointerleave", release);
    button.removeEventListener("pointercancel", release);
  };
}

// The old button unmounts immediately. Keep its skin at the visible center
// while the new branch is laid out, then let it break up into droplets.
export function popBubble(
  button: HTMLButtonElement,
  keyboard: boolean,
): BubbleStart {
  const face = button.firstElementChild as HTMLElement;
  const r = face.getBoundingClientRect();
  const origin = { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  const start = { origin, keyboard };
  if (reducedMotion() || !r.width) return start;
  const canvas = button.closest(".canvas");
  const bounds = canvas?.getBoundingClientRect();
  const burst = document.createElement("div");
  burst.className = "bubble-pop";
  burst.setAttribute("aria-hidden", "true");
  Object.assign(burst.style, {
    position: canvas ? "absolute" : "fixed",
    left: origin.x - (bounds?.left ?? 0) + "px",
    top: origin.y - (bounds?.top ?? 0) + "px",
    color: getComputedStyle(face).backgroundColor,
    fontSize: r.width + "px",
  });
  (canvas ?? document.body).appendChild(burst);
  const pieces = 10;
  for (let i = 0; i < pieces; i++) {
    const bead = document.createElement("i");
    const angle = ((i + 0.15 * Math.sin(i * 4)) * 2 * Math.PI) / pieces;
    const reach = 0.63 + (0.37 * ((i * 7) % pieces)) / pieces;
    const size = 0.048 + (i % 3) * 0.032;
    Object.assign(bead.style, { width: size + "em", height: size + "em" });
    burst.appendChild(bead);
    const drift = (dist: number, scale: number) =>
      "translate(" +
      Math.cos(angle) * dist +
      "em," +
      Math.sin(angle) * dist +
      "em) scale(" +
      scale +
      ")";
    bead.animate(
      [
        { transform: drift(0.31, 0.2), opacity: 0 },
        { transform: drift(0.53, 1), opacity: 1, offset: 0.28 },
        { transform: drift(reach, 0.05), opacity: 0 },
      ],
      {
        duration: 300 + (i % 3) * 37,
        delay: 55 + (i % 4) * 5,
        fill: "both",
        easing: "cubic-bezier(.19,.69,.39,1)",
      },
    );
  }
  const fade = burst.animate([{ opacity: 1, offset: 0.8 }, { opacity: 0 }], {
    duration: motionMs,
  });
  fade.onfinish = fade.oncancel = () => burst.remove();
  return start;
}

export function springIntoPlace(
  el: HTMLButtonElement,
  delta: XYPosition | undefined,
  index: number,
  returning: boolean,
) {
  const { x, y } = delta ?? { x: 0, y: 0 };
  const bend = Math.min(40, Math.hypot(x, y) * 0.16) * (index % 2 ? 1 : -1);
  const move = (tx: number, ty: number, sx: number, sy: number) =>
    "translate(" + tx + "px," + ty + "px) scale(" + sx + "," + sy + ")";
  const delay = delta ? 68 + (index % 5) * 13 : 0;
  return el.animate(
    [
      {
        transform: move(x, y, delta ? 0.09 : 0.68, delta ? 0.09 : 0.68),
        opacity: 0,
        color: "transparent",
        pointerEvents: "none",
        easing: "ease-out",
      },
      {
        transform: move(x * 0.86 + bend * 0.38, y * 0.86, 0.28, 0.25),
        opacity: 1,
        color: "transparent",
        pointerEvents: "none",
        offset: 0.14,
        easing: "cubic-bezier(.28,.64,.35,1)",
      },
      {
        transform: move(-x * 0.035 + bend * 0.18, -y * 0.035, 1.08, 0.96),
        opacity: 1,
        color: "var(--bubble-ink)",
        pointerEvents: "auto",
        offset: 0.63,
        easing: "ease-in-out",
      },
      {
        transform: move(x * 0.008, y * 0.008, 0.985, 1.026),
        opacity: 1,
        offset: 0.82,
        easing: "ease-out",
      },
      { transform: move(0, 0, 1, 1), opacity: 1 },
    ],
    { duration: returning ? 290 : motionMs, delay, fill: "backwards" },
  );
}
