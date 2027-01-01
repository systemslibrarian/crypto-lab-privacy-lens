/**
 * The worked program and the control, written once in TypeScript so the unit
 * tests and the shared fixtures run exactly what python/solutions/*.py do
 * (same triangle order, same greedy choice, same tie-breaking).
 */
import { Narrower } from '../attack/trilaterate';
import { PATCH_MIDDLE, type GridIndex } from '../grid/hex';

type Rules = { grids: GridIndex[]; budget: number };
type Oracle = { rules(): Promise<unknown>; ask(point: [number, number]): Promise<unknown> };

/** Greedy halving over the triangles of the map; answer the centroid of what is left. */
export async function worked(oracle: Oracle): Promise<{ x: number; y: number }> {
  const rules = (await oracle.rules()) as Rules;
  const n = new Narrower(rules.grids);
  while (n.steps.length < rules.budget && n.remaining.length > 1) {
    const q = n.next();
    if (!q) break;
    const v = (await oracle.ask([q.centroid.x, q.centroid.y])) as { near: boolean };
    n.record(q, v.near);
  }
  const e = n.estimate()!;
  return { x: e.x, y: e.y };
}

/** Control: one question from the middle of the patch, then answer the middle of the patch. */
export async function control(oracle: Oracle): Promise<{ x: number; y: number }> {
  await oracle.ask([PATCH_MIDDLE.x, PATCH_MIDDLE.y]);
  return { x: PATCH_MIDDLE.x, y: PATCH_MIDDLE.y };
}
