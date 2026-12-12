export type LinkBubble = { id: string; x: number; y: number; radius: number };
type Point = Pick<LinkBubble, "x" | "y">;

const buttonRoom = 16 + 3; // Half the 32px button and a small gap.

function rim(body: LinkBubble, toward: Point): Point {
  const dx = toward.x - body.x,
    dy = toward.y - body.y;
  const k = body.radius / Math.hypot(dx, dy);
  return { x: body.x + dx * k, y: body.y + dy * k };
}

function gapToSegment(p: LinkBubble, a: Point, b: Point) {
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  const k = Math.max(0, Math.min(1, t));
  return Math.hypot(p.x - a.x - dx * k, p.y - a.y - dy * k) - p.radius;
}

export function traceLink(
  source: LinkBubble,
  target: LinkBubble,
  bodies: LinkBubble[],
) {
  const dx = target.x - source.x,
    dy = target.y - source.y;
  const length = Math.hypot(dx, dy);
  const ux = length ? dx / length : 1,
    uy = length ? dy / length : 0;
  const halfGap = (length - source.radius - target.radius) / 2;
  const along = Math.max(0, Math.min(length, source.radius + halfGap));
  const room = (r: number, d: number) =>
    Math.sqrt(Math.max(0, (r + buttonRoom) ** 2 - d ** 2));
  const lift = Math.max(
    buttonRoom,
    Math.min(30, length * 0.075),
    room(source.radius, along),
    room(target.radius, length - along),
  );
  const obstacles = bodies.filter(
    (b) => b.id !== source.id && b.id !== target.id,
  );

  function arc(bend: number) {
    const x = source.x + along * ux - bend * uy;
    const y = source.y + along * uy + bend * ux;
    const start = rim(source, { x, y }),
      end = rim(target, { x, y });
    // Solve B(0.5) = (x, y) so the button sits on the curve even for unequal radii.
    const cx = 2 * x - (start.x + end.x) / 2;
    const cy = 2 * y - (start.y + end.y) / 2;
    const path = `M ${start.x} ${start.y} Q ${cx} ${cy} ${end.x} ${end.y}`;
    function at(t: number) {
      const u = 1 - t;
      return {
        x: u * u * start.x + 2 * u * t * cx + t * t * end.x,
        y: u * u * start.y + 2 * u * t * cy + t * t * end.y,
      };
    }
    // When the route is crowded, the button can slide along its curve.
    let label = { x, y };
    let clearance = Infinity;
    if (obstacles.length) {
      clearance = -Infinity;
      for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8]) {
        const point = at(t);
        let space = Infinity;
        for (const b of bodies)
          space = Math.min(
            space,
            Math.hypot(b.x - point.x, b.y - point.y) - b.radius - buttonRoom,
          );
        if (space > clearance) {
          clearance = space;
          label = point;
        }
        if (space >= 0) break;
      }
      if (clearance < 0) clearance -= buttonRoom * 5;
      // Check short chords, not just their endpoints. A long link can skip over a small bubble.
      let last = start;
      for (let i = 1; i <= 12; i++) {
        const next = at(i / 12);
        for (const b of obstacles)
          clearance = Math.min(clearance, gapToSegment(b, last, next) - 6);
        last = next;
      }
    }
    return { link: { path, ...label }, clearance };
  }

  // Try the opposite side before increasing curvature. In a crowded cluster
  // keep the least obstructed route even if none is fully clear.
  let best = arc(lift);
  for (const step of [0, 28, 56, 84, 120, 168]) {
    if (best.clearance >= 0) break;
    for (const sign of step ? [1, -1] : [-1]) {
      const candidate = arc(sign * (lift + step));
      if (candidate.clearance >= 0) return candidate.link;
      if (candidate.clearance > best.clearance) best = candidate;
    }
  }
  return best.link;
}
