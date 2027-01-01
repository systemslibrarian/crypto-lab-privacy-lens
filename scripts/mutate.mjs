#!/usr/bin/env node
/*
 * Mutation runner (§4.1c). Every mutation is a CONCRETE PATCH — file, an anchor
 * that must occur exactly once, its replacement — never a sentence. A KILL is
 * defined by four rules, all enforced here:
 *   1. the owning test PASSED unmutated, in this same run;
 *   2. the patch actually CHANGED the file (anchor found exactly once);
 *   3. the run served the MUTATED code — the built bundle's hash moved;
 *   4. a patch that does not compile is DOES NOT BUILD, never a kill.
 * A red run whose output is a build error, a server that never started or a
 * refused connection is classified, not counted. Playwright runs with CI=1 so
 * `reuseExistingServer` is off and no stale server can answer.
 *
 * The records in mutations/observed.json are written by this script from what
 * it ran. Nothing in that file is typed by hand.
 *
 * Usage: node scripts/mutate.mjs            all mutations
 *        node scripts/mutate.mjs M03 M07    selected ids
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

// Both runners treat the name as a REGULAR EXPRESSION. An unescaped "[00]" in a
// test name once matched nothing, ran zero tests and passed — the §4.1e hazard —
// so names are escaped here AND every owner run must report a nonzero count.
const re = (name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const UNIT = (name) => `npx vitest run -t ${JSON.stringify(re(name))}`;
// --retries=0: a retry that passes on a lucky draw would read as a survivor.
const CLAIM = (name) => `npx playwright test --project=claims --retries=0 -g ${JSON.stringify(re(name))}`;
const A11Y = `npx playwright test --project=a11y --retries=0 -g "dark theme$"`;

export const MUTATIONS = [
  {
    id: 'M01', what: 'D1: Bob fixes s = 1 in the honest path (Alice decrypts g^(a−b))',
    file: 'src/pet/protocol.ts',
    anchor: "  const s = blinding === 'random' ? scalarFrom(random(48), 1n) : blinding;",
    replace: "  const s = blinding === 'random' ? 1n : blinding;",
    owner: CLAIM('the private equality test: honest replies re-derived'),
  },
  {
    id: 'M02', what: 'D2: Bob subtracts in the exponent the wrong way (equality never detected)',
    file: 'src/pet/protocol.ts',
    anchor: '  const c2 = add(mul(sub(c.c2, gPow(b)), s), mul(h, t));',
    replace: '  const c2 = add(mul(add(c.c2, gPow(b)), s), mul(h, t));',
    owner: UNIT('B. equal inputs decrypt to the identity in 1,000 of 1,000 runs'),
  },
  {
    id: 'M03', what: 'D3: decryption skips the h^r cancellation',
    file: 'src/elgamal/exp.ts',
    anchor: 'export const decrypt = (x: bigint, c: Ciphertext): Point => sub(c.c2, mul(c.c1, x));',
    replace: 'export const decrypt = (x: bigint, c: Ciphertext): Point => sub(c.c2, mul(c.c1, x - x));',
    owner: CLAIM('the question: every PET re-derived on an independent curve'),
  },
  {
    id: 'M04', what: 'D4: the verdict compares plaintext cells instead of decrypting',
    file: 'src/pet/proximity.ts',
    anchor: 'result: describeResult(m), equal, s:',
    replace: 'result: describeResult(m), equal: sameCell(aliceCell, bobCell) || (equal && false), s:',
    owner: UNIT('INVARIANT 2: the verdict comes from decryption'),
  },
  {
    id: 'M05', what: 'the s = 0 refusal is gone',
    file: 'src/pet/protocol.ts',
    anchor: '  if (((s % N) + N) % N === 0n) throw new RangeError(S_ZERO_REFUSED);',
    replace: '  if (s < 0n && N > 0n) throw new RangeError(S_ZERO_REFUSED);',
    owner: CLAIM('the private equality test: honest replies re-derived'),
  },
  {
    id: 'M06', what: 'Bob’s reply is not re-randomized in c1 (no g^t)',
    file: 'src/pet/protocol.ts',
    anchor: '  const c1 = add(mul(c.c1, s), gPow(t));',
    replace: '  const c1 = mul(c.c1, s);',
    owner: UNIT('Bob’s reply is (c1^s·g^t, (c2·g^−b)^s·h^t)'),
  },
  {
    id: 'M07', what: 'cube rounding fixes the wrong coordinate: points land in a neighbouring cell',
    file: 'src/grid/hex.ts',
    anchor: '  else if (dr > ds) r = -q - s;',
    replace: '  else if (dr > ds) r = -q - s + 1;',
    owner: UNIT('cube rounding agrees with a brute-force nearest-centre search'),
  },
  {
    id: 'M08', what: 'the third grid is offset wrongly (not centred on the others’ corners)',
    file: 'src/grid/hex.ts',
    anchor: 'export const OFFSETS: readonly (readonly [number, number])[] = [[0, 0], [0, 1], [0, -1]];',
    replace: 'export const OFFSETS: readonly (readonly [number, number])[] = [[0, 0], [0, 1], [0, 1.5]];',
    owner: CLAIM('choosing the grid: cells re-derived by brute force'),
  },
  {
    id: 'M09', what: 'the cell encoding collides (radix 64 for q instead of 128)',
    file: 'src/grid/hex.ts',
    anchor: '  return BigInt(16384 * k + 128 * (c.q + CELL_RANGE) + (c.r + CELL_RANGE));',
    replace: '  return BigInt(16384 * k + 64 * (c.q + CELL_RANGE) + (c.r + CELL_RANGE));',
    owner: UNIT('distinct (grid, cell) pairs give distinct exponents'),
  },
  {
    id: 'M10', what: 'near is the AND of the grids instead of the OR (shown on the page)',
    file: 'src/pet/proximity.ts',
    anchor: 'near: tests.some((t) => t.equal) };',
    replace: 'near: tests.every((t) => t.equal) };',
    owner: CLAIM('the question: every PET re-derived on an independent curve'),
  },
  {
    id: 'M11', what: 'the naive exhibit counts the wrong OR-only candidate set for the private test',
    file: 'src/ui/naivePanel.ts',
    anchor: '.some((k) => sameCell(t.cells[k], cellOf(k, ALICE))) === r.near);',
    replace: '.some((k) => sameCell(t.cells[k], cellOf(k, ALICE))) !== r.near);',
    owner: CLAIM('the naive approach: the naive message pins Bob'),
  },
  {
    id: 'M12', what: 'the unblinded recovery names the wrong cell',
    file: 'src/pet/unblinded.ts',
    anchor: 'cell: { q: Math.floor(i / 128) - CELL_RANGE, r:',
    replace: 'cell: { q: Math.floor(i / 128) - CELL_RANGE + 1, r:',
    owner: CLAIM('the private equality test: honest replies re-derived'),
  },
  {
    id: 'M13', what: 'the narrowing keeps the candidates that disagree with each answer',
    file: 'src/attack/trilaterate.ts',
    anchor: '    this.candidates = this.candidates.filter((c) => nearTriangles(this.grids, q, c) === near);',
    replace: '    this.candidates = this.candidates.filter((c) => nearTriangles(this.grids, q, c) !== near);',
    owner: CLAIM('the negative claim: every PET of the search is correct'),
  },
  {
    id: 'M14', what: 'δ misstated (√3/2.2): the paper’s constant is wrong',
    file: 'src/grid/hex.ts',
    anchor: 'export const DELTA = SQRT3 / 2;',
    replace: 'export const DELTA = SQRT3 / 2.2;',
    owner: UNIT('δ = (√3/2)·s, γ = 4/√3'),
  },
  {
    id: 'M15', what: 'negative-claim statement removed from the fixture (§4.1d bite, assertion 3)',
    file: 'src/ui/leakPanel.ts',
    anchor: "        h('p', {}, NEGATIVE_CLAIM),\n",
    replace: '',
    owner: CLAIM('the negative claim: every PET of the search is correct'),
  },
  {
    id: 'M16', what: 'a check inside the fixture not enforced: PET correctness (§4.1d bite, assertion 2)',
    file: 'src/ui/leakPanel.ts',
    anchor: "tests.every((t) => t.equal === t.cellsEqual), enforced: true,",
    replace: "tests.every((t) => t.equal === t.cellsEqual), enforced: false,",
    owner: CLAIM('the negative claim: every PET of the search is correct'),
  },
  {
    id: 'M17', what: 'gate bite: muted text token darkened below 4.5:1',
    file: 'src/style.css',
    anchor: '--text-dim: #b3bdc8;',
    replace: '--text-dim: #4a525c;',
    owner: A11Y,
  },
  {
    id: 'M18', what: 'review L3: Bob sends whatever t gives, even an identity component (no fresh draw)',
    file: 'src/pet/protocol.ts',
    anchor: "    if (!isIdentity(c1) && !isIdentity(c2)) return { reply",
    replace: "    if (draws > 0) return { reply",
    owner: UNIT('L3 Bob, c1'),
  },
  {
    id: 'M19', what: 'review L3: Alice sends whatever r gives, even an identity c2 (no fresh draw)',
    file: 'src/pet/protocol.ts',
    anchor: "    if (!isIdentity(c.c1) && !isIdentity(c.c2)) return { query",
    replace: "    if (draws > 0) return { query",
    owner: UNIT('L3 Alice'),
  },
  {
    id: 'M20', what: 'review L3: Bob never refuses — he keeps drawing past MAX_DRAWS',
    file: 'src/pet/protocol.ts',
    anchor: "  for (let draws = 1; draws <= MAX_DRAWS; draws++) {\n    const t",
    replace: "  for (let draws = 1; draws <= MAX_DRAWS + 1000; draws++) {\n    const t",
    owner: UNIT('L3 FAIL-CLOSED: when every draw cancels'),
  },
  {
    id: 'M21', what: "review L1: the naive comparison's candidate set is the OR-only one again (shown on the page)",
    file: 'src/ui/naivePanel.ts',
    anchor: "    const pet: Triangle[] = MAP_TRIANGLES.filter((t) => GRIDS.every((k) => sameCell(t.cells[k], cellOf(k, ALICE)) === results[k]));",
    replace: "    const pet: Triangle[] = MAP_TRIANGLES.filter((t) => GRIDS.some((k) => sameCell(t.cells[k], cellOf(k, ALICE))) === results.some(Boolean));",
    owner: CLAIM('review L1: the naive comparison shows'),
  },
  {
    id: 'M22', what: 'review L1: the OR-only label removed from the leak exhibit',
    file: 'src/ui/leakPanel.ts',
    anchor: "        h('p', { 'data-view': 'or-only' }, 'An OR-only search, not a leakage bound: each answer",
    replace: "        h('p', {}, 'Each answer",
    owner: CLAIM('the negative claim: every PET of the search is correct'),
  },
  {
    id: 'M23', what: 'review L1 regression bite: a verdict says "one answer" again',
    file: 'src/ui/naivePanel.ts',
    anchor: "verdict('pass', `PRIVATE TEST: Alice’s output is three equality results",
    replace: "verdict('pass', `PRIVATE TEST: Alice learned one answer, as three equality results",
    owner: CLAIM('review L1 regression'),
  },
  {
    id: 'M24', what: 'review L2: the comprehension check marks transport metadata as hidden',
    file: 'src/ui/questionPanel.ts',
    anchor: "text: 'That the two phones talked, and when, from the server', hidden: false },",
    replace: "text: 'That the two phones talked, and when, from the server', hidden: true },",
    owner: CLAIM('review L2: the privacy promise is scoped'),
  },
  {
    id: 'M25', what: 'review L2: transport metadata dropped from the exclusions',
    file: 'src/ui/questionPanel.ts',
    anchor: "      h('li', {}, 'Transport metadata — that the phones talked, when, how often, and from which network addresses.'),\n",
    replace: "",
    owner: CLAIM('review L2: the privacy promise is scoped'),
  },
  {
    id: 'M26', what: 'review L4: scalarFrom reduces by the wrong modulus',
    file: 'src/group/ec.ts',
    anchor: "  return lo + (x % (N - lo));",
    replace: "  return lo + (x % (N - lo - 1n));",
    owner: UNIT('L4 scalarFrom is reduction'),
  },
];

// Vitest colours its summary even through a pipe, and the colour codes sit between
// "Tests" and the count. Strip them here, before anything parses the output.
const sh = (cmd) => {
  try {
    return { ok: true, out: stripVTControlCharacters(execSync(cmd, { encoding: 'utf8', stdio: 'pipe', env: { ...process.env, CI: '1' }, maxBuffer: 64 << 20 })) };
  } catch (e) {
    return { ok: false, out: stripVTControlCharacters(`${e.stdout ?? ''}${e.stderr ?? ''}`) };
  }
};
const bundleHash = () => {
  const dir = join('dist', 'assets');
  const h = createHash('md5');
  for (const f of readdirSync(dir).sort()) h.update(f).update(readFileSync(join(dir, f)));
  return h.digest('hex');
};
/** Tests actually executed, from the runner's own summary line; 0 means the run proved nothing. */
const testsRan = (out) => {
  const v = /Tests\s+(?:\d+ failed \| )?(\d+) passed/.exec(out) ?? /Tests\s+(\d+) failed/.exec(out);
  const p = /(\d+) passed \(/.exec(out) ?? /(\d+) failed/.exec(out);
  return Number((v ?? p)?.[1] ?? 0);
};
const INFRA = /webServer|ECONNREFUSED|was not able to start|Error: Cannot find module|error TS\d+/;

const wanted = process.argv.slice(2);
const list = wanted.length ? MUTATIONS.filter((m) => wanted.includes(m.id)) : MUTATIONS;

const build0 = sh('npm run build');
if (!build0.ok) throw new Error('baseline build fails; refusing to mutate');
const baseHash = bundleHash();
const ownerBaseline = new Map();
for (const owner of new Set(list.map((m) => m.owner))) {
  const r = sh(owner);
  const n = testsRan(r.out);
  ownerBaseline.set(owner, r.ok && n > 0);
  console.log(`baseline ${r.ok ? 'PASS' : 'FAIL'} (${n} test${n === 1 ? '' : 's'})  ${owner}`);
}

const records = [];
for (const m of list) {
  const src = readFileSync(m.file, 'utf8');
  const count = src.split(m.anchor).length - 1;
  const rec = { id: m.id, what: m.what, file: m.file, owner: m.owner, ownerPassedUnmutated: ownerBaseline.get(m.owner) };
  if (count !== 1) {
    records.push({ ...rec, result: `ANCHOR FOUND ${count} TIMES` });
    console.log(`${m.id} ANCHOR FOUND ${count} TIMES`);
    continue;
  }
  let mutated = src.replace(m.anchor, m.replace);
  if (m.prelude) mutated = mutated.replace(m.prelude.anchor, m.prelude.replace);
  writeFileSync(m.file, mutated);
  try {
    const b = sh('npm run build');
    if (!b.ok) {
      records.push({ ...rec, result: 'DOES NOT BUILD' });
      console.log(`${m.id} DOES NOT BUILD`);
      continue;
    }
    const h = bundleHash();
    const t = sh(m.owner);
    const infra = !t.ok && INFRA.test(t.out);
    const killed = rec.ownerPassedUnmutated && h !== baseHash && !t.ok && !infra;
    const result = killed ? 'KILLED' : infra ? 'INCONCLUSIVE (infrastructure failure)' : h === baseHash ? 'INCONCLUSIVE (bundle unchanged)' : 'SURVIVED';
    const failLine = t.out.split('\n').find((l) => /✘|FAIL|AssertionError|Expected|expect\(/.test(l)) ?? '';
    records.push({ ...rec, bundleHashChanged: h !== baseHash, ownerFailedMutated: !t.ok, result, evidence: failLine.trim().slice(0, 240) });
    console.log(`${m.id} ${result}  ${m.what}`);
  } finally {
    writeFileSync(m.file, src);
  }
}
const restored = sh('npm run build');
const restoredHash = restored.ok ? bundleHash() : 'BUILD FAILED';
const summary = {
  ranAt: new Date().toISOString(),
  baselineBundle: baseHash,
  restoredBundleMatches: restoredHash === baseHash,
  killed: records.filter((r) => r.result === 'KILLED').length,
  total: records.length,
  records,
};
mkdirSync('mutations', { recursive: true });
if (!wanted.length) writeFileSync('mutations/observed.json', JSON.stringify(summary, null, 2) + '\n');
console.log(`\n${summary.killed}/${summary.total} killed; restored bundle matches baseline: ${summary.restoredBundleMatches}`);
if (summary.killed !== summary.total || !summary.restoredBundleMatches) process.exit(1);
