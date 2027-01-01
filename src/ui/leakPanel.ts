import { narrow, TRIANGLE_AREA, type AttackResult } from '../attack/trilaterate';
import { bobOf, GAME_BYTES } from '../challenge/find-game';
import { cellOf, dist, GRIDS, sameCell, type Pt } from '../grid/hex';
import { webRandom } from '../group/ec';
import { proximity, type ProximityRun } from '../pet/proximity';
import { wilson } from '../rng';
import { checkList, type CheckRow } from './checks';
import { ptText } from './common';
import { h, panelIntro, rawData, threatModel, verdict } from './dom';
import { drawMap, mapLegend } from './map';

export const NEGATIVE_CLAIM =
  'Each question reveals three equality results, one per grid, by design — and under DDH with both phones semi-honest, no other plaintext location information. Ask enough times from enough places and the answers add up to a location: the protocol protects a single execution, not a stream of them, and it gives no location anonymity.';

export interface LeakRun {
  readonly bob: Pt;
  readonly attack: AttackResult;
  readonly runs: readonly ProximityRun[];
  readonly rows: readonly CheckRow[];
  readonly found: boolean;
  readonly error: number | null;
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

/** One attack: a fresh secret Bob in the patch; Alice narrows him down, every answer from three real PETs. */
export async function leakRun(onProgress?: (questions: number, left: number) => void): Promise<LeakRun> {
  const bob = bobOf(webRandom(GAME_BYTES));
  const runs: ProximityRun[] = [];
  const answers: unknown[] = [];
  const attack = await narrow(async (at) => {
    const r = proximity(at, bob);
    runs.push(r);
    answers.push(r.near);
    await tick();
    return r.near;
  }, GRIDS, 64, (n) => onProgress?.(n.steps.length, n.remaining.length));
  const tests = runs.flatMap((r) => r.tests);
  const rows: CheckRow[] = [
    { key: 'pet-correct', ok: tests.length > 0 && tests.every((t) => t.equal === t.cellsEqual), enforced: true, text: `Every one of the ${tests.length} private equality tests decrypted to the identity exactly when the two cells matched` },
    { key: 'blinding-fresh', ok: tests.every((t) => BigInt(`0x${t.s}`) !== 0n) && new Set(tests.map((t) => t.s)).size === tests.length, enforced: true, text: 'Bob blinded every reply with a fresh, nonzero s' },
    { key: 'rerandomized', ok: tests.every((t) => t.reply.c1 !== t.query.c.c1 && t.reply.c2 !== t.query.c.c2), enforced: true, text: 'Every reply was a fresh encryption, not Alice’s ciphertext sent back' },
    { key: 'points-valid', ok: tests.every((t) => /^04[0-9a-f]{128}$/.test(t.reply.c1) && /^04[0-9a-f]{128}$/.test(t.reply.c2)), enforced: true, text: 'Every point on the wire parsed strictly as a P-256 point' },
    { key: 'or-only', ok: answers.every((a) => typeof a === 'boolean') && answers.length === attack.questions, enforced: true, text: 'The search used only the OR of each question’s three equality results — NEAR or not near — an OR-only view of what Alice receives' },
  ];
  const last = attack.remaining.length === 1 ? attack.remaining[0] : null;
  const found = last !== null && GRIDS.every((k) => sameCell(last.cells[k], cellOf(k, bob)));
  return { bob, attack, runs, rows, found, error: attack.estimate ? dist(attack.estimate, bob) : null };
}

export function renderLeakPanel(root: HTMLElement): void {
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'lk-run' }, 'Hide Bob and let Alice search');
  const status = h('p', { id: 'lk-status', class: 'help', role: 'status', 'aria-live': 'polite' }, 'Press the button: Bob stands somewhere in the middle 25 cells, and nobody on the page looks.');
  const out = h('div', { id: 'lk-out', class: 'output' });
  const batch = h('button', { type: 'button', class: 'btn btn-ghost', id: 'lk-batch' }, 'Repeat with 10 fresh Bobs');
  const bout = h('div', { id: 'lk-bout', class: 'output', 'aria-live': 'polite' });
  let generation = 0;

  async function render(): Promise<void> {
    const mine = ++generation;
    run.setAttribute('disabled', '');
    batch.setAttribute('disabled', '');
    out.replaceChildren();
    out.setAttribute('aria-busy', 'true');
    const r = await leakRun((q, left) => {
      if (mine === generation) status.textContent = `Question ${q}: ${left} triangle${left === 1 ? '' : 's'} still possible.`;
    });
    if (mine !== generation) return;
    run.removeAttribute('disabled');
    batch.removeAttribute('disabled');
    out.removeAttribute('aria-busy');
    const all = r.rows.every((x) => x.ok && x.enforced);
    status.textContent = `Done: ${r.attack.questions} questions, ${r.runs.length * 3} private equality tests.`;
    out.replaceChildren(
      drawMap({
        id: 'lk-map', title: 'Alice’s questions and what is left',
        description: `Alice asked ${r.attack.questions} questions (numbered dots: filled = NEAR, hollow = not near). ${r.attack.remaining.length} triangle${r.attack.remaining.length === 1 ? '' : 's'} remain shaded; E is her estimate, B is where Bob really stood, ${r.error?.toFixed(3)} away.`,
        grids: GRIDS, triangles: r.attack.remaining,
        marks: [...r.attack.steps.map((s, i) => ({ at: s.at, label: String(i + 1), kind: s.near ? ('near' as const) : ('far' as const) })), { at: r.bob, label: 'B', kind: 'bob' as const }, ...(r.attack.estimate ? [{ at: r.attack.estimate, label: 'E', kind: 'estimate' as const }] : [])],
      }),
      mapLegend(['grids', 'queries', 'candidates', 'pins']),
      h('dl', { class: 'readout', id: 'lk-readout' },
        h('dt', {}, 'Questions asked'), h('dd', { 'data-field': 'questions' }, String(r.attack.questions)),
        h('dt', {}, 'Private equality tests run'), h('dd', { 'data-field': 'pets' }, String(r.runs.length * 3)),
        h('dt', {}, 'Answered NEAR'), h('dd', { 'data-field': 'nears' }, String(r.attack.steps.filter((s) => s.near).length)),
        h('dt', {}, 'Where Bob can still be'), h('dd', { 'data-field': 'left' }, `${r.attack.remaining.length} triangle${r.attack.remaining.length === 1 ? '' : 's'}, area ${(r.attack.remaining.length * TRIANGLE_AREA).toFixed(3)}`),
        h('dt', {}, 'Alice’s estimate'), h('dd', {}, r.attack.estimate ? ptText(r.attack.estimate) : '—'),
        h('dt', {}, 'Bob’s real position (revealed now)'), h('dd', {}, ptText(r.bob)),
        h('dt', {}, 'Error'), h('dd', { 'data-field': 'error' }, r.error === null ? '—' : `${r.error.toFixed(3)} (a triangle’s centre is never more than 1/√3 ≈ 0.577 from its corners)`),
      ),
      h('details', { class: 'disclosure', id: 'lk-trace' }, h('summary', {}, 'Every question and how many triangles it left'),
        h('div', { class: 'table-wrap', role: 'region', 'aria-label': 'Questions and answers', tabindex: '0' },
          h('table', { class: 'compare-table' },
            h('caption', {}, 'Each question: where Alice asked from, the answer, and the triangles still possible after it.'),
            h('thead', {}, h('tr', {}, ...['#', 'Asked from', 'Answer', 'Still possible'].map((c) => h('th', { scope: 'col' }, c)))),
            h('tbody', {}, ...r.attack.steps.map((s, i) => h('tr', {}, h('td', { class: 'num' }, String(i + 1)), h('td', {}, ptText(s.at)), h('td', {}, s.near ? 'NEAR' : 'not near'), h('td', { class: 'num' }, String(s.candidatesAfter))))),
          ),
        ),
      ),
      checkList('lk-checks', r.rows, 'The checks of every private equality test'),
      all && r.found
        ? verdict('alarm', 'ONLY THE OR OF EACH ANSWER USED — AND THE LOCATION FOUND.')
        : all ? verdict('fail', 'EVERY TEST WAS CORRECT, BUT ALICE DID NOT PIN BOB DOWN.') : verdict('fail', 'A CHECK FAILED.'),
      all && r.found ? h('div', { class: 'negative-claim', 'data-claim': 'negative' },
        h('p', { class: 'negative-claim-title' }, 'What private proximity testing does NOT guarantee'),
        h('p', {}, NEGATIVE_CLAIM),
        h('p', { 'data-view': 'or-only' }, 'An OR-only search, not a leakage bound: each answer in fact gives Alice three equality results — which of the three grids matched — and the search above used only “near or not”. With the same questions, the full output narrows Bob down at least as fast. The usual remedies are outside the cryptography: limit how often a friend may ask, and how far apart the places asked from may be.'),
      ) : '',
      rawData('lk-raw', 'The search as data', { bob: r.bob, questions: r.attack.steps, remaining: r.attack.remaining.map((t) => ({ id: t.id, vertices: t.vertices, cells: t.cells })), estimate: r.attack.estimate, error: r.error, found: r.found, pets: r.runs.map((x) => ({ alice: x.alice, tests: x.tests.map((t) => ({ grid: t.grid, equal: t.equal, aliceCell: t.aliceCell, bobCell: t.bobCell })) })) }),
    );
    out.querySelector('.verdict')?.setAttribute('data-verdict', all && r.found ? 'all-checks-passed-location-found' : all ? 'not-found' : 'check-failed');
  }

  async function renderBatch(): Promise<void> {
    const mine = ++generation;
    run.setAttribute('disabled', '');
    batch.setAttribute('disabled', '');
    bout.setAttribute('aria-busy', 'true');
    const N = 10;
    const results: { questions: number; found: boolean; error: number | null; correct: boolean }[] = [];
    for (let i = 0; i < N; i++) {
      const r = await leakRun();
      if (mine !== generation) return;
      status.textContent = `Attack ${i + 1} of ${N}: ${r.attack.questions} questions.`;
      results.push({ questions: r.attack.questions, found: r.found, error: r.error, correct: r.rows.every((x) => x.ok) });
    }
    run.removeAttribute('disabled');
    batch.removeAttribute('disabled');
    bout.removeAttribute('aria-busy');
    const k = results.filter((x) => x.found).length;
    const w = wilson(k, N);
    const qs = results.map((x) => x.questions);
    bout.replaceChildren(
      h('p', { id: 'lk-batch-result' }, `Found ${k} of ${N} Bobs (95% Wilson interval ${(100 * w.lo).toFixed(1)}% to ${(100 * w.hi).toFixed(1)}%), using ${Math.min(...qs)} to ${Math.max(...qs)} questions (mean ${(qs.reduce((a, b) => a + b, 0) / N).toFixed(1)}); every one of the ${qs.reduce((a, b) => a + b, 0) * 3} private equality tests ${results.every((x) => x.correct) ? 'was correct' : 'was NOT correct'}.`),
      rawData('lk-braw', 'The ten attacks as data', results),
    );
    status.textContent = `Done: ${N} attacks.`;
  }
  run.addEventListener('click', () => void render());
  batch.addEventListener('click', () => void renderBatch());

  root.replaceChildren(
    panelIntro(
      'What the answers leak',
      'Everything so far protects one question. But Alice may ask again — every few minutes, as a location app does — and nothing stops her asking from somewhere she is not: her input is hers to choose. Each answer cuts the map into “could be here” and “could not”.',
      'Here Bob stands still at a secret place, and Alice asks from wherever splits the remaining possibilities most evenly. Every answer is three real private equality tests, every one of them checked; the search deliberately uses only their OR (NEAR or not), so what it shows is an OR-only view, not all that leaks.',
    ),
    h('div', { class: 'action-row' }, run, batch),
    status,
    out,
    bout,
    threatModel({
      attacker: 'Alice, following the protocol exactly, but choosing the positions she asks from and asking as often as she likes.',
      access: 'Three equality results per question, one per grid; this search uses only their OR, NEAR / not near.',
      trusted: 'Everything the protocol relies on, all working as designed: DDH on P-256, honest blinding, strict parsing.',
      success: 'Alice pins Bob to one triangle of the grids (side 1, area ≈ 0.433) — the finest any set of answers can reach.',
      notShown: 'A remedy. The protocol cannot refuse a question it is given; rate limits and movement checks live outside it. Bob moving, and GPS error, are not modelled.',
    }),
  );
}
