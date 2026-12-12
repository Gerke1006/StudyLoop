import assert from "node:assert/strict";
import test from "node:test";
import { bubbleCenters } from "../src/bubbleLayout.ts";

test("密集关联与跨行错位都不能遮挡相邻泡泡", () => {
  for (const compact of [true, false]) {
    for (const [inside, outside] of [
      [7, 0],
      [6, 7],
      [7, 2],
      [2, 1],
      [12, 16],
    ]) {
      const sizes = Array.from({ length: inside + outside }, (_, i) =>
        i < inside ? 174 : 148,
      );
      const points = bubbleCenters(sizes, inside, compact);
      for (const [i, a] of points.entries())
        for (const [j, b] of points.slice(0, i).entries()) {
          const gap =
            Math.hypot(a.x - b.x, a.y - b.y) - (sizes[i] + sizes[j]) / 2;
          assert.ok(gap >= 14, "泡泡间距不足，虚线环或名称会重叠");
        }
    }
  }
});
