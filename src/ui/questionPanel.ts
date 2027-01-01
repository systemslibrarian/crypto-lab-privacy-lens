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
          ? verdict('pass', `NEAR — Grid${r.tests.filter((t) => t.equal).length > 1 ? 's' : ''} ${r.tests.filter((t) => t.equal).map((t) => t.grid + 1).join(' and ')} said EQUAL. Alice’s output is these three equality results; under the model below, neither phone learned any other plaintext location information.`)
          : verdict('pass', 'NOT NEAR — no grid said EQUAL. Alice’s output is these three equality results; under the model below, neither phone learned any other plaintext location information.'),
      modelBox(),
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
      'Private proximity testing (Narayanan, Thiagarajan, Lakhani, Hamburg and Boneh, NDSS 2011) answers the question without either side sending where it is. Each phone turns its position into the cell it is in on each of three overlapping grids of hexagons, and Alice runs one private equality test per grid with Bob. Each test tells Alice “same cell” or “different cell”, so she ends with three results; if any grid says “same”, they are near.',
      'Move Bob and ask again. Everything below is computed here, in your browser: real ElGamal encryption on the P-256 curve, no map service and no server.',
    ),
    h('fieldset', { class: 'controls' }, h('legend', {}, 'Where they stand'), alice.wrap, bob.wrap, h('p', { class: 'help' }, POSITION_HELP), h('div', { class: 'action-row' }, run)),
    out,
    threatModel({
      attacker: 'Nobody yet: both phones follow the protocol (semi-honest), and the server only forwards messages.',
      access: 'The server and any eavesdropper see Alice’s public key and ciphertexts and Bob’s replies.',
      trusted: 'DDH on P-256; each phone’s own position and keys; an authenticated channel between the two phones — assumed, not built here.',
      success: 'Anyone other than Alice learns anything, or Alice learns more than the per-grid EQUAL / not equal results.',
      notShown: 'A lying phone (exhibit 03 shows one), real GPS and its errors, or what many answers add up to (exhibit 05).',
    }),
    comprehensionCheck(),
  );
  render();
}

/** Review L2 (2027-01-01): what "no other plaintext location information" covers, and what it does not. */
function modelBox(): HTMLElement {
  return h('div', { class: 'callout callout-info', id: 'qn-model' },
    h('p', {}, h('strong', {}, 'The privacy promise, scoped. '), 'Under DDH on P-256, with both phones semi-honest (following the protocol), one execution gives Alice her three equality results and no other plaintext location information, and gives Bob and the server none. That promise does not cover:'),
    h('ul', { class: 'plain-list', id: 'qn-exclusions', role: 'list' },
      h('li', {}, 'Transport metadata — that the phones talked, when, how often, and from which network addresses.'),
      h('li', {}, 'Prior knowledge — what a reader already knows about where Bob is likely to be.'),
      h('li', {}, 'Collusion — the server sharing what it sees with Alice, or with anyone else.'),
      h('li', {}, 'Malicious behaviour — a phone that lies or deviates (exhibit 03 shows one).'),
      h('li', {}, 'Authenticated channels — assumed between the two phones, and not built here.'),
      h('li', {}, 'Repeated queries and anonymity — privacy of one execution is not location anonymity, and many answers add up to a location (exhibit 05).'),
    ));
}

/** The threat-model comprehension check: sort six statements; the answers are the scope above. */
export const CHECK_ITEMS: readonly { readonly id: string; readonly text: string; readonly hidden: boolean }[] = [
  { id: 'cells-from-server', text: 'Which cell Bob is in, from the server that relays the ciphertexts', hidden: true },
  { id: 'alice-cell-from-bob', text: 'Which cell Alice is in, from Bob', hidden: true },
  { id: 'which-grids', text: 'Which of the three grids matched, from Alice', hidden: false },
  { id: 'metadata', text: 'That the two phones talked, and when, from the server', hidden: false },
  { id: 'repeated', text: 'Bob’s position, from Alice after many questions asked from places she chose', hidden: false },
  { id: 'lying-bob', text: 'A wrong answer, when Bob lies about his reply', hidden: false },
];

function comprehensionCheck(): HTMLElement {
  const out = h('div', { id: 'qn-check-out', 'aria-live': 'polite' });
  const rows = CHECK_ITEMS.map((it) => h('fieldset', { class: 'check-item', 'data-item': it.id },
    h('legend', {}, it.text),
    ...(['hidden', 'not-hidden'] as const).map((v) => h('label', { class: 'radio-control' },
      h('input', { type: 'radio', name: `qn-check-${it.id}`, value: v, id: `qn-check-${it.id}-${v}` }),
      v === 'hidden' ? ' Hidden by the protocol' : ' Not hidden by the protocol')),
  ));
  const check = h('button', { type: 'button', class: 'btn btn-ghost', id: 'qn-check-run' }, 'Check my answers');
  check.addEventListener('click', () => {
    const marks = CHECK_ITEMS.map((it) => {
      const picked = (rows.find((r) => r.getAttribute('data-item') === it.id)?.querySelector('input:checked') as HTMLInputElement | null)?.value ?? null;
      const right = picked !== null && (picked === 'hidden') === it.hidden;
      return { it, picked, right };
    });
    const score = marks.filter((m) => m.right).length;
    out.replaceChildren(
      h('ul', { class: 'check-list', id: 'qn-check-marks', role: 'list', 'aria-label': 'Your answers, marked' }, ...marks.map((m) => h('li', { class: `check ${m.right ? 'check-pass' : 'check-fail'}`, 'data-check': m.it.id, 'data-ok': String(m.right) },
        h('span', { class: 'check-icon', 'aria-hidden': 'true' }, m.right ? '✓' : '✕'),
        h('span', {}, `${m.it.text}: ${m.it.hidden ? 'hidden' : 'not hidden'}${m.picked === null ? ' (not answered)' : m.right ? '' : ' — see the scope above'}.`)))),
      h('p', { 'data-field': 'check-score' }, `${score} of ${CHECK_ITEMS.length} right.`),
    );
  });
  return h('details', { class: 'disclosure', id: 'qn-check' },
    h('summary', {}, 'Check your reading of the threat model'),
    h('p', {}, 'For each statement: under this page’s model — semi-honest phones, DDH on P-256, one execution — does the protocol hide it?'),
    ...rows, h('div', { class: 'action-row' }, check), out);
}
