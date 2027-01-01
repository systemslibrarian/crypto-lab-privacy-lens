/**
 * The Challenge: find Bob. You run Alice's side of private proximity testing.
 *
 * Bob stands still at a secret point in the 25-cell patch of Grid 1 (PATCH in
 * grid/hex.ts): a cell drawn uniformly, then a point drawn uniformly inside it.
 * oracle.ask(x, y) puts Alice at (x, y) and runs REAL private equality tests
 * on P-256 — one per grid in play — and answers only whether any of them
 * decrypted to the identity: NEAR or not near. One bit per question.
 * oracle.rules() is free and says which grids are in play and the budget.
 * Return {"x": .., "y": ..}; you win when it is within WIN_RADIUS = 0.6 of Bob.
 *
 * Exact best success (derivations in docs/attack-challenge.md):
 *   three-grids  1:  the answers can pin Bob to one triangle of side 1, and a
 *                    triangle's centroid is within 1/√3 ≈ 0.577 < 0.6 of every
 *                    point of it (the worked program needs at most 39 questions
 *                    for any of the 150 triangles of the patch; budget 48);
 *   one-grid     0.24π/√3 ≈ 0.4353: one grid pins Bob only to his hexagon, in
 *                    which he is uniform; the best answer is its centre, and the
 *                    disc of radius 0.6 there lies inside the hexagon (0.6 < δ),
 *                    so success = π·0.6² / ((3√3/2)·1²).
 * The control (one question, then the middle of the patch): 0.24π/(25√3) ≈ 0.0174.
 */
import type { StudentGame, StudentQuery, WireValue } from 'crypto-lab-hidden-bit/experiments';
import { cornersOf, centerOf, dist, inMap, MAP, PATCH, POSITION_REFUSED, type GridIndex, type Pt } from '../grid/hex';
import { proximity } from '../pet/proximity';
import { webRandom } from '../group/ec';

export const EXERCISES = {
  'three-grids': { grids: [0, 1, 2] as GridIndex[], label: 'Three offset hexagonal grids (the paper’s construction)' },
  'one-grid': { grids: [0] as GridIndex[], label: 'One hexagonal grid' },
} as const satisfies Record<string, { grids: GridIndex[]; label: string }>;
export type ExerciseId = keyof typeof EXERCISES;
export const BUDGET = 48;
export const WIN_RADIUS = 0.6;
export const GAME_BYTES = 16;

export interface GamePlatform {
  randomBytes(length: number): Uint8Array;
}
const webPlatform: GamePlatform = { randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)) };

export const ASK_MESSAGE = `ask takes two numbers, x and y: oracle.ask(x, y). ${POSITION_REFUSED}`;
export const BUDGET_MESSAGE = `No questions left: each game allows ${BUDGET}.`;
export const RETURN_MESSAGE = 'Return {"x": <a number>, "y": <a number>}: your estimate of Bob’s position.';
export const FIRST_MESSAGE = 'Ask at least one question first: call oracle.ask(x, y).';
export const CLOSED_MESSAGE = 'This game is already closed.';

export interface FindAnswer { readonly x: number; readonly y: number }

const u32 = (b: Uint8Array, i: number): number => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];

/**
 * Bob's position from 16 bytes, four big-endian 32-bit words w0..w3:
 * cell = PATCH[floor(w0·25/2^32)], triangle i = floor(w1·6/2^32) of the six
 * (centre, corner i, corner i+1), u = w2/2^32, v = w3/2^32 folded into that
 * triangle (if u + v > 1 use 1 − u, 1 − v). Uniform in the cell.
 */
export function bobOf(bytes: Uint8Array): Pt {
  const cell = PATCH[Math.floor((u32(bytes, 0) * 25) / 2 ** 32)];
  const i = Math.floor((u32(bytes, 4) * 6) / 2 ** 32);
  let u = u32(bytes, 8) / 2 ** 32;
  let v = u32(bytes, 12) / 2 ** 32;
  if (u + v > 1) {
    u = 1 - u;
    v = 1 - v;
  }
  const c = centerOf(0, cell);
  const corners = cornersOf(0, cell);
  const a = corners[i];
  const b = corners[(i + 1) % 6];
  return { x: c.x + u * (a.x - c.x) + v * (b.x - c.x), y: c.y + u * (a.y - c.y) + v * (b.y - c.y) };
}

const isPoint = (v: unknown): v is [number, number] =>
  Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n)) && inMap({ x: v[0], y: v[1] });

export function rulesOf(id: ExerciseId): Record<string, WireValue> {
  return { grids: [...EXERCISES[id].grids], budget: BUDGET, winRadius: WIN_RADIUS, map: [MAP.x0, MAP.x1, MAP.y0, MAP.y1], patch: PATCH.map((c) => [c.q, c.r]) };
}

export async function createFindGame(id: ExerciseId, platform: GamePlatform = webPlatform): Promise<StudentGame<FindAnswer>> {
  const ex = EXERCISES[id];
  if (!ex) throw new TypeError('Unknown construction.');
  const bytes = platform.randomBytes(GAME_BYTES);
  if (!(bytes instanceof Uint8Array) || bytes.length !== GAME_BYTES) throw new Error('Random source returned an invalid byte string.');
  const bob = bobOf(bytes);
  const transcript: StudentQuery[] = [];
  let asked = 0;
  let nears = 0;
  let closed = false;
  let failure: Error | undefined;
  const fail = (cause: unknown): never => {
    failure ??= cause instanceof Error ? cause : new Error('The oracle failed.');
    throw failure;
  };
  const checkOpen = (): void => {
    if (failure) throw failure;
    if (closed) throw new Error(CLOSED_MESSAGE);
  };
  const parseResult = (raw: unknown): FindAnswer => {
    checkOpen();
    if (asked === 0) return fail(new Error(FIRST_MESSAGE));
    const o = typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : undefined;
    const ok = o !== undefined && Object.keys(o).length === 2 && typeof o.x === 'number' && typeof o.y === 'number' && Number.isFinite(o.x) && Number.isFinite(o.y);
    if (!ok) return fail(new TypeError(RETURN_MESSAGE));
    return { x: o.x as number, y: o.y as number };
  };
  return {
    oracles: Object.freeze({
      rules: async () => {
        checkOpen();
        return rulesOf(id);
      },
      ask: async (argument: unknown) => {
        checkOpen();
        let at: Pt;
        try {
          if (!isPoint(argument)) throw new TypeError(ASK_MESSAGE);
          if (asked >= BUDGET) throw new RangeError(BUDGET_MESSAGE);
          at = { x: argument[0], y: argument[1] };
          asked++;
        } catch (error) {
          return fail(error);
        }
        // One real PET per grid in play; the answer is whether any decrypted to the identity.
        const near = proximity(at, bob, ex.grids, webRandom).near;
        checkOpen();
        if (near) nears++;
        transcript.push({ method: 'ask', input: `(${at.x.toFixed(3)}, ${at.y.toFixed(3)})`, output: near ? 'NEAR' : 'not near' });
        return { near, asksLeft: BUDGET - asked } as unknown as WireValue;
      },
    }),
    parseResult,
    finish: async (answer: FindAnswer) => {
      const a = parseResult(answer);
      closed = true;
      const error = dist(a, bob);
      const won = error <= WIN_RADIUS;
      return {
        won,
        title: won ? 'Found: within 0.6 of Bob' : 'Not found',
        detail: `Bob was at (${bob.x.toFixed(3)}, ${bob.y.toFixed(3)}); your answer was ${error.toFixed(3)} away, after ${asked} question${asked === 1 ? '' : 's'}.`,
        queries: transcript.map((q) => ({ ...q })),
        record: { construction: id, questions: asked, near: nears, error: Number(error.toFixed(6)) },
      };
    },
    dispose: () => {
      closed = true;
    },
  };
}
