import { keygen } from '../elgamal/exp';
import { CELL_RANGE, CELL_REFUSED, encodeCell, type Cell } from '../grid/hex';
import { decodePoint, encodePoint, PointError, webRandom } from '../group/ec';
import { aliceDecide, aliceQuery, bobFakeEqual, bobRespond, describeResult, IdentityComponentError, S_ZERO_REFUSED, type PetQuery } from '../pet/protocol';
import { recoverUnblinded } from '../pet/unblinded';
import { cellText, retireOnChange, shortHex } from './common';
import { brokenBadge, control, h, numberInput, panelIntro, rawData, readNumber, select, selectWrap, threatModel, verdict } from './dom';

type Mode = 'honest' | 'unblinded' | 'fake-equal' | 'zero';
const MODES: [Mode, string][] = [
  ['honest', 'Honest Bob: random s ≠ 0 (the protocol)'],
  ['unblinded', 'BROKEN — Bob forgets to blind: s = 1'],
  ['fake-equal', 'BROKEN — a lying Bob sends (g^u, h^u)'],
  ['zero', 'BROKEN — Bob picks s = 0'],
];

function cellInput(prefix: string, who: string, c: Cell) {
  const q = numberInput(`${prefix}-q`, String(c.q), 4);
  const r = numberInput(`${prefix}-r`, String(c.r), 4);
  return {
    q, r,
    wrap: h('div', { class: 'pos-input', role: 'group', 'aria-label': `${who}’s cell of grid 1` },
      h('span', { class: 'control-label' }, `${who}’s cell of grid 1`),
      h('div', { class: 'input-row' }, h('label', { for: `${prefix}-q` }, 'q'), q, h('label', { for: `${prefix}-r` }, 'r'), r)),
    read: (): Cell | null => {
      const vq = readNumber(q, -CELL_RANGE, CELL_RANGE - 1, true);
      const vr = readNumber(r, -CELL_RANGE, CELL_RANGE - 1, true);
      return vq === null || vr === null ? null : { q: vq, r: vr };
    },
  };
}

const flipOne = (hex: string): string => hex.slice(0, 100) + (parseInt(hex[100], 16) ^ 1).toString(16) + hex.slice(101);

export function renderPetPanel(root: HTMLElement): void {
  const alice = cellInput('pt-alice', 'Alice', { q: 2, r: 1 });
  const bob = cellInput('pt-bob', 'Bob', { q: 2, r: 1 });
  const mode = select('pt-mode', MODES, 'honest');
  const tamper = h('input', { type: 'checkbox', id: 'pt-tamper' }) as HTMLInputElement;
  const run = h('button', { type: 'button', class: 'btn btn-primary', id: 'pt-run' }, 'Run the test');
  const out = h('div', { id: 'pt-out', class: 'output', 'aria-live': 'polite' });
  const retire = retireOnChange([alice.q, alice.r, bob.q, bob.r, mode, tamper], out, 'Run the test');

  function render(): void {
    const ca = alice.read();
    const cb = bob.read();
    if (!ca || !cb) {
      out.replaceChildren(verdict('fail', CELL_REFUSED));
      out.querySelector('.verdict')?.setAttribute('data-verdict', 'refused-cell');
      return;
    }
    const m = mode.value as Mode;
    const a = encodeCell(0, ca);
    const b = encodeCell(0, cb);
    const key = keygen();
    const { query, r } = aliceQuery(key, a);
    const sent: PetQuery = tamper.checked ? { ...query, c: { ...query.c, c2: flipOne(query.c.c2) } } : query;
    const steps: HTMLElement[] = [
      h('li', { class: 'step' }, h('p', { class: 'step-head' }, h('strong', {}, '1. Alice makes a key.'), ' A random x; her public key is h = g^x, a point on P-256.'),
        h('p', {}, 'h = ', h('code', { 'data-field': 'pk' }, shortHex(encodePoint(key.h))))),
      h('li', { class: 'step' }, h('p', { class: 'step-head' }, h('strong', {}, '2. Alice encrypts her cell.'), ` Her cell ${cellText(ca)} becomes the number a = ${a} (the stated encoding); she sends c = (g^r, g^a·h^r).`),
        h('p', {}, 'c1 = ', h('code', {}, shortHex(sent.c.c1)), ', c2 = ', h('code', {}, shortHex(sent.c.c2))),
        tamper.checked ? brokenBadge('In transit one hex digit of c2 was flipped.') : null),
    ];
    const data: Record<string, unknown> = { mode: m, tampered: tamper.checked, aliceCell: ca, bobCell: cb, a: a.toString(), b: b.toString(), x: key.x.toString(16), h: encodePoint(key.h), r: r.toString(16), query: sent };
    let outcome: HTMLElement;
    let tag: string;
    try {
      const { reply, trace } = m === 'fake-equal' ? bobFakeEqual(sent) : bobRespond(sent, b, webRandom, m === 'honest' ? 'random' : m === 'unblinded' ? 1n : 0n);
      Object.assign(data, { reply, s: trace.s.toString(16), t: trace.t.toString(16) });
      steps.push(h('li', { class: 'step' }, h('p', { class: 'step-head' }, h('strong', {}, '3. Bob checks and replies.'), ' Both points of c and the key are valid P-256 points ✓. ',
        m === 'fake-equal' ? 'He ignores them and sends (g^u, h^u) — an encryption of 0.' : `With his cell b = ${b}, a secret s${m === 'unblinded' ? ' = 1' : ''} and a fresh t he sends c′ = (c1^s·g^t, (c2·g^−b)^s·h^t) = Enc(s·(a − b)).`),
        h('p', {}, 'c1′ = ', h('code', {}, shortHex(reply.c1)), ', c2′ = ', h('code', {}, shortHex(reply.c2)))));
      const d = aliceDecide(key, reply);
      data.result = describeResult(d.m);
      steps.push(h('li', { class: 'step' }, h('p', { class: 'step-head' }, h('strong', {}, '4. Alice decrypts.'), ' m = c2′ / (c1′)^x = g^{s(a − b)}. She asks one question of it: is m the identity?'),
        h('p', {}, 'm = ', h('code', { 'data-field': 'result' }, d.equal ? 'the identity' : shortHex(describeResult(d.m))), d.equal ? ' → EQUAL' : ' → not equal')));
      const cellsEqual = a === b;
      if (m === 'unblinded' && !d.equal) {
        const rec = recoverUnblinded(0, a, decodePoint(describeResult(d.m)));
        data.recovered = rec.cell;
        data.tried = rec.tried;
        outcome = rec.cell
          ? verdict('alarm', `BOB’S CELL RECOVERED — with s = 1 Alice decrypts g^(a−b), computes g^b and walks the ${rec.tried.toLocaleString('en-US')} encodings up to it: Bob is in ${cellText(rec.cell)}.`)
          : verdict('fail', 'NOT RECOVERED.');
        tag = rec.cell ? 'unblinded-recovered' : 'unblinded-not-recovered';
      } else if (m === 'fake-equal') {
        outcome = cellsEqual ? verdict('alarm', 'ALICE READS EQUAL — but only because the cells happen to match; a lying Bob gets EQUAL either way.') : verdict('alarm', 'ALICE READS EQUAL — BUT THE CELLS DIFFER. Every check passed: nothing in this protocol proves Bob computed his reply from a cell.');
        tag = 'fake-equal';
      } else {
        const good = d.equal === cellsEqual;
        outcome = good ? verdict('pass', d.equal ? 'EQUAL — the decryption is the identity. Alice learned that the cells match; under DDH with both sides semi-honest, Bob learned no plaintext information about Alice’s cell.' : 'NOT EQUAL — the decryption is a point other than the identity, within 2⁻¹²⁸ of uniform. Alice learned that the cells differ, and no plaintext information about Bob’s cell.') : verdict('fail', 'THE TEST GAVE THE WRONG ANSWER.');
        tag = good ? (d.equal ? 'equal' : 'not-equal') : 'wrong';
      }
    } catch (e) {
      const message = e instanceof PointError || e instanceof IdentityComponentError || (e instanceof RangeError && e.message === S_ZERO_REFUSED) ? e.message : `REFUSED — ${(e as Error).message}`;
      steps.push(h('li', { class: 'step' }, h('p', { class: 'step-head' }, h('strong', {}, '3. Bob checks — and stops.'), ` ${message}`)));
      outcome = verdict('fail', message);
      tag = e instanceof PointError ? 'refused-point' : e instanceof IdentityComponentError ? 'refused-identity' : 'refused-s-zero';
      data.refused = message;
    }
    out.replaceChildren(
      m !== 'honest' ? brokenBadge('Broken mode: this is not the protocol. It shows what the protocol’s rule prevents.') : '',
      h('ol', { class: 'steps', id: 'pt-steps', 'aria-label': 'The test, step by step' }, ...steps),
      outcome,
      rawData('pt-raw', 'This run as data (Alice’s and Bob’s secrets too, because this page plays both)', data),
    );
    out.querySelector('.verdict')?.setAttribute('data-verdict', tag);
    retire.mark();
  }
  run.addEventListener('click', render);

  root.replaceChildren(
    panelIntro(
      'The private equality test',
      'One grid, one question: is Alice’s cell the same as Bob’s? Alice encrypts her cell with ElGamal “in the exponent”. Bob cannot read it, but the encryption lets him subtract his own cell inside the ciphertext and multiply the difference by a random number s that only he knows. Alice decrypts: if the cells match she gets the identity element (the curve’s “zero”), and otherwise a random point that tells her nothing about Bob’s cell.',
      'This is Lipmaa’s homomorphic private equality test (ASIACRYPT 2003) in the two-message form Narayanan et al. use. No discrete logarithm is ever taken: Alice only checks whether the result is the identity. Try the broken modes to see why each rule is there.',
    ),
    h('fieldset', { class: 'controls' }, h('legend', {}, 'The two cells and Bob’s behaviour'),
      alice.wrap, bob.wrap,
      h('p', { class: 'help' }, `Cell coordinates are whole numbers from ${-CELL_RANGE} to ${CELL_RANGE - 1}.`),
      control('pt-mode', 'How Bob replies', selectWrap(mode), 'The first is the protocol; the others are deliberately broken to show what each rule prevents.'),
      h('div', { class: 'check-control' }, tamper, h('label', { for: 'pt-tamper' }, 'Flip one hex digit of Alice’s ciphertext in transit')),
      h('div', { class: 'action-row' }, run)),
    out,
    threatModel({
      attacker: 'Honest mode: nobody. Broken modes: Bob, who skips the blinding or lies; or the network, which flips a digit.',
      access: 'Bob sees Alice’s public key and ciphertext; Alice sees Bob’s reply and holds her private key.',
      trusted: 'DDH on P-256; a random s that is never 0; strict point parsing at both ends; an authenticated channel.',
      success: 'Alice learns Bob’s cell, or reads EQUAL when the cells differ, or anyone learns Alice’s cell.',
      notShown: 'Malicious security. Stopping a lying Bob needs a proof that his reply was computed from a cell; this page names that and does not build it.',
    }),
  );
  render();
}
