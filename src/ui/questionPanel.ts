import { dist, GRIDS } from '../grid/hex';
import { proximity, type ProximityRun } from '../pet/proximity';
import { cellText, messageLog, POSITION_HELP, positionInput, ptText, retireOnChange } from './common';
import { h, panelIntro, rawData, threatModel, verdict } from './dom';
import { drawMap, mapLegend } from './map';

export function renderQuestionPanel(root: HTMLElement): void {
  const alice = positionInput('qn-alice', 'Alice', { x: 2, y: 2 });
  const bob = positionInput('qn-bob', 'Bob', { x: 2.6, y: 2.3 });
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'qn-run' }, 'Ask: are we near?');
  const out = h('div', { id: 'qn-out', class: 'output', 'aria-live': 'polite' });

  const retire = retireOnChange([alice.x, alice.y, bob.x, bob.y], out, 'Ask: are we near?');
  function render(): void {
    const a = alice.read();
    const b = bob.read();
    if (!a || !b) {
      out.replaceChildren(verdict('fail', `POSITION REFUSED — ${POSITION_HELP}`));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused-position');
      return;
    }
    const r: ProximityRun = proximity(a, b);
    const ok = r.tests.every((t) => t.equal === t.cellsEqual);
    out.replaceChildren(
      drawMap({
        id: 'qn-map', title: 'Alice, Bob and the three grids',
        description: `Alice at ${ptText(a)}, Bob at ${ptText(b)}, ${dist(a, b).toFixed(3)} apart, with the three offset hexagonal grids drawn.`,
        grids: GRIDS, rings: a, marks: [{ at: a, label: 'A', kind: 'alice' }, { at: b, label: 'B', kind: 'bob' }],
      }),
      mapLegend(['grids', 'rings', 'pins']),
      h('h3', {}, 'What travelled'),
      messageLog(r, 'qn-log'),
      h('h3', {}, 'What Alice decrypted'),
      h('div', { class: 'table-wrap', role: 'region', 'aria-label': 'One private equality test per grid', tabindex: '0' },
        h('table', { class: 'compare-table', id: 'qn-table' },
          h('caption', {}, 'One private equality test per grid. Alice’s cell and Bob’s cell are shown because this page plays both of them; neither sees the other’s.'),
          h('thead', {}, h('tr', {}, ...['Grid', 'Alice’s cell', 'Bob’s cell', 'Alice decrypted', 'Alice reads'].map((c) => h('th', { scope: 'col' }, c)))),
          h('tbody', {}, ...r.tests.map((t) => h('tr', { 'data-grid': String(t.grid), 'data-equal': String(t.equal) },
            h('th', { scope: 'row' }, `Grid ${t.grid + 1}`),
            h('td', {}, cellText(t.aliceCell)), h('td', {}, cellText(t.bobCell)),
            h('td', {}, h('code', {}, t.result === 'identity' ? 'the identity' : `${t.result.slice(0, 14)}…`)),
            h('td', {}, t.equal ? '✓ EQUAL' : '✕ not equal'),
          ))),
        ),
      ),
      !ok
        ? verdict('fail', 'A PET DISAGREED WITH THE CELLS.')
        : r.near
          ? verdict('pass', `NEAR — Grid${r.tests.filter((t) => t.equal).length > 1 ? 's' : ''} ${r.tests.filter((t) => t.equal).map((t) => t.grid + 1).join(' and ')} said EQUAL. Alice learned that, and only that; Bob learned nothing.`)
          : verdict('pass', 'NOT NEAR — no grid said EQUAL. Alice learned that, and only that; Bob learned nothing.'),
      rawData('qn-raw', 'This run as data (both parties’ values, because this page plays both)', { alice: a, bob: b, distance: dist(a, b), aliceKey: r.aliceKey, tests: r.tests, near: r.near }),
    );
    out.querySelector('.verdict')?.setAttribute('data-verdict', !ok ? 'pet-mismatch' : r.near ? 'near' : 'not-near');
    retire.mark();
  }
  run.addEventListener('click', render);

  root.replaceChildren(
    panelIntro(
      'The question',
      'Two friends’ phones want to know one thing: are we near each other right now? The usual way is for both to send their location to a server that compares them — and then the server, and often the friend, knows where each of them is.',
      'Private proximity testing (Narayanan, Thiagarajan, Lakhani, Hamburg and Boneh, NDSS 2011) answers the question without either side revealing where it is. Each phone turns its position into the cell it is in on each of three overlapping grids of hexagons, and Alice runs one private equality test per grid with Bob. A test says only “same cell” or “different cell”; if any grid says “same”, they are near.',
      'Move Bob and ask again. Everything below is computed here, in your browser: real ElGamal encryption on the P-256 curve, no map service and no server.',
    ),
    h('fieldset', { class: 'controls' }, h('legend', {}, 'Where they stand'), alice.wrap, bob.wrap, h('p', { class: 'help' }, POSITION_HELP), h('div', { class: 'action-row' }, run)),
    out,
    threatModel({
      attacker: 'Nobody yet: both phones follow the protocol (semi-honest), and the server only forwards messages.',
      access: 'The server and any eavesdropper see Alice’s public key and ciphertexts and Bob’s replies.',
      trusted: 'DDH on P-256; each phone’s own position and keys; an authenticated channel between the two phones.',
      success: 'Anyone other than Alice learns anything, or Alice learns more than the per-grid EQUAL / not equal results.',
      notShown: 'A lying phone (exhibit 03 shows one), real GPS and its errors, or what many answers add up to (exhibit 05).',
    }),
  );
  render();
}
