/**
 * Proximity testing = one private equality test per grid (Narayanan et al.,
 * §3): Alice's cell in grid k against Bob's cell in grid k, each encoded by
 * grid/hex.ts's canonical encoding. Alice learns, per grid, EQUAL or not —
 * the paper's functionality reveals those per-grid results — and "near"
 * is their OR. Alice's OUTPUT is the three per-grid results, not just the OR
 * (review L1, 2027-01-01): a view that shows only NEAR / not near is an
 * OR-only abstraction. Under DDH, with both parties semi-honest, Bob learns no
 * plaintext information about Alice's cells (review L2).
 *
 * Every run here is real: a fresh ElGamal key pair for Alice, a real
 * ciphertext on P-256 per grid, a real blinded reply from Bob.
 */
import { keygen, type WireCiphertext } from '../elgamal/exp';
import { assertInMap, cellOf, encodeCell, sameCell, GRIDS, type Cell, type GridIndex, type Pt } from '../grid/hex';
import { encodePoint, webRandom, type RandomBytes } from '../group/ec';
import { aliceDecide, aliceQuery, bobFakeEqual, bobRespond, describeResult, type PetQuery } from './protocol';

/** How Bob behaves. 'honest' is the protocol and the default; the others exist for exhibit 03's broken modes. */
export type BobMode = 'honest' | 'unblinded' | 'fake-equal';

export interface GridTest {
  readonly grid: GridIndex;
  readonly aliceCell: Cell;
  readonly bobCell: Cell;
  readonly query: PetQuery;
  readonly reply: WireCiphertext;
  /** What Alice decrypted: 'identity' or the point's hex. */
  readonly result: string;
  /** Alice's verdict, from decryption. */
  readonly equal: boolean;
  /** Bob's secret blinding, shown because this page plays both parties. */
  readonly s: string;
  readonly t: string;
  /** The ground truth the page checks the PET against (never used to decide). */
  readonly cellsEqual: boolean;
}

export interface ProximityRun {
  readonly alice: Pt;
  readonly bob: Pt;
  readonly aliceKey: { readonly x: string; readonly h: string };
  readonly tests: readonly GridTest[];
  /** NEAR = some grid's PET decrypted to the identity. */
  readonly near: boolean;
}

export function proximity(alice: Pt, bob: Pt, grids: readonly GridIndex[] = GRIDS, random: RandomBytes = webRandom, bobMode: BobMode = 'honest'): ProximityRun {
  assertInMap(alice);
  assertInMap(bob);
  const key = keygen(random);
  const tests = grids.map((k): GridTest => {
    // [extension] point: location tags (NDSS 2011 §4) would replace these cells with sets of
    // ephemeral signals observed in the environment, compared by a threshold test — not built here.
    const aliceCell = cellOf(k, alice);
    const bobCell = cellOf(k, bob);
    const { query } = aliceQuery(key, encodeCell(k, aliceCell), random);
    // Bob sees the query's strings and his own cell — nothing of Alice's.
    const b = encodeCell(k, bobCell);
    const { reply, trace } = bobMode === 'fake-equal' ? bobFakeEqual(query, random) : bobRespond(query, b, random, bobMode === 'unblinded' ? 1n : 'random');
    const { equal, m } = aliceDecide(key, reply);
    return { grid: k, aliceCell, bobCell, query, reply, result: describeResult(m), equal, s: trace.s.toString(16), t: trace.t.toString(16), cellsEqual: sameCell(aliceCell, bobCell) };
  });
  return { alice, bob, aliceKey: { x: key.x.toString(16), h: encodePoint(key.h) }, tests, near: tests.some((t) => t.equal) };
}
