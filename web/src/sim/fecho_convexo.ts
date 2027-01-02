/** O fecho convexo de `pts` (que ele ordena), no sentido anti-horário, sem pontos alinhados. */
export function fechoConvexo(pts: [number, number][]): [number, number][] {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lado = (r: [number, number][], volta: boolean): void => {
    const base = r.length;
    for (let k = 0; k < pts.length; k++) {
      const q = pts[volta ? pts.length - 1 - k : k];
      while (r.length - base >= 2) {
        const o = r[r.length - 2], a = r[r.length - 1];
        const lx = a[0] - o[0], ly = a[1] - o[1], qx = q[0] - o[0], qy = q[1] - o[1];
        if (lx * qy - ly * qx > 1e-6 * Math.hypot(qx, qy)) break;
        r.pop();
      }
      r.push(q);
    }
    r.pop();
  };
  const r: [number, number][] = [];
  lado(r, false);
  lado(r, true);
  return r;
}
