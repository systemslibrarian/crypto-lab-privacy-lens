/**
 * The map: an SVG drawn from the lab's own geometry (no tiles, no network).
 * Grids are told apart by line pattern AND named in a text legend, never by
 * colour alone: Grid 1 solid, Grid 2 dashed, Grid 3 dotted.
 */
import { cellOf, cornersOf, DELTA, GAMMA_DELTA, MAP, type Cell, type GridIndex, type Pt, type Triangle } from '../grid/hex';

const SCALE = 40;
const W = (MAP.x1 - MAP.x0) * SCALE;
const H = (MAP.y1 - MAP.y0) * SCALE;
const sx = (x: number): number => (x - MAP.x0) * SCALE;
const sy = (y: number): number => (y - MAP.y0) * SCALE;
const NS = 'http://www.w3.org/2000/svg';

function el(tag: string, attrs: Record<string, string | number>, ...children: (Node | string)[]): SVGElement {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
  for (const c of children) n.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return n;
}

const poly = (pts: readonly Pt[]): string => pts.map((p) => `${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');

/** Every cell of grid k that can touch the map. */
function cellsOnMap(k: GridIndex): Cell[] {
  const seen = new Map<string, Cell>();
  for (let x = MAP.x0 - 1; x <= MAP.x1 + 1; x += 0.5) for (let y = MAP.y0 - 1; y <= MAP.y1 + 1; y += 0.5) {
    const c = cellOf(k, { x, y });
    seen.set(`${c.q},${c.r}`, c);
  }
  return [...seen.values()];
}
const CELLS: Record<GridIndex, Cell[]> = { 0: cellsOnMap(0), 1: cellsOnMap(1), 2: cellsOnMap(2) };

export interface MapMark { readonly at: Pt; readonly label: string; readonly kind: 'alice' | 'bob' | 'near' | 'far' | 'estimate' }
export interface MapSpec {
  readonly id: string;
  readonly title: string;
  /** A sentence describing what is drawn, for screen readers. */
  readonly description: string;
  readonly grids?: readonly GridIndex[];
  /** Cells to shade, per grid. */
  readonly cells?: readonly { readonly grid: GridIndex; readonly cell: Cell }[];
  readonly triangles?: readonly Triangle[];
  readonly marks?: readonly MapMark[];
  /** Draw the δ and γδ circles around this point. */
  readonly rings?: Pt;
  /** A naive square grid of this side instead of (or with) the hexagons. */
  readonly square?: number;
}

export function drawMap(spec: MapSpec): HTMLElement {
  const titleId = `${spec.id}-title`;
  const descId = `${spec.id}-desc`;
  const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'map', role: 'img', 'aria-labelledby': `${titleId} ${descId}`, id: spec.id },
    el('title', { id: titleId }, spec.title),
    el('desc', { id: descId }, spec.description),
    el('rect', { x: 0, y: 0, width: W, height: H, class: 'map-bg' }),
  );
  for (const t of spec.triangles ?? []) svg.append(el('polygon', { points: poly(t.vertices), class: 'map-candidate' }));
  for (const c of spec.cells ?? []) svg.append(el('polygon', { points: poly(cornersOf(c.grid, c.cell)), class: `map-cell map-cell-${c.grid}` }));
  if (spec.square) {
    for (let x = Math.ceil(MAP.x0 / spec.square) * spec.square; x <= MAP.x1; x += spec.square) svg.append(el('line', { x1: sx(x), y1: 0, x2: sx(x), y2: H, class: 'map-grid map-square' }));
    for (let y = Math.ceil(MAP.y0 / spec.square) * spec.square; y <= MAP.y1; y += spec.square) svg.append(el('line', { x1: 0, y1: sy(y), x2: W, y2: sy(y), class: 'map-grid map-square' }));
  }
  for (const k of spec.grids ?? []) {
    const g = el('g', { class: `map-grid map-grid-${k}` });
    for (const c of CELLS[k]) g.append(el('polygon', { points: poly(cornersOf(k, c)) }));
    svg.append(g);
  }
  if (spec.rings) {
    svg.append(el('circle', { cx: sx(spec.rings.x), cy: sy(spec.rings.y), r: DELTA * SCALE, class: 'map-ring map-ring-delta' }));
    svg.append(el('circle', { cx: sx(spec.rings.x), cy: sy(spec.rings.y), r: GAMMA_DELTA * SCALE, class: 'map-ring map-ring-gamma' }));
  }
  for (const m of spec.marks ?? []) {
    const x = sx(m.at.x);
    const y = sy(m.at.y);
    if (m.kind === 'near' || m.kind === 'far') {
      svg.append(el('circle', { cx: x, cy: y, r: 5, class: `map-q map-q-${m.kind}` }));
      if (m.label) svg.append(el('text', { x: x + 7, y: y - 5, class: 'map-qlabel' }, m.label));
    } else {
      svg.append(el('circle', { cx: x, cy: y, r: 9, class: `map-pin map-pin-${m.kind}` }));
      svg.append(el('text', { x, y: y + 4, class: 'map-pin-label', 'text-anchor': 'middle' }, m.label));
    }
  }
  const wrap = document.createElement('figure');
  wrap.className = 'map-figure';
  wrap.append(svg);
  return wrap;
}

/** The legend, as text: what each line pattern and mark means. */
export function mapLegend(items: readonly ('grids' | 'rings' | 'queries' | 'candidates' | 'square' | 'pins')[]): HTMLElement {
  const ul = document.createElement('ul');
  ul.className = 'map-legend';
  ul.setAttribute('role', 'list');
  const add = (swatch: string, text: string): void => {
    const li = document.createElement('li');
    const s = document.createElement('span');
    s.className = `legend-swatch ${swatch}`;
    s.setAttribute('aria-hidden', 'true');
    li.append(s, text);
    ul.append(li);
  };
  if (items.includes('grids')) {
    add('sw-grid-0', 'Grid 1: solid lines');
    add('sw-grid-1', 'Grid 2: dashed lines');
    add('sw-grid-2', 'Grid 3: dotted lines');
  }
  if (items.includes('square')) add('sw-square', 'the naive square grid: thin lines');
  if (items.includes('pins')) add('sw-pin', 'A = Alice, B = Bob, E = the estimate');
  if (items.includes('rings')) add('sw-ring', 'circles around Alice: radius δ ≈ 0.866 (inner) and γδ = 2 (outer)');
  if (items.includes('queries')) add('sw-query', 'questions: filled dot = NEAR, hollow dot = not near, numbered in order');
  if (items.includes('candidates')) add('sw-candidate', 'shaded triangles: where Bob can still be');
  return ul;
}
