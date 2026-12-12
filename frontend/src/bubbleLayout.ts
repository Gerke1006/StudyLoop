function innerPoint(count: number, index: number, compact: boolean) {
  if (count === 1) return { x: 0, y: 0 };
  if (!compact && count <= 4) {
    // Small sets of bubbles follow a loose wave rather than a grid.
    const offset =
      count === 4
        ? [46, -66, 55, -40]
        : count === 3
          ? [42, -52, 28]
          : [-18, 18];
    return {
      x: (index - (count - 1) / 2) * (count === 4 ? 211 : 245),
      y: offset[index],
    };
  }
  const columns = Math.max(
    2,
    Math.ceil(Math.sqrt(count * (compact ? 0.65 : 1.5))),
  );
  const rows = Math.ceil(count / columns);
  const row = Math.floor(index / columns),
    col = index % columns,
    width = Math.min(columns, count - row * columns);
  return {
    x: (col - (width - 1) / 2) * (compact ? 209 : 226),
    y: (row - (rows - 1) / 2) * 210 + (width > 1 && col % 2 ? 10 : -10),
  };
}

// The inner sizes come first, followed by cross-topic bubbles.
// Push every outer center past the last inner bubble in its direction.
export function bubbleCenters(
  sizes: number[],
  localCount: number,
  compact: boolean,
) {
  const inner = sizes
    .slice(0, localCount)
    .map((_, i) => innerPoint(localCount, i, compact));
  const outer = sizes.slice(localCount);
  if (!outer.length) return inner;
  const gap = 30;
  // Even the two nearest neighbors on the outer ring need space for their dashed outlines.
  const spacing =
    outer.length > 1
      ? (Math.max(...outer) + gap) / (2 * Math.sin(Math.PI / outer.length))
      : 0;
  const related = outer.map((size, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / outer.length;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    let distance = Math.max(205, spacing);
    for (const [index, { x, y }] of inner.entries()) {
      const radius = (size + sizes[index]) / 2 + gap;
      const perpendicular = x * dy - y * dx;
      if (Math.abs(perpendicular) >= radius) continue;
      const farEdge =
        x * dx +
        y * dy +
        Math.sqrt(radius * radius - perpendicular * perpendicular);
      distance = Math.max(distance, farEdge);
    }
    return { x: dx * distance, y: dy * distance };
  });
  return [...inner, ...related];
}
