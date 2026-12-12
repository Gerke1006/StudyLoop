// Stable coordinates keep the scenery fixed when course data refreshes.
export function noise(i: number) {
  const n = Math.sin(i * 819.717 + 19.37) * 23453.29;
  return n - Math.floor(n);
}
