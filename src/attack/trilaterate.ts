/**
 * What the answers leak (an OR-only search: it uses NEAR / not near, not the
 * three per-grid results the protocol gives): a friend who may ask "are we near?" as often as she
 * likes, from positions she chooses, narrows a stationary friend down.
 *
 * Model. Alice (the asker) knows only that Bob is somewhere on the map. Her
 * knowledge is a set of CANDIDATE triangles of the three grids' triangular
 * lattice (grid/hex.ts): every point of one triangle gets the same answer to
 * every question, so a triangle is the finest region answers can ever reach.
 * A question asked from a point p is answered NEAR exactly when p's cell
 * equals Bob's cell in at least one of the grids in play — for a candidate
 * triangle that is decided from the two triples of cells, with no PET.
 *
 * Strategy (greedy halving). Ask from the centroid of the triangle that best
 * splits the remaining candidates into NEAR and NOT NEAR, keep the candidates
 * consistent with the answer, and stop when one candidate is left or no
 * question splits them. The estimate is the centroid of what is left.
 *
 * The answers themselves come from whatever oracle is passed in: in exhibit 05
 * each one is three real private equality tests on P-256.
 */
import { GRIDS, MAP, sameCell, trianglesIn, type GridIndex, type Pt, type Triangle } from '../grid/hex';

export const MAP_TRIANGLES: readonly Triangle[] = trianglesIn(MAP);

/** Would a question from triangle `from` be answered NEAR if Bob were in triangle `bob`? */
export const nearTriangles = (grids: readonly GridIndex[], from: Triangle, bob: Triangle): boolean =>
  grids.some((k) => sameCell(from.cells[k], bob.cells[k]));

export interface Step { readonly at: Pt; readonly near: boolean; readonly candidatesAfter: number }

export class Narrower {
  private candidates: Triangle[];
  readonly steps: Step[] = [];
  constructor(readonly grids: readonly GridIndex[] = GRIDS, readonly universe: readonly Triangle[] = MAP_TRIANGLES) {
    this.candidates = [...universe];
  }
  get remaining(): readonly Triangle[] {
    return this.candidates;
  }
  /** The next question: the triangle whose question splits the candidates most evenly, or null when none splits them. */
  next(): Triangle | null {
    let best: Triangle | null = null;
    let bestScore = 0;
    for (const q of this.universe) {
      let yes = 0;
      for (const c of this.candidates) if (nearTriangles(this.grids, q, c)) yes++;
      const score = Math.min(yes, this.candidates.length - yes);
      if (score > bestScore) {
        bestScore = score;
        best = q;
      }
    }
    return best;
  }
  record(q: Triangle, near: boolean): void {
    this.candidates = this.candidates.filter((c) => nearTriangles(this.grids, q, c) === near);
    this.steps.push({ at: q.centroid, near, candidatesAfter: this.candidates.length });
  }
  /** The centroid of the candidates left (the mean of their centroids; all triangles have equal area). */
  estimate(): Pt | null {
    if (this.candidates.length === 0) return null;
    const x = this.candidates.reduce((a, c) => a + c.centroid.x, 0) / this.candidates.length;
    const y = this.candidates.reduce((a, c) => a + c.centroid.y, 0) / this.candidates.length;
    return { x, y };
  }
}

/** Area of one triangle of side s = 1: √3/4. */
export const TRIANGLE_AREA = Math.sqrt(3) / 4;

export interface AttackResult {
  readonly steps: readonly Step[];
  readonly remaining: readonly Triangle[];
  readonly estimate: Pt | null;
  readonly questions: number;
}

/** Run the narrowing against an oracle until it stops or `budget` questions are used. */
export async function narrow(oracle: (at: Pt) => Promise<boolean>, grids: readonly GridIndex[] = GRIDS, budget = 64, onStep?: (n: Narrower) => void | Promise<void>): Promise<AttackResult> {
  const n = new Narrower(grids);
  while (n.steps.length < budget && n.remaining.length > 1) {
    const q = n.next();
    if (!q) break;
    n.record(q, await oracle(q.centroid));
    if (onStep) await onStep(n);
  }
  return { steps: n.steps, remaining: n.remaining, estimate: n.estimate(), questions: n.steps.length };
}
