/**
 * Shared browser/Python fixtures: real games the page played (real PETs on
 * P-256 for every answer) with the questions the worked program and the control
 * asked, the answers they got, what they returned and whether they won; plus
 * cell and Bob-draw vectors. The Python kit replays the answers through its own
 * programs and must ask the same questions and return the same answers, and its
 * geometry must put the same points in the same cells.
 * Regenerate with WRITE_FIXTURES=1 npx vitest run src/challenge/fixtures.test.ts.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { EXERCISES, GAME_BYTES, bobOf, createFindGame, type ExerciseId } from './find-game';
import { control, worked } from './strategies';
import { cellOf, GRIDS, MAP } from '../grid/hex';
import { seeded, seededBytes } from '../testing/seeded';

const FILE = resolve('python/fixtures/cases.json');
const hex = (b: Uint8Array): string => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');

async function record(id: ExerciseId, strategy: typeof worked, bytes: Uint8Array) {
  const game = await createFindGame(id, { randomBytes: () => bytes });
  const asked: [number, number][] = [];
  const answers: boolean[] = [];
  let rules: unknown = null;
  const oracle = {
    rules: async () => (rules = await game.oracles.rules([] as never)),
    ask: async (p: [number, number]) => {
      asked.push(p);
      const v = (await game.oracles.ask(p as never)) as { near: boolean };
      answers.push(v.near);
      return v;
    },
  };
  const answer = await strategy(oracle);
  return { rules, asked, answers, answer, won: (await game.finish(answer)).won };
}

describe('shared browser/Python fixtures', () => {
  it('cases.json: real games, the questions each program asked, the PET answers, its answer and the outcome', async () => {
    const r = seeded(404);
    const cells = Array.from({ length: 200 }, () => {
      const p = { x: MAP.x0 + r() * (MAP.x1 - MAP.x0), y: MAP.y0 + r() * (MAP.y1 - MAP.y0) };
      return { x: p.x, y: p.y, cells: GRIDS.map((k) => { const c = cellOf(k, p); return [c.q, c.r]; }) };
    });
    const rb = seededBytes(405);
    const bobs = Array.from({ length: 50 }, () => {
      const b = rb(GAME_BYTES);
      const p = bobOf(b);
      return { bytes: hex(b), x: p.x, y: p.y };
    });
    if (process.env.WRITE_FIXTURES) {
      const cases = [];
      for (const id of Object.keys(EXERCISES) as ExerciseId[]) {
        for (const s of [1, 2]) {
          const bytes = Uint8Array.from({ length: GAME_BYTES }, (_, i) => (s * 101 + i * 29 + id.length * 7) & 255);
          cases.push({ exercise: id, bytes: hex(bytes), worked: await record(id, worked, bytes), control: await record(id, control, bytes) });
        }
      }
      writeFileSync(FILE, `${JSON.stringify({ cells, bobs, cases }, null, 1)}\n`);
    }
    const data = JSON.parse(readFileSync(FILE, 'utf8')) as { cells: typeof cells; bobs: typeof bobs; cases: { exercise: ExerciseId; bytes: string; worked: Awaited<ReturnType<typeof record>>; control: Awaited<ReturnType<typeof record>> }[] };
    expect(data.cells).toEqual(cells);
    expect(data.bobs).toEqual(bobs);
    expect(data.cases).toHaveLength(4);
    // Replaying the recorded answers through the same programs asks the same questions and gives the same answers.
    for (const c of data.cases) {
      for (const [strategy, rec] of [[worked, c.worked], [control, c.control]] as const) {
        let i = 0;
        const asked: [number, number][] = [];
        const replay = { rules: async () => rec.rules, ask: async (p: [number, number]) => { asked.push(p); return { near: rec.answers[i++] }; } };
        expect(await strategy(replay)).toEqual(rec.answer);
        expect(asked).toEqual(rec.asked);
      }
    }
    expect(data.cases.map((c) => c.worked.won).slice(0, 2)).toEqual([true, true]);
  }, 60_000);
});
