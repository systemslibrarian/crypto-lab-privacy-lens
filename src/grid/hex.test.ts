import { describe, expect, it } from 'vitest';
import {
  assertInMap, cellOf, centerOf, CELL_RANGE, CELL_REFUSED, DELTA, dist, encodeCell, ENCODING_SPAN, GAMMA, GAMMA_DELTA, GRIDS, MAP, OFFSETS,
  PATCH, PATCH_MIDDLE, POSITION_REFUSED, sameCell, sharedGrids, SQRT3, squareCellOf, trianglesIn, type GridIndex, type Pt,
} from './hex';
import { seeded } from '../testing/seeded';

/**
 * An independent cell finder for the tests: brute-force nearest centre over a
 * neighbourhood, written from the definition (a point belongs to the cell whose
 * centre is nearest) rather than by cube rounding.
 */
function nearestCell(k: GridIndex, p: Pt): { q: number; r: number; d: number; second: number } {
  const r0 = Math.round((p.y - OFFSETS[k][1]) / 1.5);
  const q0 = Math.round((p.x - OFFSETS[k][0]) / SQRT3 - r0 / 2);
  const ds: { q: number; r: number; d: number }[] = [];
  for (let r = r0 - 2; r <= r0 + 2; r++) for (let q = q0 - 2; q <= q0 + 2; q++) ds.push({ q, r, d: dist(p, centerOf(k, { q, r })) });
  ds.sort((a, b) => a.d - b.d);
  return { ...ds[0], second: ds[1].d };
}
const detectedBy = (grids: readonly GridIndex[], a: Pt, b: Pt): boolean => sharedGrids(grids, a, b).some(Boolean);

describe('The paper’s constants (Narayanan et al., NDSS 2011, §3)', () => {
  it('δ = (√3/2)·s, γ = 4/√3, γδ = 2·s (the hexagon’s diagonal)', () => {
    expect(DELTA).toBeCloseTo(0.8660254037844386, 15);
    expect(GAMMA).toBeCloseTo(2.3094010767585034, 15);
    expect(GAMMA_DELTA).toBeCloseTo(2, 14);
    // each grid's offset is a vertex (distance s from the centre) of the first grid's hexagon at the origin
    for (const k of [1, 2] as const) expect(Math.hypot(OFFSETS[k][0], OFFSETS[k][1])).toBeCloseTo(1, 15);
  });

  it('cube rounding agrees with a brute-force nearest-centre search at 20,000 seeded points', () => {
    const r = seeded(101);
    for (let i = 0; i < 20000; i++) {
      const p = { x: MAP.x0 + r() * (MAP.x1 - MAP.x0), y: MAP.y0 + r() * (MAP.y1 - MAP.y0) };
      for (const k of GRIDS) {
        const n = nearestCell(k, p);
        if (n.second - n.d < 1e-9) continue; // on a boundary: either cell is right
        expect(cellOf(k, p)).toEqual({ q: n.q, r: n.r });
      }
    }
  });
});

describe('C0. Encoding cells as PET exponents', () => {
  it('distinct (grid, cell) pairs give distinct exponents across the whole stated range (all 49,152)', () => {
    const seen = new Set<bigint>();
    for (const k of GRIDS) for (let q = -CELL_RANGE; q < CELL_RANGE; q++) for (let r = -CELL_RANGE; r < CELL_RANGE; r++) {
      const m = encodeCell(k, { q, r });
      expect(m >= 0n && m < BigInt(ENCODING_SPAN)).toBe(true);
      seen.add(m);
    }
    expect(seen.size).toBe(3 * 128 * 128);
    expect(encodeCell(1, { q: 0, r: 0 })).toBe(BigInt(16384 + 64 * 128 + 64));
  });

  it('FAIL-CLOSED: cells outside the range, and positions outside the map, are refused', () => {
    for (const c of [{ q: 64, r: 0 }, { q: 0, r: -65 }, { q: 0.5, r: 0 }]) expect(() => encodeCell(0, c)).toThrow(CELL_REFUSED);
    for (const p of [{ x: MAP.x1 + 0.01, y: 0 }, { x: 0, y: MAP.y0 - 1 }, { x: Number.NaN, y: 0 }, { x: Infinity, y: 0 }]) expect(() => assertInMap(p)).toThrow(POSITION_REFUSED);
    expect(() => assertInMap({ x: MAP.x0, y: MAP.y1 })).not.toThrow();
    // every cell the map can produce is inside the encodable range
    for (const p of [{ x: MAP.x0, y: MAP.y0 }, { x: MAP.x1, y: MAP.y1 }, { x: MAP.x0, y: MAP.y1 }, { x: MAP.x1, y: MAP.y0 }])
      for (const k of GRIDS) expect(() => encodeCell(k, cellOf(k, p))).not.toThrow();
  });
});

describe('C. The three-grid guarantee', () => {
  it('100,000 seeded pairs: every pair closer than δ shares a cell in some grid; no pair farther than γδ shares any', () => {
    const r = seeded(7);
    let near = 0, far = 0;
    for (let i = 0; i < 100000; i++) {
      const a = { x: MAP.x0 + 2.5 + r() * 8, y: MAP.y0 + 2.5 + r() * 6 };
      const d = r() * 2.6;
      const t = r() * 2 * Math.PI;
      const b = { x: a.x + d * Math.cos(t), y: a.y + d * Math.sin(t) };
      if (d < DELTA) { near++; expect(detectedBy(GRIDS, a, b)).toBe(true); }
      if (d > GAMMA_DELTA) { far++; expect(detectedBy(GRIDS, a, b)).toBe(false); }
    }
    expect(near).toBeGreaterThan(30000);
    expect(far).toBeGreaterThan(8000);
  });

  it('curated boundary pairs: just inside δ across each family of lines is detected; just outside γδ at opposite corners is not', () => {
    const eps = 1e-6;
    for (const th of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
      const n = { x: Math.cos(th), y: Math.sin(th) };
      const t = { x: -Math.sin(th), y: Math.cos(th) };
      for (let j = 0; j < 40; j++) {
        const along = -3 + j * 0.15 + 0.01;
        const a = { x: 3 + n.x * (2 * DELTA) + t.x * along, y: 3 + n.y * (2 * DELTA) + t.y * along };
        const b = { x: a.x + n.x * (DELTA - eps), y: a.y + n.y * (DELTA - eps) };
        expect(detectedBy(GRIDS, a, b), `θ=${th} along=${along}`).toBe(true);
      }
    }
    for (const k of GRIDS) {
      const c = centerOf(k, { q: 1, r: 1 });
      for (let i = 0; i < 3; i++) {
        const ang = (Math.PI / 180) * (60 * i - 90);
        const u = { x: Math.cos(ang), y: Math.sin(ang) };
        expect(detectedBy(GRIDS, { x: c.x + u.x * (1 + eps), y: c.y + u.y * (1 + eps) }, { x: c.x - u.x * (1 + eps), y: c.y - u.y * (1 + eps) })).toBe(false);
      }
    }
  });

  it('exactly AT the boundaries the outcome depends on which cell owns a boundary point (the paper’s ≤ δ and ≥ γδ)', () => {
    // Two opposite corners of one hexagon, exactly 2 apart: this page's rounding gives both to that hexagon.
    expect(dist({ x: 0, y: 0 }, { x: 0, y: 2 })).toBe(2);
    expect(sharedGrids(GRIDS, { x: 0, y: 0 }, { x: 0, y: 2 })).toEqual([false, true, false]);
    // A pair exactly δ apart across a strip, both on its edges: not detected.
    let undetected = 0;
    for (let j = 0; j <= 400; j++) {
      const a = { x: -4 * DELTA, y: -6 + j * 0.03 };
      if (!detectedBy(GRIDS, a, { x: a.x + DELTA, y: a.y })) undetected++;
    }
    expect(undetected).toBeGreaterThan(0);
  });

  it('C2. two grids are not enough: a pair 2·10⁻⁶ apart across a point where Grids 1 and 2 meet shares no cell in either', () => {
    const meet = centerOf(2, { q: 1, r: 1 }); // a centre of Grid 3 is a corner of Grids 1 and 2
    const a = { x: meet.x + 1e-6, y: meet.y };
    const b = { x: meet.x - 1e-6, y: meet.y };
    expect(sharedGrids([0, 1], a, b)).toEqual([false, false]);
    expect(sharedGrids(GRIDS, a, b)).toEqual([false, false, true]);
  });

  it('one grid and the naive square grid miss near pairs across a cell edge', () => {
    const a = { x: DELTA - 1e-3, y: 0 };
    const b = { x: DELTA + 1e-3, y: 0 };
    expect(sharedGrids([0], a, b)).toEqual([false]);
    expect(sameCell(squareCellOf({ x: 1.999, y: 0.5 }, 2), squareCellOf({ x: 2.001, y: 0.5 }, 2))).toBe(false);
  });
});

describe('Triangles: the finest region any set of answers can reach', () => {
  const tris = trianglesIn(MAP);
  it('each triangle has side s, one vertex per grid’s set of centres, and lies in the three cells centred on them', () => {
    expect(tris.length).toBeGreaterThan(300);
    for (const t of tris) {
      const [p, q, r] = t.vertices;
      for (const d of [dist(p, q), dist(q, r), dist(r, p)]) expect(d).toBeCloseTo(1, 12);
      const centres = GRIDS.map((k) => centerOf(k, t.cells[k]));
      for (const c of centres) expect(t.vertices.some((v) => dist(v, c) < 1e-9)).toBe(true);
    }
    const triples = new Set(tris.map((t) => t.cells.map((c) => `${c.q},${c.r}`).join('|')));
    expect(triples.size).toBe(tris.length);
  });

  it('the 25-cell patch: five rows of five Grid 1 hexagons inside the map, middle centre (2√3, 3)', () => {
    expect(PATCH).toHaveLength(25);
    expect(PATCH_MIDDLE.x).toBeCloseTo(2 * SQRT3, 14);
    expect(PATCH_MIDDLE.y).toBe(3);
    for (const c of PATCH) {
      const o = centerOf(0, c);
      expect(o.x - 1 > MAP.x0 + 1 && o.x + 1 < MAP.x1 - 1 && o.y - 1 > MAP.y0 + 1 && o.y + 1 < MAP.y1 - 1).toBe(true);
    }
  });
});
