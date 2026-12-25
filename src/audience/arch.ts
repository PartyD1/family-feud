/** Path for a cusped Indian arch: straight jambs, then scalloped lobes rising to a point. */
export function archPath(cx: number, baseY: number, width: number, height: number, lobes = 4, close = false): string {
  const half = width / 2;
  const rise = Math.min(half * 1.15, height * 0.75);
  const spring = baseY - height + rise;
  const curve = (k: number): [number, number] => {
    // Quarter of a pointed arch, from the springing line (k=0) to the apex (k=1).
    const a = (k * Math.PI) / 2;
    return [half * Math.cos(a) ** 0.9, rise * Math.sin(a) ** 1.12];
  };
  const steps = Array.from({ length: lobes + 1 }, (_, i) => curve(i / lobes));
  const left = steps.map(([x, y]) => [cx - x, spring - y]);
  const right = steps.map(([x, y]) => [cx + x, spring - y]).reverse();
  const points = [...left, ...right.slice(1)];
  let d = `M${left[0][0]} ${baseY}L${left[0][0]} ${spring}`;
  for (let i = 1; i < points.length; i++) {
    const r = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) * 0.58;
    d += `A${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${points[i][0].toFixed(1)} ${points[i][1].toFixed(1)}`;
  }
  return `${d}L${right[right.length - 1][0]} ${baseY}${close ? 'Z' : ''}`;
}
