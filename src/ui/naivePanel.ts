import { MAP_TRIANGLES, TRIANGLE_AREA } from '../attack/trilaterate';
import { cellOf, GRIDS, sameCell, type Pt, type Triangle } from '../grid/hex';
import { proximity } from '../pet/proximity';
import { cellText, POSITION_HELP, positionInput, ptText, retireOnChange, shortHex } from './common';
import { h, panelIntro, rawData, threatModel, verdict } from './dom';
import { drawMap, mapLegend } from './map';

const ALICE: Pt = { x: 2, y: 2 };
const pctOf = (n: number): string => `${((100 * n) / MAP_TRIANGLES.length).toFixed(1)}%`;
const areaOf = (n: number): string => (n * TRIANGLE_AREA).toFixed(2);

export function renderNaivePanel(root: HTMLElement): void {
  const bob = positionInput('nv-bob', 'Bob', { x: 7.6, y: 5.3 });
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'nv-run' }, 'Compare the two messages');
  const out = h('div', { id: 'nv-out', class: 'output', 'aria-live': 'polite' });
  const retire = retireOnChange([bob.x, bob.y], out, 'Compare the two messages');

  function render(): void {
    const b = bob.read();
    if (!b) {
      out.replaceChildren(verdict('fail', `POSITION REFUSED — ${POSITION_HELP}`));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused-position');
      return;
    }
    // Naive: Bob's cell of Grid 1 travels in the clear. Whoever reads it knows Bob is in that hexagon.
    const sent = cellOf(0, b);
    const naive: Triangle[] = MAP_TRIANGLES.filter((t) => sameCell(t.cells[0], sent));
    // PET: Alice learns only NEAR or not; Bob could be in any triangle that gives that answer.
    const r = proximity(ALICE, b);
    const pet: Triangle[] = MAP_TRIANGLES.filter((t) => GRIDS.some((k) => sameCell(t.cells[k], cellOf(k, ALICE))) === r.near);
    const bobInPet = pet.some((t) => GRIDS.every((k) => sameCell(t.cells[k], cellOf(k, b))));
    out.replaceChildren(
      h('div', { class: 'two-maps' },
        h('div', {},
          h('h3', {}, 'Naive: Bob sends his cell'),
          h('p', { class: 'msg-label' }, 'On the wire: ', h('code', { 'data-field': 'naive-message' }, `grid 1 cell ${cellText(sent)}`)),
          drawMap({ id: 'nv-map-naive', title: 'What the naive message reveals', description: `The shaded hexagon is grid 1's cell ${cellText(sent)}: anyone who reads the message knows Bob is inside it.`, grids: [0], triangles: naive, marks: [{ at: ALICE, label: 'A', kind: 'alice' }] }),
        ),
        h('div', {},
          h('h3', {}, 'Private proximity test'),
          h('p', { class: 'msg-label' }, 'On the wire: ', h('code', {}, `${shortHex(r.tests[0].query.c.c1)} …`), ` — six curve points from Alice, six from Bob; Alice reads ${r.near ? 'NEAR' : 'not near'}.`),
          drawMap({ id: 'nv-map-pet', title: 'What the private test tells Alice', description: `Alice learned ${r.near ? 'NEAR' : 'not near'}; the shaded triangles are every place Bob could be that gives that answer.`, grids: GRIDS, triangles: pet, marks: [{ at: ALICE, label: 'A', kind: 'alice' }] }),
        ),
      ),
      mapLegend(['grids', 'candidates', 'pins']),
      h('div', { class: 'table-wrap', role: 'region', 'aria-label': 'Who learns what', tabindex: '0' },
        h('table', { class: 'compare-table', id: 'nv-table' },
          h('caption', {}, `Where each reader can still place Bob, as the triangles of the map that fit what it saw (each ${TRIANGLE_AREA.toFixed(3)} square units; the map holds ${MAP_TRIANGLES.length}).`),
          h('thead', {}, h('tr', {}, ...['Reader', 'Naive message', 'Private test'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {},
            h('tr', { 'data-reader': 'server' }, h('th', { scope: 'row' }, 'The relaying server'),
              h('td', { 'data-field': 'naive-server' }, `${naive.length} triangles, area ${areaOf(naive.length)} (${pctOf(naive.length)} of the map)`),
              h('td', { 'data-field': 'pet-server' }, `${MAP_TRIANGLES.length} triangles, area ${areaOf(MAP_TRIANGLES.length)} (100% — nothing learned)`)),
            h('tr', { 'data-reader': 'alice' }, h('th', { scope: 'row' }, 'Alice'),
              h('td', { 'data-field': 'naive-alice' }, `${naive.length} triangles, area ${areaOf(naive.length)} (${pctOf(naive.length)} of the map)`),
              h('td', { 'data-field': 'pet-alice' }, `${pet.length} triangles, area ${areaOf(pet.length)} (${pctOf(pet.length)} of the map)`)),
          ),
        ),
      ),
      verdict('alarm', `NAIVE: THE SERVER AND ALICE BOTH KNOW BOB IS IN ONE HEXAGON (${areaOf(naive.length)} square units) — near or not.`),
      bobInPet && r.tests.every((t) => t.equal === t.cellsEqual)
        ? verdict('pass', `PRIVATE TEST: the server learned nothing, and Alice learned one answer — ${r.near ? 'NEAR' : 'not near'} — which leaves ${pctOf(pet.length)} of the map possible.`)
        : verdict('fail', 'THE PRIVATE TEST DISAGREED WITH THE CELLS.'),
      rawData('nv-raw', 'Both readers’ candidate sets as data', { alice: ALICE, bob: b, naiveCell: sent, near: r.near, naiveCandidates: naive.map((t) => t.id), petCandidates: pet.map((t) => t.id), mapTriangles: MAP_TRIANGLES.length }),
    );
    const vs = out.querySelectorAll('.verdict');
    vs[0]?.setAttribute('data-verdict', 'naive-exposed');
    vs[1]?.setAttribute('data-verdict', bobInPet ? 'pet-one-answer' : 'pet-mismatch');
    retire.mark();
  }
  run.addEventListener('click', render);
  root.replaceChildren(
    panelIntro(
      'The naive approach',
      'The simplest design: make the location coarse and send it. Bob’s phone sends “I am in cell (q, r)”, and Alice’s phone checks whether that is her cell too. It looks private — a cell is a big area — but it tells whoever reads it where Bob is to within one cell, every time, whether he is near Alice or across the map. And the server in the middle reads it too.',
      'The private test sends only curve points that look random to everyone but Alice, and lets Alice decrypt one answer. Here Alice stays at ' + ptText(ALICE) + '; move Bob and compare what each design gives away.',
    ),
    h('fieldset', { class: 'controls' }, h('legend', {}, 'Where Bob stands'), bob.wrap, h('p', { class: 'help' }, POSITION_HELP), h('div', { class: 'action-row' }, run)),
    out,
    threatModel({
      attacker: 'The server that relays the messages, and Alice — each reading what it receives.',
      access: 'Naive: Bob’s cell in the clear. Private test: ElGamal ciphertexts, and for Alice one decryption per grid.',
      trusted: 'DDH on P-256 for the private test; nothing for the naive message.',
      success: 'A reader narrows Bob down beyond the single answer “near” or “not near”.',
      notShown: 'What happens when Alice asks many times (exhibit 05): the private test protects one answer, not a stream of them.',
    }),
  );
  render();
}
