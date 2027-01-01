import { describe, expect, it } from 'vitest';
import { ASK_MESSAGE, BUDGET, BUDGET_MESSAGE, CLOSED_MESSAGE, FIRST_MESSAGE, GAME_BYTES, RETURN_MESSAGE, WIN_RADIUS, bobOf, createFindGame, type ExerciseId } from './find-game';
import { control, worked } from './strategies';
import { MAP_TRIANGLES, Narrower, nearTriangles } from '../attack/trilaterate';
import { cellOf, centerOf, dist, MAP, PATCH, PATCH_MIDDLE, sameCell, SQRT3, type GridIndex } from '../grid/hex';

const fixed = (seed: number) => ({ randomBytes: (n: number) => Uint8Array.from({ length: n }, (_, i) => (seed * 73 + i * 41 + ((seed * i) % 7)) & 255) });
async function play(id: ExerciseId, strategy: typeof worked, seed: number) {
  const game = await createFindGame(id, fixed(seed));
  const answer = await strategy(game.oracles as never);
  return { answer, outcome: await game.finish(answer), bob: bobOf(fixed(seed).randomBytes(GAME_BYTES)) };
}
const PATCH_TRIANGLES = MAP_TRIANGLES.filter((t) => PATCH.some((c) => sameCell(cellOf(0, t.centroid), c)));

describe('The find-Bob Challenge', () => {
  it('three-grids: the worked narrowing pins every one of the 150 patch triangles within the budget, and its centroid is within 0.6', () => {
    expect(PATCH_TRIANGLES).toHaveLength(150);
    let most = 0;
    for (const bob of PATCH_TRIANGLES) {
      const n = new Narrower([0, 1, 2]);
      while (n.remaining.length > 1) {
        const q = n.next()!;
        n.record(q, nearTriangles([0, 1, 2], q, bob));
      }
      expect(n.remaining).toEqual([bob]);
      most = Math.max(most, n.steps.length);
      for (const v of bob.vertices) expect(dist(n.estimate()!, v)).toBeLessThan(WIN_RADIUS);
    }
    expect(most).toBeLessThanOrEqual(BUDGET);
    // centroid-to-corner distance of a unit equilateral triangle: 1/√3
    expect(1 / SQRT3).toBeLessThan(WIN_RADIUS);
  }, 60_000); // measured ~7 s: 150 full narrowings

  it('the worked program wins exactly as predicted: three-grids every game, one-grid exactly when Bob is within 0.6 of his cell’s centre', async () => {
    for (const seed of [1, 2, 3]) {
      const three = await play('three-grids', worked, seed);
      expect(three.outcome.won, `seed ${seed}`).toBe(true);
      const one = await play('one-grid', worked, seed);
      const centre = centerOf(0, cellOf(0, one.bob));
      expect(dist(one.answer, centre)).toBeLessThan(1e-9);
      expect(one.outcome.won).toBe(dist(centre, one.bob) <= WIN_RADIUS);
    }
  }, 60_000);

  it('the control — one question, then the middle of the patch — wins only when Bob is within 0.6 of that point', async () => {
    for (const id of ['three-grids', 'one-grid'] as ExerciseId[]) for (const seed of [4, 5]) {
      const r = await play(id, control, seed);
      expect(r.answer).toEqual({ x: PATCH_MIDDLE.x, y: PATCH_MIDDLE.y });
      expect(r.outcome.won).toBe(dist(PATCH_MIDDLE, r.bob) <= WIN_RADIUS);
    }
  });

  it('the scorer: an answer within 0.6 of Bob wins, just outside loses', async () => {
    for (const seed of [7, 8, 9]) {
      const bob = bobOf(fixed(seed).randomBytes(GAME_BYTES));
      for (const [dx, wins] of [[0, true], [0.599, true], [-0.599, true], [0.601, false], [1.2, false]] as const) {
        const g = await createFindGame('three-grids', fixed(seed));
        await g.oracles.ask([0, 0]);
        const out = await g.finish({ x: bob.x + dx, y: bob.y });
        expect(out.won, `seed ${seed} dx ${dx}`).toBe(wins);
      }
    }
  });

  it('the one-grid prediction 0.24π/√3 ≈ 0.4353 agrees with a quadrature of the hexagon', () => {
    const exact = (0.24 * Math.PI) / SQRT3;
    expect(exact).toBeCloseTo(0.435312, 6);
    // Count a fine lattice of points inside the unit hexagon and those within 0.6 of its centre.
    let inside = 0, within = 0;
    const h = 0.002;
    for (let x = -1 + h / 2; x < 1; x += h) for (let y = -1 + h / 2; y < 1; y += h) {
      if (!sameCell(cellOf(0, { x, y }), { q: 0, r: 0 })) continue;
      inside++;
      if (Math.hypot(x, y) <= WIN_RADIUS) within++;
    }
    expect(within / inside).toBeCloseTo(exact, 3);
    expect(exact / 25).toBeCloseTo(0.017412, 6);
  });

  it('Bob is drawn from 16 bytes, always inside the patch cell the first word names', () => {
    expect(GAME_BYTES).toBe(16);
    expect(bobOf(new Uint8Array(16))).toEqual(centerOf(0, PATCH[0]));
    for (let seed = 0; seed < 300; seed++) {
      const bytes = fixed(seed).randomBytes(16);
      const w0 = ((bytes[0] << 24) >>> 0) + (bytes[1] << 16) + (bytes[2] << 8) + bytes[3];
      const bob = bobOf(bytes);
      expect(cellOf(0, bob)).toEqual(PATCH[Math.floor((w0 * 25) / 2 ** 32)]);
    }
  });

  it('fails closed: a bad position, a position off the map, too many questions, an answer first, a malformed answer, sticky failure', async () => {
    for (const bad of [[1], 'x', [Number.NaN, 0], [MAP.x1 + 1, 0], [0, MAP.y0 - 0.5], { x: 1, y: 1 }, [1, 2, 3], ['1', 2]]) {
      const g = await createFindGame('three-grids', fixed(1));
      await expect(g.oracles.ask(bad as never)).rejects.toThrow(ASK_MESSAGE);
      await expect(g.oracles.ask([0, 0])).rejects.toThrow(ASK_MESSAGE);
    }
    const spent = await createFindGame('one-grid', fixed(1));
    for (let i = 0; i < BUDGET; i++) await spent.oracles.ask([0, 0]);
    await expect(spent.oracles.ask([0, 0])).rejects.toThrow(BUDGET_MESSAGE);
    await expect(spent.finish({ x: 0, y: 0 })).rejects.toThrow(BUDGET_MESSAGE);
    const early = await createFindGame('one-grid', fixed(1));
    await early.oracles.rules([] as never);
    await expect(early.finish({ x: 0, y: 0 })).rejects.toThrow(FIRST_MESSAGE);
    for (const bad of [{ x: 1 }, { x: 1, y: '2' }, { x: 1, y: 2, z: 3 }, { x: Number.NaN, y: 0 }, [1, 2], null, 5]) {
      const g = await createFindGame('one-grid', fixed(1));
      await g.oracles.ask([0, 0]);
      await expect(g.finish(bad as never)).rejects.toThrow(RETURN_MESSAGE);
    }
    const done = await createFindGame('one-grid', fixed(1));
    await done.oracles.ask([0, 0]);
    await done.finish({ x: 0, y: 0 });
    await expect(done.oracles.ask([0, 0])).rejects.toThrow(CLOSED_MESSAGE);
  }, 60_000);

  it('rules() is free and names the grids in play; each answer is one bit with the questions left', async () => {
    const g = await createFindGame('one-grid', fixed(2));
    expect(await g.oracles.rules([] as never)).toMatchObject({ grids: [0], budget: BUDGET, winRadius: WIN_RADIUS });
    expect(await g.oracles.rules(undefined as never)).toMatchObject({ grids: [0] });
    const v = (await g.oracles.ask([1, 1])) as Record<string, unknown>;
    expect(Object.keys(v).sort()).toEqual(['asksLeft', 'near']);
    expect(v.asksLeft).toBe(BUDGET - 1);
    expect((await (await createFindGame('three-grids', fixed(2))).oracles.rules([] as never) as { grids: GridIndex[] }).grids).toEqual([0, 1, 2]);
  });

  it('each answer is the OR of real PETs: NEAR exactly when Alice shares a cell with Bob in a grid in play', async () => {
    const bob = bobOf(fixed(6).randomBytes(GAME_BYTES));
    for (const id of ['three-grids', 'one-grid'] as ExerciseId[]) {
      const g = await createFindGame(id, fixed(6));
      const grids: GridIndex[] = id === 'one-grid' ? [0] : [0, 1, 2];
      for (const at of [bob, { x: bob.x + 0.5, y: bob.y }, { x: bob.x, y: bob.y + 1.1 }, { x: bob.x - 1.7, y: bob.y }, { x: MAP.x0, y: MAP.y0 }]) {
        const truth = grids.some((k) => sameCell(cellOf(k, at), cellOf(k, bob)));
        expect(((await g.oracles.ask([at.x, at.y])) as { near: boolean }).near).toBe(truth);
      }
    }
  });

  it('draws exactly 16 random bytes per game and refuses a bad random source', async () => {
    let calls = 0;
    await createFindGame('one-grid', { randomBytes: (n) => { calls++; expect(n).toBe(GAME_BYTES); return new Uint8Array(n); } });
    expect(calls).toBe(1);
    await expect(createFindGame('one-grid', { randomBytes: () => new Uint8Array(3) })).rejects.toThrow('invalid byte string');
  });
});
