/**
 * BROKEN MODE (exhibit 03 only, never the default): Bob forgets to blind, s = 1.
 *
 * Then Alice decrypts g^{a−b} instead of a random element. Taking a discrete
 * logarithm on P-256 is infeasible in general — but here b is a CELL, and the
 * encoding has only 16,384 values per grid. Alice computes g^b = g^a / g^{a−b}
 * and walks g^m for every encoding m of that grid, one point addition per step,
 * until it matches. The random s is what makes the reply useless for this.
 */
import { add, equal, gPow, sub, G, type Point } from '../group/ec';
import { CELL_RANGE, type Cell, type GridIndex } from '../grid/hex';

export interface Recovery { readonly cell: Cell | null; readonly tried: number }

export function recoverUnblinded(k: GridIndex, a: bigint, m: Point): Recovery {
  const target = sub(gPow(a), m); // = g^b when s = 1
  const first = 16384 * k;
  let P = gPow(BigInt(first));
  for (let i = 0; i < 16384; i++) {
    if (equal(P, target)) return { cell: { q: Math.floor(i / 128) - CELL_RANGE, r: (i % 128) - CELL_RANGE }, tried: i + 1 };
    P = add(P, G);
  }
  return { cell: null, tried: 16384 };
}
