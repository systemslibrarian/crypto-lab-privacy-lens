import { cellOf, centerOf, DELTA, dist, GAMMA_DELTA, MAP, sameCell, squareCellOf, type GridIndex, type Pt } from '../grid/hex';
import { proximity } from '../pet/proximity';
import { DEFAULT_RNG, wilson } from '../rng';
import { cellText, POSITION_HELP, positionInput, ptText, retireOnChange } from './common';
import { control, h, panelIntro, rawData, select, selectWrap, threatModel, toneChip, verdict } from './dom';
import { drawMap, mapLegend } from './map';

export type GridSystem = 'three' | 'two' | 'one' | 'square';
export const SYSTEMS: Record<GridSystem, { label: string; grids: GridIndex[]; square?: number }> = {
  three: { label: 'Three offset hexagonal grids (the paper)', grids: [0, 1, 2] },
  two: { label: 'Two hexagonal grids (Grids 1 and 2)', grids: [0, 1] },
  one: { label: 'One hexagonal grid (Grid 1)', grids: [0] },
  square: { label: 'One square grid of side 2 (naive)', grids: [], square: 2 },
};
export const SQUARE_SIDE = 2;

/** Per cell-system: does each grid put a and b in the same cell? The geometry, not the PET. */
export function sharesFor(system: GridSystem, a: Pt, b: Pt): boolean[] {
  if (system === 'square') return [sameCell(squareCellOf(a, SQUARE_SIDE), squareCellOf(b, SQUARE_SIDE))];
  return SYSTEMS[system].grids.map((k) => sameCell(cellOf(k, a), cellOf(k, b)));
}

export type Band = 'near' | 'middle' | 'far';
export const bandOf = (d: number): Band => (d < DELTA ? 'near' : d > GAMMA_DELTA ? 'far' : 'middle');
const BAND_TEXT: Record<Band, string> = { near: 'closer than δ ≈ 0.866', middle: 'from δ to γδ = 2', far: 'farther than γδ = 2' };

const meet = centerOf(2, { q: 1, r: 1 }); // a centre of Grid 3 = a corner of Grids 1 and 2
const corner = centerOf(0, { q: 1, r: 1 });
export const PRESETS: { id: string; label: string; system: GridSystem; a: Pt; b: Pt }[] = [
  { id: 'gr-preset-edge', label: 'Just under δ apart, across a cell edge', system: 'three', a: { x: 2 * DELTA + 0.01, y: 3.3 }, b: { x: 3 * DELTA - 0.0001 + 0.01, y: 3.3 } },
  { id: 'gr-preset-corner', label: 'Two grids: 0.000002 apart across a corner', system: 'two', a: { x: Number((meet.x + 0.000001).toFixed(7)), y: meet.y }, b: { x: Number((meet.x - 0.000001).toFixed(7)), y: meet.y } },
  { id: 'gr-preset-far', label: 'Just over 2 apart, opposite corners of a cell', system: 'three', a: { x: corner.x, y: corner.y - 1.001 }, b: { x: corner.x, y: corner.y + 1.001 } },
];

export interface Measurement { system: GridSystem; band: Band; n: number; k: number }

export function renderGridsPanel(root: HTMLElement): void {
  const alice = positionInput('gr-alice', 'Alice', { x: 4, y: 3 });
  const bob = positionInput('gr-bob', 'Bob', { x: 4.7, y: 3.2 });
  const system = select('gr-system', Object.entries(SYSTEMS).map(([v, s]) => [v, s.label]), 'three');
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'gr-run' }, 'Test these two positions');
  const out = h('div', { id: 'gr-out', class: 'output', 'aria-live': 'polite' });
  const retire = retireOnChange([alice.x, alice.y, bob.x, bob.y, system], out, 'Test these two positions');

  function render(): void {
    const a = alice.read();
    const b = bob.read();
    if (!a || !b) {
      out.replaceChildren(verdict('fail', `POSITION REFUSED — ${POSITION_HELP}`));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused-position');
      return;
    }
    const sys = system.value as GridSystem;
    const shares = sharesFor(sys, a, b);
    const detected = shares.some(Boolean);
    // For hexagonal grids every cell comparison is ALSO run as a real PET, and the two must agree.
    const pets = sys === 'square' ? null : proximity(a, b, SYSTEMS[sys].grids);
    const petAgrees = pets === null || pets.tests.every((t, i) => t.equal === shares[i]);
    const d = dist(a, b);
    const band = bandOf(d);
    const rows = sys === 'square'
      ? [h('tr', { 'data-grid': 'square' }, h('th', { scope: 'row' }, 'Square grid'), h('td', {}, cellText(squareCellOf(a, SQUARE_SIDE))), h('td', {}, cellText(squareCellOf(b, SQUARE_SIDE))), h('td', {}, shares[0] ? '✓ same cell' : '✕ different'), h('td', {}, 'not run (the naive design sends cells)'))]
      : SYSTEMS[sys].grids.map((k, i) => h('tr', { 'data-grid': String(k), 'data-shared': String(shares[i]) },
        h('th', { scope: 'row' }, `Grid ${k + 1}`), h('td', {}, cellText(cellOf(k, a))), h('td', {}, cellText(cellOf(k, b))),
        h('td', {}, shares[i] ? '✓ same cell' : '✕ different'), h('td', {}, pets!.tests[i].equal ? '✓ EQUAL' : '✕ not equal')));
    const broken = (band === 'near' && !detected) || (band === 'far' && detected);
    out.replaceChildren(
      drawMap({
        id: 'gr-map', title: SYSTEMS[sys].label,
        description: `Alice at ${ptText(a)} and Bob at ${ptText(b)}, ${d.toFixed(6)} apart, drawn over ${SYSTEMS[sys].label.toLowerCase()}, with circles of radius δ and 2 around Alice.`,
        grids: SYSTEMS[sys].grids, square: SYSTEMS[sys].square, rings: a, marks: [{ at: a, label: 'A', kind: 'alice' }, { at: b, label: 'B', kind: 'bob' }],
      }),
      mapLegend(sys === 'square' ? ['square', 'rings', 'pins'] : ['grids', 'rings', 'pins']),
      h('p', {}, 'Distance: ', h('strong', { 'data-field': 'distance' }, d.toFixed(6)), ` — ${BAND_TEXT[band]}.`),
      h('div', { class: 'table-wrap', role: 'region', 'aria-label': 'Each grid’s cells', tabindex: '0' },
        h('table', { class: 'compare-table', id: 'gr-table' },
          h('caption', {}, 'Each grid: the two cells, whether they are the same, and what a real private equality test said.'),
          h('thead', {}, h('tr', {}, ...['Grid', 'Alice’s cell', 'Bob’s cell', 'Geometry', 'Private test'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, ...rows),
        ),
      ),
      !petAgrees
        ? verdict('fail', 'A PRIVATE TEST DISAGREED WITH THE GEOMETRY.')
        : broken
          ? verdict('alarm', band === 'near' ? `MISSED — they are only ${d.toFixed(6)} apart, closer than δ, and no grid puts them in one cell.` : `FALSE NEAR — they are ${d.toFixed(6)} apart, farther than 2, yet a grid puts them in one cell.`)
          : verdict('pass', `${detected ? 'NEAR' : 'NOT NEAR'} — ${band === 'middle' ? 'between δ and 2 the answer depends on where the two stand, as the paper says.' : `as the paper guarantees for pairs ${BAND_TEXT[band]}.`}`),
      rawData('gr-raw', 'This pair as data', { system: sys, alice: a, bob: b, distance: d, band, shares, pets: pets?.tests.map((t) => ({ grid: t.grid, equal: t.equal })) ?? null }),
    );
    out.querySelector('.verdict')?.setAttribute('data-verdict', !petAgrees ? 'pet-mismatch' : broken ? (band === 'near' ? 'missed' : 'false-near') : detected ? 'near' : 'not-near');
    retire.mark();
  }
  run.addEventListener('click', render);

  const presets = PRESETS.map((p) => {
    const b = h('button', { type: 'button', class: 'btn btn-ghost', id: p.id }, p.label);
    b.addEventListener('click', () => {
      alice.set(p.a);
      bob.set(p.b);
      system.value = p.system;
      render();
    });
    return b;
  });

  // ── The measurement ──
  const nSel = select('gr-n', [['1000', '1,000 pairs'], ['10000', '10,000 pairs'], ['100000', '100,000 pairs']], '10000');
  const measure = h('button', { type: 'button', class: 'btn btn-primary', id: 'gr-measure' }, 'Measure random pairs');
  const mout = h('div', { id: 'gr-mout', class: 'output', 'aria-live': 'polite' });
  const mretire = retireOnChange([nSel], mout, 'Measure random pairs');
  function runMeasure(): void {
    const n = Number(nSel.value);
    const counts: Measurement[] = [];
    for (const s of Object.keys(SYSTEMS) as GridSystem[]) for (const band of ['near', 'middle', 'far'] as Band[]) counts.push({ system: s, band, n: 0, k: 0 });
    const at = (s: GridSystem, band: Band): Measurement => counts.find((c) => c.system === s && c.band === band)!;
    const rng = DEFAULT_RNG;
    for (let i = 0; i < n; i++) {
      const a = { x: MAP.x0 + 2.6 + rng() * (MAP.x1 - MAP.x0 - 5.2), y: MAP.y0 + 2.6 + rng() * (MAP.y1 - MAP.y0 - 5.2) };
      const d = rng() * 2.6;
      const t = rng() * 2 * Math.PI;
      const b = { x: a.x + d * Math.cos(t), y: a.y + d * Math.sin(t) };
      const band = bandOf(d);
      for (const s of Object.keys(SYSTEMS) as GridSystem[]) {
        const c = at(s, band);
        c.n++;
        if (sharesFor(s, a, b).some(Boolean)) c.k++;
      }
    }
    const pct = (x: number): string => `${(100 * x).toFixed(2)}%`;
    mout.replaceChildren(
      h('div', { class: 'table-wrap', role: 'region', 'aria-label': 'Detection rates', tabindex: '0' },
        h('table', { class: 'compare-table', id: 'gr-mtable' },
          h('caption', {}, `${n.toLocaleString('en-US')} pairs: Alice uniform on the inner map, the distance uniform from 0 to 2.6, the direction uniform. Each cell: pairs detected as near ÷ pairs in that distance band, with a 95% Wilson interval.`),
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Cells'), ...(['near', 'middle', 'far'] as Band[]).map((b) => h('th', { scope: 'col' }, `Detected, ${BAND_TEXT[b]}`)))),
          h('tbody', {}, ...(Object.keys(SYSTEMS) as GridSystem[]).map((s) => h('tr', { 'data-system': s },
            h('th', { scope: 'row' }, SYSTEMS[s].label),
            ...(['near', 'middle', 'far'] as Band[]).map((band) => {
              const c = at(s, band);
              const w = wilson(c.k, c.n);
              return h('td', { 'data-band': band, 'data-k': String(c.k), 'data-n': String(c.n) }, `${c.k.toLocaleString('en-US')} / ${c.n.toLocaleString('en-US')} = ${pct(c.n ? c.k / c.n : 0)}`, h('span', { class: 'row-note' }, `95% CI ${pct(w.lo)} to ${pct(w.hi)}`));
            }),
          ))),
        ),
      ),
      h('p', { class: 'property-list' },
        at('three', 'near').k === at('three', 'near').n ? toneChip('optimal', `Three grids: every one of the ${at('three', 'near').n.toLocaleString('en-US')} pairs closer than δ was detected`, 'three-near') : toneChip('alarm', 'Three grids missed a pair closer than δ', 'three-near'),
        ' ',
        at('three', 'far').k === 0 ? toneChip('optimal', `Three grids: none of the ${at('three', 'far').n.toLocaleString('en-US')} pairs farther than 2 was called near`, 'three-far') : toneChip('alarm', 'Three grids called a pair farther than 2 near', 'three-far'),
      ),
      h('p', { class: 'help' }, 'These are counts from this run, not proofs: the guarantees come from the geometry (the paper’s §3 argument, and the unit tests’ curated boundary pairs). The one-grid and two-grid rows show how often the weaker designs miss near pairs.'),
      rawData('gr-mraw', 'The measurement as data', { n, counts }),
    );
    mretire.mark();
  }
  measure.addEventListener('click', runMeasure);

  root.replaceChildren(
    panelIntro(
      'Choosing the grid',
      'A private equality test can only compare cells, so the grid decides what “near” means. One grid fails at its edges: two friends a step apart on either side of a cell boundary are told they are not near. Two overlapping grids fail where their boundaries cross. Narayanan et al. use three hexagonal grids, each shifted so that its cells are centred on the others’ corners.',
      'With hexagons of side 1 that gives two guarantees: friends closer than δ = √3/2 ≈ 0.866 always share a cell in some grid, and friends farther apart than γδ = 2 (a hexagon’s diagonal) never do — so the answer then tells Alice nothing beyond “not within δ”. In between, it depends on where they stand.',
    ),
    h('fieldset', { class: 'controls' }, h('legend', {}, 'Two positions and a grid'),
      alice.wrap, bob.wrap,
      control('gr-system', 'Cells', selectWrap(system)),
      h('div', { class: 'action-row' }, run),
      h('p', { class: 'control-label' }, 'Or try a pair chosen to sit on a boundary:'),
      h('div', { class: 'action-row preset-row' }, ...presets),
    ),
    out,
    h('h3', {}, 'Many random pairs'),
    h('fieldset', { class: 'controls' }, h('legend', {}, 'Measure'), control('gr-n', 'How many pairs', selectWrap(nSel)), h('div', { class: 'action-row' }, measure)),
    mout,
    threatModel({
      attacker: 'None: this exhibit is about correctness — when the grid gives the right answer.',
      access: 'The two positions and the cells they fall in.',
      trusted: 'The geometry: hexagons of side 1, offsets (0, 0), (0, 1) and (0, −1).',
      success: 'A pair closer than δ reported not near, or a pair farther than 2 reported near.',
      notShown: 'Exactly at distance δ or 2 the outcome depends on which cell owns a boundary point; the paper’s “≤ δ” and “≥ γδ” hold only up to that. Real positions also carry GPS error.',
    }),
  );
  render();
}
