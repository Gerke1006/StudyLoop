import assert from "node:assert/strict";
import test from "node:test";
import { traceLink, type LinkBubble } from "../src/bubbleLinks.ts";

function bubble(id: string, x: number, y: number, radius: number): LinkBubble {
  return { id, x, y, radius };
}

function verifyArc(
  from: LinkBubble,
  to: LinkBubble,
  others: LinkBubble[] = [],
) {
  const bodies = [from, to, ...others];
  const link = traceLink(from, to, bodies);
  const [x0, y0, cx, cy, x1, y1] = link.path
    .split(/\s+/)
    .filter((v) => !/^[MQ]$/.test(v))
    .map(Number);
  const gap = (p: LinkBubble, x: number, y: number) =>
    Math.hypot(x - p.x, y - p.y) - p.radius;
  assert.ok(Math.abs(gap(from, x0, y0)) < 0.001);
  assert.ok(Math.abs(gap(to, x1, y1)) < 0.001);
  for (const p of bodies)
    assert.ok(gap(p, link.x, link.y) >= 16, "关系按钮被遮住");
  for (let i = 0; i <= 100; i++) {
    const t = i / 100,
      u = 1 - t;
    const x = u * u * x0 + 2 * t * u * cx + t * t * x1;
    const y = u * u * y0 + 2 * t * u * cy + t * t * y1;
    for (const p of bodies)
      assert.ok(gap(p, x, y) >= -0.001, "连线经过泡泡内部");
    if (i === 50) assert.ok(Math.hypot(x - link.x, y - link.y) < 0.001);
  }
  return link;
}

test("同一排的泡泡从相对的边缘连线，反向关系按钮不重叠", () => {
  const a = bubble("a", 0, 0, 75),
    b = bubble("b", 205, 0, 54);
  const forward = verifyArc(a, b),
    reverse = verifyArc(b, a);
  assert.ok(forward.y - reverse.y >= 32);
});

test("窄屏两个泡泡之间放不下按钮时，按钮沿弧线移到侧面", () => {
  verifyArc(bubble("a", 0, 0, 74), bubble("b", 25, 152, 72));
});

test("关系连线能绕开中间的泡泡和偏离中点的小泡泡", () => {
  const a = bubble("a", -220, 0, 68),
    b = bubble("b", 220, 0, 62);
  verifyArc(a, b, [bubble("c", 0, 0, 70)]);
  verifyArc(a, b, [bubble("c", -90, 24, 28)]);
});
