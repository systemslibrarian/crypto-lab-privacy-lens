/**
 * Location → grid cells: three mutually offset hexagonal grids (Narayanan,
 * Thiagarajan, Lakhani, Hamburg and Boneh, "Location Privacy via Private
 * Proximity Testing", NDSS 2011, §3, Figures 1–3).
 *
 * Units: every length is in units of the hexagon SIDE s = 1. Hexagons are
 * "pointy-top": grid k's cell centres are the lattice
 *     Λ_k = { (√3·(q + r/2), 1.5·r) + o_k : q, r integers },
 * with offsets o_1 = (0, 0), o_2 = (0, 1), o_3 = (0, −1). Each offset is a
 * vertex of the other grids' hexagons, so together the three sets of centres
 * form the triangular lattice of spacing s, and the grids' edges together form
 * the three families of parallel lines of the paper's Figure 2, a distance
 * δ = (√3/2)·s apart. (The offsets are transcribed from the paper's text —
 * Figure 2's argument — because the figure itself was not available as an
 * image; the unit tests check the two guarantees they must give.)
 *
 * The paper's guarantees, with δ half the height of a cell and γδ its
 * diagonal (δ = √3/2 ≈ 0.866, γ = 4/√3, γδ = 2):
 *   - two points closer than δ share a cell in at least one grid;
 *   - two points farther apart than γδ share a cell in no grid.
 * The paper states them as ≤ δ and ≥ γδ. Exactly AT those distances the
 * outcome depends on which cell owns a boundary point; this page's rule
 * (cube rounding, below) makes some pairs at exactly δ undetected and some at
 * exactly 2 detected (docs/accuracy-findings.md, unit tests pin both).
 *
 * A point belongs to the cell whose centre is nearest, found by "cube
 * rounding" the fractional axial coordinates (ties broken by that rounding).
 */

export const SQRT3 = Math.sqrt(3);
/** Half the height of a cell: (√3/2)·s. */
export const DELTA = SQRT3 / 2;
/** γ = 4/√3 (dimensionless). */
export const GAMMA = 4 / SQRT3;
/** γδ = 2·s, the diagonal of a hexagon. */
export const GAMMA_DELTA = GAMMA * DELTA;

export type GridIndex = 0 | 1 | 2;
export const GRIDS: readonly GridIndex[] = [0, 1, 2];
export const OFFSETS: readonly (readonly [number, number])[] = [[0, 0], [0, 1], [0, -1]];
export const GRID_NAMES = ['Grid 1', 'Grid 2', 'Grid 3'] as const;

export interface Pt { readonly x: number; readonly y: number }
export interface Cell { readonly q: number; readonly r: number }

/** The map every exhibit uses, in units of s. Positions outside it are refused. */
export const MAP = { x0: -2.5, x1: 10.5, y0: -2.5, y1: 8.5 } as const;
export const POSITION_REFUSED = `REFUSED — positions must lie on the map: x from ${MAP.x0} to ${MAP.x1}, y from ${MAP.y0} to ${MAP.y1} (units of the hexagon side).`;

export const inMap = (p: Pt): boolean =>
  Number.isFinite(p.x) && Number.isFinite(p.y) && p.x >= MAP.x0 && p.x <= MAP.x1 && p.y >= MAP.y0 && p.y <= MAP.y1;
export function assertInMap(p: Pt): void {
  if (!inMap(p)) throw new RangeError(POSITION_REFUSED);
}

/** Nearest lattice centre of a pointy-top hex grid with centre (0, 0), by cube rounding. */
export function axialOf(x: number, y: number): Cell {
  const fq = (SQRT3 / 3) * x - y / 3;
  const fr = (2 / 3) * y;
  const fs = -fq - fr;
  let q = Math.round(fq);
  let r = Math.round(fr);
  let s = Math.round(fs);
  const dq = Math.abs(q - fq);
  const dr = Math.abs(r - fr);
  const ds = Math.abs(s - fs);
  if (dq > dr && dq > ds) q = -r - s;
  else if (dr > ds) r = -q - s;
  else s = -q - r;
  // normalise −0 to 0 so cells compare and print cleanly
  return { q: q + 0, r: r + 0 };
}

export const cellOf = (k: GridIndex, p: Pt): Cell => axialOf(p.x - OFFSETS[k][0], p.y - OFFSETS[k][1]);
export const centerOf = (k: GridIndex, c: Cell): Pt => ({ x: SQRT3 * (c.q + c.r / 2) + OFFSETS[k][0], y: 1.5 * c.r + OFFSETS[k][1] });
export const sameCell = (a: Cell, b: Cell): boolean => a.q === b.q && a.r === b.r;
/**
 * The six corners of a cell (pointy-top), clockwise from the top in screen terms
 * (angles −90°, −30°, 30°, 90°, 150°, 210°), from an exact table rather than
 * cos/sin so the Python kit reproduces them bit for bit.
 */
export const CORNER_OFFSETS: readonly (readonly [number, number])[] = [[0, -1], [DELTA, -0.5], [DELTA, 0.5], [0, 1], [-DELTA, 0.5], [-DELTA, -0.5]];
export const cornersOf = (k: GridIndex, c: Cell): Pt[] => {
  const o = centerOf(k, c);
  return CORNER_OFFSETS.map(([dx, dy]) => ({ x: o.x + dx, y: o.y + dy }));
};

export const dist = (a: Pt, b: Pt): number => Math.hypot(a.x - b.x, a.y - b.y);

/** Per grid: do a and b share a cell? (The PET computes exactly these bits; this is the geometry.) */
export const sharedGrids = (grids: readonly GridIndex[], a: Pt, b: Pt): boolean[] => grids.map((k) => sameCell(cellOf(k, a), cellOf(k, b)));

/**
 * Cell → PET exponent. Canonical, injective mixed-radix encoding (brief fact 2b):
 *   m = 16384·k + 128·(q + 64) + (r + 64),   q, r in [−64, 63], k in {0, 1, 2},
 * so m runs over 0 … 49151 and distinct (grid, cell) pairs give distinct m.
 * The grid index is part of the value: a cell of one grid never equals a cell of another.
 */
export const CELL_RANGE = 64;
export const CELL_REFUSED = `REFUSED — cell coordinates must be whole numbers from ${-CELL_RANGE} to ${CELL_RANGE - 1}.`;
export function encodeCell(k: GridIndex, c: Cell): bigint {
  for (const v of [c.q, c.r]) if (!Number.isInteger(v) || v < -CELL_RANGE || v >= CELL_RANGE) throw new RangeError(CELL_REFUSED);
  if (k !== 0 && k !== 1 && k !== 2) throw new RangeError('grid index must be 0, 1 or 2');
  return BigInt(16384 * k + 128 * (c.q + CELL_RANGE) + (c.r + CELL_RANGE));
}
export const ENCODING_SPAN = 3 * 16384;

/** A naive single SQUARE grid of side `side` (exhibit 04's comparison). */
export const squareCellOf = (p: Pt, side: number): Cell => ({ q: Math.floor(p.x / side), r: Math.floor(p.y / side) });

/**
 * The triangles of the triangular lattice that the three grids' edges cut the
 * plane into. Each triangle has one vertex from each grid's set of centres, so
 * it lies in exactly one cell of each grid: knowing the three cells a point is
 * in pins it to one triangle, and no set of answers can pin it further.
 * Basis of the lattice: u = (0, 1), v = (√3/2, 1/2).
 */
export interface Triangle { readonly id: number; readonly centroid: Pt; readonly vertices: readonly Pt[]; readonly cells: readonly Cell[] }
export function trianglesIn(box: { x0: number; x1: number; y0: number; y1: number }): Triangle[] {
  const out: Triangle[] = [];
  const P = (i: number, j: number): Pt => ({ x: j * DELTA, y: i + j / 2 });
  const jMin = Math.floor(box.x0 / DELTA) - 2;
  const jMax = Math.ceil(box.x1 / DELTA) + 2;
  for (let j = jMin; j <= jMax; j++) {
    const iMin = Math.floor(box.y0 - j / 2) - 2;
    const iMax = Math.ceil(box.y1 - j / 2) + 2;
    for (let i = iMin; i <= iMax; i++) {
      for (const tri of [[P(i, j), P(i + 1, j), P(i, j + 1)], [P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]]) {
        const centroid = { x: (tri[0].x + tri[1].x + tri[2].x) / 3, y: (tri[0].y + tri[1].y + tri[2].y) / 3 };
        if (centroid.x < box.x0 || centroid.x > box.x1 || centroid.y < box.y0 || centroid.y > box.y1) continue;
        out.push({ id: out.length, centroid, vertices: tri, cells: GRIDS.map((k) => cellOf(k, centroid)) });
      }
    }
  }
  return out;
}

/** The Challenge's 25-cell patch of Grid 1: five rows of five hexagons. Bob is always inside it. */
export const PATCH: readonly Cell[] = Array.from({ length: 25 }, (_, i) => {
  const row = Math.floor(i / 5);
  const col = i % 5;
  return { q: col - Math.floor(row / 2), r: row };
});
/** The middle cell of the patch (row 2, column 2): centre (2√3, 3). */
export const PATCH_MIDDLE: Pt = centerOf(0, PATCH[12]);
