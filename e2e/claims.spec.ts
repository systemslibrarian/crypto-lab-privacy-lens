import { expect, test, type Page } from '@playwright/test';
import { boot } from './gate';
import { encode, inTriangle, nearestCell, type Pt } from './geo';
import * as ec from '../src/testing/p256ref';

/**
 * The claims suite (§4.1b): what the page SAYS, re-derived here by separate code.
 * Every exhibit publishes its evidence as JSON. This file recomputes every
 * ciphertext, reply and decryption on an independent BigInt P-256 (written from
 * FIPS 186-5, sharing no code with @noble/curves), recomputes every cell by a
 * brute-force nearest-centre search instead of the page's cube rounding, and
 * re-encodes cells with the stated encoding.
 */
async function raw<T>(page: Page, id: string): Promise<T> {
  return JSON.parse((await page.locator(`#${id} pre`).textContent()) ?? 'null') as T;
}
async function openTab(page: Page, name: RegExp): Promise<void> {
  await page.getByRole('tab', { name }).click();
  await expect(page.getByRole('tab', { name })).toHaveAttribute('aria-selected', 'true');
}
const big = (hex: string): bigint => BigInt(`0x${hex}`);
const P = (h: string): ec.Aff => ec.dec(h);
const sub = (a: ec.Aff, b: ec.Aff): ec.Aff => ec.add(a, ec.neg(b));

type Test = { grid: number; aliceCell: { q: number; r: number }; bobCell: { q: number; r: number }; query: { pk: string; c: { c1: string; c2: string } }; reply: { c1: string; c2: string }; result: string; equal: boolean; s: string; t: string; cellsEqual: boolean };

/** Re-derive one PET: Alice's ciphertext decrypts to her own cell, Bob's reply is the formula, Alice's result is its decryption. */
function checkPet(x: bigint, alice: Pt, bob: Pt, t: Test): void {
  const a = encode(t.grid, nearestCell(t.grid, alice));
  const b = encode(t.grid, nearestCell(t.grid, bob));
  expect(t.aliceCell).toEqual(nearestCell(t.grid, alice));
  expect(t.bobCell).toEqual(nearestCell(t.grid, bob));
  const h = ec.mul(ec.G, x);
  expect(t.query.pk).toBe(ec.enc(h));
  // Alice's ciphertext decrypts to g^a: she encrypted her own cell.
  expect(ec.enc(sub(P(t.query.c.c2), ec.mul(P(t.query.c.c1), x)))).toBe(ec.enc(ec.mul(ec.G, a)));
  // Bob's reply: (c1^s·g^t, (c2·g^−b)^s·h^t).
  const s = big(t.s), tt = big(t.t);
  expect(s).not.toBe(0n);
  expect(t.reply.c1).toBe(ec.enc(ec.add(ec.mul(P(t.query.c.c1), s), ec.mul(ec.G, tt))));
  expect(t.reply.c2).toBe(ec.enc(ec.add(ec.mul(sub(P(t.query.c.c2), ec.mul(ec.G, b)), s), ec.mul(h, tt))));
  // Alice's decryption: the identity exactly when the cells are equal.
  const m = sub(P(t.reply.c2), ec.mul(P(t.reply.c1), x));
  expect(ec.enc(m)).toBe(t.result);
  expect(m === null).toBe(a === b);
  expect(t.equal).toBe(a === b);
}

test.describe('displayed claims', () => {
  test('the question: every PET re-derived on an independent curve; the verdict is their OR', async ({ page }) => {
    await boot(page, 'dark');
    type Data = { alice: Pt; bob: Pt; aliceKey: { x: string; h: string }; tests: Test[]; near: boolean };
    for (const bobX of ['2.6', '8']) {
      await page.locator('#qn-bob-x').fill(bobX);
      await page.locator('#qn-run').click();
      await expect.poll(async () => (await raw<Data>(page, 'qn-raw')).bob.x).toBe(Number(bobX));
      const d = await raw<Data>(page, 'qn-raw');
      expect(d.tests).toHaveLength(3);
      for (const t of d.tests) checkPet(big(d.aliceKey.x), d.alice, d.bob, t);
      const near = d.tests.some((t) => t.equal);
      expect(d.near).toBe(near);
      expect(near).toBe(bobX === '2.6');
      await expect(page.locator('#qn-out .verdict')).toHaveAttribute('data-verdict', near ? 'near' : 'not-near');
      await expect(page.locator('#qn-table tbody tr[data-equal="true"]')).toHaveCount(d.tests.filter((t) => t.equal).length);
    }
  });

  test('FAIL-CLOSED: a position off the map is refused and names the map; a changed position retires the answer; re-entering the same value does not', async ({ page }) => {
    await boot(page, 'dark');
    const verdict = page.locator('#qn-out .verdict');
    await page.locator('#qn-bob-y').dispatchEvent('input');
    await expect(verdict).toHaveAttribute('data-verdict', 'near');
    await page.locator('#qn-bob-y').fill('2.3');
    await expect(verdict).toHaveAttribute('data-verdict', 'near');
    await page.locator('#qn-bob-y').fill('2.4');
    await expect(page.locator('#qn-out .evidence-retired')).toContainText('Retired');
    await expect(page.locator('#qn-out .evidence-retired')).toContainText('Ask: are we near?');
    await expect(page.locator('#qn-out .verdict')).toHaveCount(0);
    await page.locator('#qn-bob-y').fill('11');
    await page.locator('#qn-run').click();
    await expect(verdict).toHaveAttribute('data-verdict', 'refused-position');
    await expect(verdict).toContainText('y from -2.5 to 8.5');
  });

  test('the naive approach: the naive message pins Bob to the six triangles of his hexagon; the private test removes only Alice’s 13', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /The naive approach/);
    type Data = { alice: Pt; bob: Pt; naiveCell: { q: number; r: number }; near: boolean; naiveCandidates: number[]; petCandidates: number[]; orOnlyCandidates: number[]; mapTriangles: number };
    await expect(page.locator('#nv-out .verdict[data-verdict="naive-exposed"]')).toBeVisible();
    const d = await raw<Data>(page, 'nv-raw');
    expect(d.naiveCell).toEqual(nearestCell(0, d.bob));
    await expect(page.locator('[data-field="naive-message"]')).toHaveText(`grid 1 cell (${d.naiveCell.q}, ${d.naiveCell.r})`);
    // A hexagon is six triangles of the three grids' lattice.
    expect(d.naiveCandidates).toHaveLength(6);
    // Bob is far: "not near" rules out exactly the triangles that share a corner with Alice's — 13 of them.
    expect(d.near).toBe(false);
    expect(d.petCandidates).toHaveLength(d.mapTriangles - 13);
    // All three results "not equal": the full output and its OR rule out the same 13 triangles (review L1).
    expect(d.orOnlyCandidates).toEqual(d.petCandidates);
    const area = (n: number): string => (n * Math.sqrt(3) / 4).toFixed(2);
    await expect(page.locator('[data-field="naive-alice"]')).toContainText(`6 triangles, area ${area(6)}`);
    await expect(page.locator('[data-field="pet-alice"]')).toContainText(`${d.mapTriangles - 13} triangles, area ${area(d.mapTriangles - 13)}`);
    await expect(page.locator('[data-field="pet-alice-or"]')).toContainText(`${d.mapTriangles - 13} triangles, area ${area(d.mapTriangles - 13)}`);
    await expect(page.locator('[data-field="pet-server"]')).toContainText('no plaintext location information');
  });

  test('the private equality test: honest replies re-derived; s = 1 leaks Bob’s cell; a lying Bob reads EQUAL; s = 0 and a flipped digit are refused', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /The private equality test/);
    type Data = { mode: string; a: string; b: string; x: string; h: string; r: string; query: { pk: string; c: { c1: string; c2: string } }; reply?: { c1: string; c2: string }; s?: string; t?: string; result?: string; recovered?: { q: number; r: number }; refused?: string; bobCell: { q: number; r: number } };
    const run = async (): Promise<Data> => {
      await page.locator('#pt-run').click();
      await expect(page.locator('#pt-out .verdict')).toBeVisible({ timeout: 30_000 });
      return raw<Data>(page, 'pt-raw');
    };
    const verdict = page.locator('#pt-out .verdict');
    for (const [bq, same] of [['2', true], ['3', false]] as const) {
      await page.locator('#pt-bob-q').fill(bq);
      const d = await run();
      const x = big(d.x), r = big(d.r), a = BigInt(d.a), b = BigInt(d.b);
      expect(a).toBe(encode(0, { q: 2, r: 1 }));
      expect(b).toBe(encode(0, { q: Number(bq), r: 1 }));
      const h = ec.mul(ec.G, x);
      expect(d.h).toBe(ec.enc(h));
      expect(d.query.c.c1).toBe(ec.enc(ec.mul(ec.G, r)));
      expect(d.query.c.c2).toBe(ec.enc(ec.add(ec.mul(ec.G, a), ec.mul(h, r))));
      const s = big(d.s!), t = big(d.t!);
      expect(d.reply!.c1).toBe(ec.enc(ec.add(ec.mul(P(d.query.c.c1), s), ec.mul(ec.G, t))));
      expect(d.reply!.c2).toBe(ec.enc(ec.add(ec.mul(sub(P(d.query.c.c2), ec.mul(ec.G, b)), s), ec.mul(h, t))));
      const m = sub(P(d.reply!.c2), ec.mul(P(d.reply!.c1), x));
      expect(m === null).toBe(same);
      expect(ec.enc(m)).toBe(d.result);
      if (!same) expect(d.result).not.toBe(ec.enc(ec.mul(ec.G, a - b)));
      await expect(verdict).toHaveAttribute('data-verdict', same ? 'equal' : 'not-equal');
    }
    // Broken: s = 1. The decryption is g^(a−b) and the page names Bob's cell.
    await page.locator('#pt-mode').selectOption('unblinded');
    await page.locator('#pt-bob-q').fill('-7');
    await page.locator('#pt-bob-r').fill('5');
    let d = await run();
    expect(d.s).toBe('1');
    expect(d.result).toBe(ec.enc(ec.mul(ec.G, BigInt(d.a) - BigInt(d.b))));
    expect(d.recovered).toEqual({ q: -7, r: 5 });
    await expect(verdict).toHaveAttribute('data-verdict', 'unblinded-recovered');
    await expect(verdict).toContainText('Bob is in (-7, 5)');
    // Broken: a lying Bob. Different cells, and Alice still reads EQUAL.
    await page.locator('#pt-mode').selectOption('fake-equal');
    d = await run();
    expect(d.result).toBe('identity');
    expect(d.reply!.c2).toBe(ec.enc(ec.mul(P(d.h), big(d.s!))));
    await expect(verdict).toHaveAttribute('data-verdict', 'fake-equal');
    await expect(verdict).toContainText('BUT THE CELLS DIFFER');
    // s = 0 refused, naming why.
    await page.locator('#pt-mode').selectOption('zero');
    d = await run();
    await expect(verdict).toHaveAttribute('data-verdict', 'refused-s-zero');
    await expect(verdict).toContainText('every answer would read EQUAL');
    expect(d.reply).toBeUndefined();
    // A flipped digit in transit: Bob refuses the point.
    await page.locator('#pt-mode').selectOption('honest');
    await page.locator('#pt-tamper').check();
    d = await run();
    await expect(verdict).toHaveAttribute('data-verdict', 'refused-point');
    await expect(verdict).toContainText('not a point on P-256');
    expect(d.reply).toBeUndefined();
  });

  test('choosing the grid: cells re-derived by brute force; two grids miss the corner pair, three catch it; the far pair is not near', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Choosing the grid/);
    type Data = { system: string; alice: Pt; bob: Pt; distance: number; band: string; shares: boolean[]; pets: { grid: number; equal: boolean }[] | null };
    const verdict = page.locator('#gr-out .verdict');
    await page.locator('#gr-preset-corner').click();
    let d = await raw<Data>(page, 'gr-raw');
    expect(d.system).toBe('two');
    expect(Math.hypot(d.alice.x - d.bob.x, d.alice.y - d.bob.y)).toBeCloseTo(2e-6, 9);
    expect(d.shares).toEqual([0, 1].map((k) => JSON.stringify(nearestCell(k, d.alice)) === JSON.stringify(nearestCell(k, d.bob))));
    expect(d.shares).toEqual([false, false]);
    await expect(verdict).toHaveAttribute('data-verdict', 'missed');
    await page.locator('#gr-system').selectOption('three');
    await page.locator('#gr-run').click();
    await expect(verdict).toHaveAttribute('data-verdict', 'near');
    d = await raw<Data>(page, 'gr-raw');
    expect(d.shares).toEqual([false, false, true]);
    expect(d.pets!.map((p) => p.equal)).toEqual(d.shares);
    await page.locator('#gr-preset-far').click();
    d = await raw<Data>(page, 'gr-raw');
    expect(d.distance).toBeGreaterThan(2);
    expect(d.shares).toEqual([0, 1, 2].map((k) => JSON.stringify(nearestCell(k, d.alice)) === JSON.stringify(nearestCell(k, d.bob))));
    expect(d.shares.some(Boolean)).toBe(false);
    await expect(verdict).toHaveAttribute('data-verdict', 'not-near');
    await page.locator('#gr-preset-edge').click();
    d = await raw<Data>(page, 'gr-raw');
    expect(d.distance).toBeLessThan(Math.sqrt(3) / 2);
    expect(d.shares.some(Boolean)).toBe(true);
    await expect(verdict).toHaveAttribute('data-verdict', 'near');
  });

  test('choosing the grid: the measurement counts add up, and the three-grid guarantees hold in every sampled pair', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /Choosing the grid/);
    await page.locator('#gr-n').selectOption('10000');
    await page.locator('#gr-measure').click();
    type Data = { n: number; counts: { system: string; band: string; n: number; k: number }[] };
    await expect(page.locator('#gr-mtable tbody tr')).toHaveCount(4);
    const d = await raw<Data>(page, 'gr-mraw');
    expect(d.n).toBe(10000);
    for (const s of ['three', 'two', 'one', 'square']) expect(d.counts.filter((c) => c.system === s).reduce((a, c) => a + c.n, 0)).toBe(10000);
    const three = (band: string) => d.counts.find((c) => c.system === 'three' && c.band === band)!;
    expect(three('near').k).toBe(three('near').n);
    expect(three('far').k).toBe(0);
    await expect(page.locator('#gr-mtable tr[data-system="three"] td[data-band="near"]')).toHaveAttribute('data-k', String(three('near').n));
    await expect(page.locator('[data-verdict="three-near"]')).toHaveAttribute('data-tone', 'optimal');
  });

  test('the negative claim: every PET of the search is correct and enforced, and Bob is pinned to one triangle', async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page, 'dark');
    await openTab(page, /What the answers leak/);
    await page.locator('#lk-run').click();
    const out = page.locator('#lk-out');
    // 1. Reached.
    await expect(out.locator('.verdict[data-verdict="all-checks-passed-location-found"]')).toBeVisible({ timeout: 90_000 });
    // 2. Every check is enforced and green.
    const keys = await out.locator('#lk-checks [data-check]').evaluateAll((n) => n.map((e) => `${(e as HTMLElement).dataset.check}:${(e as HTMLElement).dataset.ok}`));
    expect(keys.length).toBeGreaterThanOrEqual(5);
    for (const k of keys) expect(k.endsWith(':true'), k).toBe(true);
    await expect(out.locator('#lk-checks [data-enforced="false"]')).toHaveCount(0);
    type Data = { bob: Pt; questions: { at: Pt; near: boolean; candidatesAfter: number }[]; remaining: { vertices: Pt[] }[]; estimate: Pt; error: number; found: boolean; pets: { alice: Pt; tests: { grid: number; equal: boolean }[] }[] };
    const d = await raw<Data>(page, 'lk-raw');
    // Every answer, re-derived from the two positions by brute-force cells: NEAR exactly when a grid matches.
    expect(d.pets).toHaveLength(d.questions.length);
    d.pets.forEach((p, i) => {
      for (const t of p.tests) expect(t.equal).toBe(JSON.stringify(nearestCell(t.grid, p.alice)) === JSON.stringify(nearestCell(t.grid, d.bob)));
      expect(d.questions[i].near).toBe(p.tests.some((t) => t.equal));
    });
    // Pinned: one triangle of side 1 is left, Bob is inside it, and the estimate is its centre.
    expect(d.remaining).toHaveLength(1);
    const v = d.remaining[0].vertices;
    for (const [p, q] of [[v[0], v[1]], [v[1], v[2]], [v[2], v[0]]]) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeCloseTo(1, 9);
    expect(inTriangle(d.bob, v)).toBe(true);
    expect(Math.hypot(d.estimate.x - d.bob.x, d.estimate.y - d.bob.y)).toBeLessThanOrEqual(1 / Math.sqrt(3) + 1e-12);
    await expect(out.locator('[data-field="questions"]')).toHaveText(String(d.questions.length));
    await expect(out.locator('[data-field="pets"]')).toHaveText(String(3 * d.questions.length));
    // 3. The limitation is stated, visibly.
    const claim = out.locator('.negative-claim[data-claim="negative"]');
    await expect(claim).toBeVisible();
    await expect(claim).toContainText('Each question reveals three equality results, one per grid, by design');
    await expect(claim).toContainText('the protocol protects a single execution, not a stream of them');
    await expect(claim.locator('[data-view="or-only"]')).toContainText('An OR-only search, not a leakage bound');
  });

  // ---- Outside review of 2027-01-01 (docs/review-2027-01-01.md) ----

  test('review L1: the naive comparison shows Alice’s three equality results, and labels the OR-only view', async ({ page }) => {
    await boot(page, 'dark');
    await openTab(page, /The naive approach/);
    type Data = { alice: Pt; bob: Pt; near: boolean; results: boolean[]; petCandidates: number[]; orOnlyCandidates: number[] };
    await page.locator('#nv-bob-x').fill('2.6');
    await page.locator('#nv-bob-y').fill('2');
    await page.locator('#nv-run').click();
    await expect.poll(async () => (await raw<Data>(page, 'nv-raw')).bob.x).toBe(2.6);
    const d = await raw<Data>(page, 'nv-raw');
    // The three results, re-derived by brute-force cells.
    const expected = [0, 1, 2].map((k) => JSON.stringify(nearestCell(k, d.alice)) === JSON.stringify(nearestCell(k, d.bob)));
    expect(d.results).toEqual(expected);
    expect(expected.filter(Boolean).length).toBeGreaterThanOrEqual(1);
    expect(expected.filter(Boolean).length).toBeLessThanOrEqual(2);
    // The full output narrows Bob strictly further than its OR: every full-output candidate is an OR-only candidate.
    expect(d.petCandidates.every((id) => d.orOnlyCandidates.includes(id))).toBe(true);
    expect(d.petCandidates.length).toBeLessThan(d.orOnlyCandidates.length);
    const v = page.locator('#nv-out .verdict[data-verdict="pet-three-results"]');
    await expect(v).toContainText('Alice’s output is three equality results');
    await expect(page.locator('#nv-table tr[data-view="or-only"] th')).toContainText('OR-only teaching view');
  });

  test('review L1 regression: no explanatory sentence on the page says one bit or one answer unless it is labelled OR-only; none says nothing was learned', async ({ page }) => {
    test.setTimeout(150_000);
    await boot(page, 'dark');
    const sweep = async (where: string): Promise<void> => {
      const blocks = await page.locator('main :is(p, li, td, th, dd, dt, summary, legend, caption, .verdict)').evaluateAll((els) => els
        .filter((e) => (e as HTMLElement).offsetParent !== null || e.closest('details'))
        .map((e) => ({ text: (e.textContent ?? '').replace(/\s+/g, ' '), orOnly: e.closest('[data-view="or-only"]') !== null })));
      for (const b of blocks) {
        for (const sentence of b.text.split(/(?<=[.!?])\s+/)) {
          if (/\bone[ -](bit|answer)\b/i.test(sentence)) expect(b.orOnly || /OR-only/.test(sentence), `${where}: ${sentence}`).toBe(true);
          expect(/\b(learned|learns) nothing\b|nothing learned/i.test(sentence), `${where}: ${sentence}`).toBe(false);
        }
      }
    };
    await expect(page.locator('#qn-out .verdict')).toBeVisible();
    await sweep('The question');
    for (const tab of [/The naive approach/, /The private equality test/, /Choosing the grid/]) {
      await openTab(page, tab);
      await sweep(String(tab));
    }
    await openTab(page, /What the answers leak/);
    await page.locator('#lk-run').click();
    await expect(page.locator('#lk-out .verdict')).toBeVisible({ timeout: 90_000 });
    await sweep('What the answers leak');
    await expect(page.locator('#qn-out .verdict')).toContainText('three equality results');
  });

  test('review L2: the privacy promise is scoped, its exclusions listed, and the comprehension check marks answers against them', async ({ page }) => {
    await boot(page, 'dark');
    await expect(page.locator('#qn-out .verdict')).toBeVisible();
    await expect(page.locator('#qn-model')).toContainText('Under DDH on P-256, with both phones semi-honest');
    const ex = await page.locator('#qn-exclusions li').allTextContents();
    expect(ex.map((t) => t.split(' — ')[0])).toEqual(['Transport metadata', 'Prior knowledge', 'Collusion', 'Malicious behaviour', 'Authenticated channels', 'Repeated queries and anonymity']);
    await page.locator('#qn-check > summary').click();
    // The key, by hand from the scope: only the two single-execution plaintext items are hidden.
    const key: Record<string, boolean> = { 'cells-from-server': true, 'alice-cell-from-bob': true, 'which-grids': false, metadata: false, repeated: false, 'lying-bob': false };
    for (const [id, hidden] of Object.entries(key)) await page.locator(`#qn-check-${id}-${hidden ? 'hidden' : 'not-hidden'}`).check();
    await page.locator('#qn-check-run').click();
    await expect(page.locator('[data-field="check-score"]')).toHaveText('6 of 6 right.');
    await page.locator('#qn-check-metadata-hidden').check();
    await page.locator('#qn-check-run').click();
    await expect(page.locator('[data-field="check-score"]')).toHaveText('5 of 6 right.');
    await expect(page.locator('#qn-check-marks [data-check="metadata"]')).toHaveAttribute('data-ok', 'false');
  });
});
