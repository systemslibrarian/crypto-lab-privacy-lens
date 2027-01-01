/**
 * Independent geometry for the browser tests: a point's cell is the NEAREST
 * centre, found by brute force over a neighbourhood — not by the page's cube
 * rounding. Grid k's centres: (√3·(q + r/2), 1.5·r) + o_k, o = (0,0), (0,1), (0,−1).
 */
export type Pt = { x: number; y: number };
const OFF = [[0, 0], [0, 1], [0, -1]];
export const centre = (k: number, q: number, r: number): Pt => ({ x: Math.sqrt(3) * (q + r / 2) + OFF[k][0], y: 1.5 * r + OFF[k][1] });
export function nearestCell(k: number, p: Pt): { q: number; r: number } {
  const r0 = Math.round((p.y - OFF[k][1]) / 1.5);
  const q0 = Math.round((p.x - OFF[k][0]) / Math.sqrt(3) - r0 / 2);
  let best = { q: 0, r: 0, d: Infinity };
  for (let r = r0 - 2; r <= r0 + 2; r++) for (let q = q0 - 2; q <= q0 + 2; q++) {
    const c = centre(k, q, r);
    const d = Math.hypot(p.x - c.x, p.y - c.y);
    if (d < best.d) best = { q, r, d };
  }
  return { q: best.q, r: best.r };
}
/** The stated canonical encoding: m = 16384·k + 128·(q + 64) + (r + 64). */
export const encode = (k: number, c: { q: number; r: number }): bigint => BigInt(16384 * k + 128 * (c.q + 64) + (c.r + 64));
/** Is p inside the triangle abc (barycentric signs)? */
export function inTriangle(p: Pt, [a, b, c]: Pt[]): boolean {
  const s = (u: Pt, v: Pt, w: Pt): number => (u.x - w.x) * (v.y - w.y) - (v.x - w.x) * (u.y - w.y);
  const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
}
