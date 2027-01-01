import { createECDH } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decodePoint, encodePoint, gPow, isIdentity, N, POINT_REFUSED, PointError, scalarFrom, G, IDENTITY } from '../group/ec';
import { ctAdd, ctPow, decrypt, encrypt, fromWire, keygen, toWire } from '../elgamal/exp';
import { aliceDecide, aliceQuery, bobFakeEqual, bobRespond, IDENTITY_REFUSED, IdentityComponentError, MAX_DRAWS, ndssProtocol1, S_ZERO_REFUSED } from './protocol';
import { MAP_TRIANGLES } from '../attack/trilaterate';
import { proximity } from './proximity';
import { recoverUnblinded } from './unblinded';
import { cellOf, encodeCell, sameCell, sharedGrids, type GridIndex } from '../grid/hex';
import { seededBytes } from '../testing/seeded';
import * as ref from '../testing/p256ref';

/** g^k from OpenSSL (node:crypto), a second implementation of P-256 scalar multiplication. */
const openssl = (k: bigint): string => {
  const e = createECDH('prime256v1');
  e.setPrivateKey(Buffer.from(k.toString(16).padStart(64, '0'), 'hex'));
  return e.getPublicKey('hex');
};
const mod = (a: bigint): bigint => ((a % N) + N) % N;

describe('P-256, the group (FIPS 186-5 / SEC 2 constants)', () => {
  it('the generator and the order are the published ones, and OpenSSL agrees that 1·G is G', () => {
    expect(encodePoint(G)).toBe('046b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c2964fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5');
    expect(N).toBe(0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n);
    expect(openssl(1n)).toBe(encodePoint(G));
    expect(ref.onCurve(ref.G)).toBe(true);
    expect(ref.mul(ref.G, ref.N)).toBeNull();
  });

  it('g^k matches OpenSSL and the independent BigInt curve for 60 scalars, small and large', () => {
    const rnd = seededBytes(7);
    for (let i = 0; i < 60; i++) {
      const k = i < 10 ? BigInt(i + 1) : scalarFrom(rnd(48), 1n);
      expect(encodePoint(gPow(k))).toBe(openssl(k));
      if (i < 20) expect(encodePoint(gPow(k))).toBe(ref.enc(ref.mul(ref.G, k)));
    }
    expect(isIdentity(gPow(N))).toBe(true);
  });

  it('FAIL-CLOSED: strict point parsing refuses off-curve, wrong-length, compressed, identity and non-hex encodings', () => {
    const good = encodePoint(gPow(12345n));
    expect(encodePoint(decodePoint(good))).toBe(good);
    const offCurve = good.slice(0, 128) + ((parseInt(good.slice(128), 16) ^ 1).toString(16).padStart(2, '0'));
    for (const bad of [offCurve, good.slice(0, 128), `${good}00`, `03${good.slice(2, 66)}`, '00', good.toUpperCase(), `zz${good.slice(2)}`]) {
      expect(() => decodePoint(bad), bad.slice(0, 12)).toThrow(PointError);
      expect(() => decodePoint(bad)).toThrow(POINT_REFUSED);
    }
    expect(() => encodePoint(IDENTITY)).toThrow('identity');
  });
});

describe('Exponential ElGamal', () => {
  it('Enc(m; r) = (g^r, g^m·h^r) recomputed by the independent curve; Dec returns g^m', () => {
    const rnd = seededBytes(11);
    for (let i = 0; i < 20; i++) {
      const key = keygen(rnd);
      const m = BigInt(i * 977);
      const r = scalarFrom(rnd(48), 1n);
      const c = toWire(encrypt(key.h, m, r));
      const h = ref.mul(ref.G, key.x);
      expect(c.c1).toBe(ref.enc(ref.mul(ref.G, r)));
      expect(c.c2).toBe(ref.enc(ref.add(ref.mul(ref.G, m), ref.mul(h, r))));
      const dm = decrypt(key.x, encrypt(key.h, m, r));
      expect(m === 0n ? isIdentity(dm) : encodePoint(dm) === openssl(m)).toBe(true);
    }
  });

  it('A. homomorphism: Dec(Enc(a)·Enc(b)) = g^(a+b) for 1,000 random pairs, checked against OpenSSL', () => {
    const rnd = seededBytes(1);
    const key = keygen(rnd);
    for (let i = 0; i < 1000; i++) {
      const a = scalarFrom(rnd(48), 1n);
      const b = scalarFrom(rnd(48), 1n);
      const sum = decrypt(key.x, ctAdd(encrypt(key.h, a, scalarFrom(rnd(48), 1n)), encrypt(key.h, b, scalarFrom(rnd(48), 1n))));
      const e = mod(a + b);
      if (e === 0n) expect(isIdentity(sum)).toBe(true);
      else expect(encodePoint(sum)).toBe(openssl(e));
    }
  }, 60_000); // synchronous, measured 6–10 s: 1,000 runs of several P-256 multiplications

  it('Enc(m)^s decrypts to g^(s·m)', () => {
    const rnd = seededBytes(3);
    const key = keygen(rnd);
    const c = encrypt(key.h, 41n, 9n);
    expect(encodePoint(decrypt(key.x, ctPow(c, 1000n)))).toBe(openssl(41000n));
  });
});

describe('The private equality test (Lipmaa 2003, Protocol 3; NDSS 2011, Protocol 1)', () => {
  it('B. equal inputs decrypt to the identity in 1,000 of 1,000 runs', () => {
    const rnd = seededBytes(21);
    const key = keygen(rnd);
    let equal = 0;
    for (let i = 0; i < 1000; i++) {
      const v = BigInt(i * 48);
      const { query } = aliceQuery(key, v, rnd);
      if (aliceDecide(key, bobRespond(query, v, rnd).reply).equal) equal++;
    }
    expect(equal).toBe(1000);
  }, 60_000); // synchronous, measured 6–10 s: 1,000 runs of several P-256 multiplications

  it('B. unequal inputs never decrypt to the identity in 1,000 runs, and the result is blinded (never g^(a−b))', () => {
    const rnd = seededBytes(22);
    const key = keygen(rnd);
    const seen = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      const a = BigInt(i % 49152);
      const b = BigInt((i * 7 + 1 + (i % 5)) % 49152);
      if (a === b) continue;
      const { query } = aliceQuery(key, a, rnd);
      const out = aliceDecide(key, bobRespond(query, b, rnd).reply);
      expect(out.equal).toBe(false);
      const plain = mod(a - b);
      expect(encodePoint(out.m)).not.toBe(openssl(plain));
      seen.add(encodePoint(out.m));
    }
    // a fresh s every run: no two results repeat
    expect(seen.size).toBeGreaterThan(990);
  }, 60_000); // synchronous, measured 6–10 s: 1,000 runs of several P-256 multiplications

  it('Bob’s reply is (c1^s·g^t, (c2·g^−b)^s·h^t): recomputed from the trace by the independent curve', () => {
    const rnd = seededBytes(23);
    for (let i = 0; i < 8; i++) {
      const key = keygen(rnd);
      const a = BigInt(1000 + i);
      const b = BigInt(1000 + (i % 2 ? i : i + 1));
      const { query } = aliceQuery(key, a, rnd);
      const { reply, trace } = bobRespond(query, b, rnd);
      const c1 = ref.dec(query.c.c1);
      const c2 = ref.dec(query.c.c2);
      const h = ref.dec(query.pk);
      expect(reply.c1).toBe(ref.enc(ref.add(ref.mul(c1, trace.s), ref.mul(ref.G, trace.t))));
      expect(reply.c2).toBe(ref.enc(ref.add(ref.mul(ref.add(c2, ref.neg(ref.mul(ref.G, b))), trace.s), ref.mul(h, trace.t))));
      // Alice's decryption by the independent curve: identity exactly when a = b
      const mref = ref.add(ref.dec(reply.c2), ref.neg(ref.mul(ref.dec(reply.c1), key.x)));
      expect(mref === null).toBe(a === b);
      expect(aliceDecide(key, reply).equal).toBe(a === b);
    }
  });

  it('Narayanan et al.’s h-encoding (Protocol 1) gives the same verdict as the g-encoding', () => {
    const rnd = seededBytes(24);
    const key = keygen(rnd);
    for (const [a, b] of [[5n, 5n], [5n, 6n], [49151n, 49151n], [0n, 49151n], [123n, 124n]]) {
      const r = scalarFrom(rnd(48), 1n), s = scalarFrom(rnd(48), 1n), t = scalarFrom(rnd(48), 1n);
      expect(ndssProtocol1(key, a, b, r, s, t)).toBe(a === b);
    }
  });

  it('FAIL-CLOSED: s = 0 is refused — it would make every answer EQUAL', () => {
    const rnd = seededBytes(25);
    const key = keygen(rnd);
    const { query } = aliceQuery(key, 7n, rnd);
    expect(() => bobRespond(query, 8n, rnd, 0n)).toThrow(S_ZERO_REFUSED);
    expect(() => bobRespond(query, 8n, rnd, N)).toThrow(S_ZERO_REFUSED);
    // and what s = 0 would have produced, computed without the guard: the identity for unequal cells
    expect(isIdentity(decrypt(key.x, ctPow(encrypt(key.h, 7n - 8n, 5n), 0n)))).toBe(true);
  });

  it('FAIL-CLOSED: a ciphertext or key that is not on the curve is rejected by Bob; a tampered reply is rejected by Alice', () => {
    const rnd = seededBytes(26);
    const key = keygen(rnd);
    const { query } = aliceQuery(key, 7n, rnd);
    const flip = (h: string): string => h.slice(0, 100) + ((parseInt(h[100], 16) ^ 1).toString(16)) + h.slice(101);
    expect(() => bobRespond({ ...query, c: { ...query.c, c2: flip(query.c.c2) } }, 7n, rnd)).toThrow(POINT_REFUSED);
    expect(() => bobRespond({ ...query, c: { ...query.c, c1: flip(query.c.c1) } }, 7n, rnd)).toThrow(POINT_REFUSED);
    expect(() => bobRespond({ ...query, pk: flip(query.pk) }, 7n, rnd)).toThrow(POINT_REFUSED);
    const { reply } = bobRespond(query, 7n, rnd);
    expect(() => aliceDecide(key, { ...reply, c1: flip(reply.c1) })).toThrow(POINT_REFUSED);
  });

  it('INVARIANT 1: Bob’s inputs are the wire strings and his own cell — Alice’s value is not among them', () => {
    expect(bobRespond.length).toBe(2); // query and b; randomness and mode have defaults
    const rnd = seededBytes(27);
    const key = keygen(rnd);
    const a = 31337n;
    const { query } = aliceQuery(key, a, rnd);
    expect(Object.keys(query).sort()).toEqual(['c', 'pk']);
    expect(Object.keys(query.c).sort()).toEqual(['c1', 'c2']);
    const wire = JSON.stringify(query);
    for (const v of [a.toString(), a.toString(16), encodePoint(gPow(a)).slice(2, 66)]) expect(wire).not.toContain(v);
  });

  it('INVARIANT 2: the verdict comes from decryption — a malicious Bob’s (g^u, h^u) reads EQUAL though the cells differ', () => {
    const rnd = seededBytes(28);
    const run = proximity({ x: 0, y: 0 }, { x: 8, y: 6 }, [0, 1, 2], rnd, 'fake-equal');
    for (const t of run.tests) {
      expect(t.cellsEqual).toBe(false);
      expect(t.equal).toBe(true);
      expect(t.result).toBe('identity');
    }
    expect(run.near).toBe(true);
    const key = keygen(rnd);
    const { query } = aliceQuery(key, 1n, rnd);
    expect(aliceDecide(key, bobFakeEqual(query, rnd).reply).equal).toBe(true);
  });

  it('BROKEN MODE: with s = 1 Alice recovers Bob’s exact cell by walking the 16,384 encodings of the grid', () => {
    const rnd = seededBytes(29);
    const run = proximity({ x: 0.2, y: 0.1 }, { x: 6.3, y: 4.4 }, [0, 1, 2], rnd, 'unblinded');
    for (const t of run.tests) {
      expect(t.equal).toBe(false);
      const a = encodeCell(t.grid as GridIndex, t.aliceCell);
      const got = recoverUnblinded(t.grid as GridIndex, a, decodePoint(t.result));
      expect(got.cell).toEqual(t.bobCell);
    }
    // With the protocol's random s the same walk finds nothing.
    const honest = proximity({ x: 0.2, y: 0.1 }, { x: 6.3, y: 4.4 }, [0], rnd);
    expect(recoverUnblinded(0, encodeCell(0, honest.tests[0].aliceCell), decodePoint(honest.tests[0].result)).cell).toBeNull();
  }, 30_000);

  it('proximity runs one real PET per grid, and each verdict agrees with the cells for near and far pairs', () => {
    const rnd = seededBytes(30);
    for (const [a, b] of [[{ x: 1, y: 1 }, { x: 1.3, y: 1.2 }], [{ x: 1, y: 1 }, { x: 7, y: 5 }], [{ x: 4, y: 3 }, { x: 4.8, y: 3 }]]) {
      const run = proximity(a, b, [0, 1, 2], rnd);
      expect(run.tests).toHaveLength(3);
      for (const t of run.tests) expect(t.equal).toBe(t.cellsEqual);
      expect(new Set(run.tests.map((t) => t.query.c.c1)).size).toBe(3);
    }
  });
});

// ---------------------------------------------------------------------------------------------
// Outside review of 2027-01-01 (docs/review-2027-01-01.md).
// ---------------------------------------------------------------------------------------------

/** A byte source that yields the 48-byte draws making scalarFrom(·, 1) return each k in turn (k − 1 big-endian), then seeded bytes. */
const scalarsThen = (ks: bigint[], fallback = seededBytes(99)) => {
  const queue = [...ks];
  return (n: number): Uint8Array => {
    const k = queue.shift();
    if (k === undefined) return fallback(n);
    expect(n).toBe(48);
    return Uint8Array.from(Buffer.from((k - 1n).toString(16).padStart(96, '0'), 'hex'));
  };
};
const inv = (a: bigint): bigint => { let [r0, r1, s0, s1] = [mod(a), N, 1n, 0n]; while (r1) { const q = r0 / r1; [r0, r1] = [r1, r0 - q * r1]; [s0, s1] = [s1, s0 - q * s1]; } return mod(s0); };

describe('review L1 — Alice’s output is three equality results, not one bit', () => {
  it('L1 reproduced: proximity hands Alice one decrypted verdict per grid; two NEAR answers with different per-grid results leave different, smaller candidate sets than the OR alone', () => {
    const alice = { x: 2, y: 2 };
    // Geometry only (not the protocol): a Bob sharing exactly one grid's cell with Alice, and one sharing two.
    const pts = Array.from({ length: 400 }, (_, i) => ({ x: 0.5 + (i % 20) * 0.17, y: 0.5 + Math.floor(i / 20) * 0.17 }));
    const one = pts.find((p) => sharedGrids([0, 1, 2], alice, p).filter(Boolean).length === 1)!;
    const two = pts.find((p) => sharedGrids([0, 1, 2], alice, p).filter(Boolean).length === 2)!;
    const vec = (b: { x: number; y: number }) => proximity(alice, b, [0, 1, 2], seededBytes(5)).tests.map((t) => t.equal);
    const v1 = vec(one), v2 = vec(two);
    expect([v1.length, v2.length]).toEqual([3, 3]);
    expect([v1.some(Boolean), v2.some(Boolean)]).toEqual([true, true]); // both NEAR: the OR cannot tell them apart
    expect(v1).not.toEqual(v2);
    const candidates = (pred: (t: (typeof MAP_TRIANGLES)[number]) => boolean) => MAP_TRIANGLES.filter(pred).length;
    const matchVec = (v: boolean[]) => (t: (typeof MAP_TRIANGLES)[number]) => [0, 1, 2].every((k) => sameCell(t.cells[k], cellOf(k as GridIndex, alice)) === v[k]);
    const orOnly = candidates((t) => [0, 1, 2].some((k) => sameCell(t.cells[k], cellOf(k as GridIndex, alice))));
    expect(candidates(matchVec(v1))).toBeLessThan(orOnly);
    expect(candidates(matchVec(v2))).toBeLessThan(orOnly);
  });
});

describe('review L3 — identity cancellation with valid nonzero scalars', () => {
  const x = 5n, a = 3n, r = 7n, s = 11n;
  const key = { x, h: gPow(x) };

  it('L3 Alice: r = −a/x makes c2 = g^(a + x·r) the identity; she draws a fresh r and sends a strict, valid query', () => {
    const rBad = mod(-a * inv(x));
    expect(isIdentity(encrypt(key.h, a, rBad).c2)).toBe(true);
    const q = aliceQuery(key, a, scalarsThen([rBad, r]));
    expect([q.r, q.draws]).toEqual([r, 2]);
    expect(() => fromWire(q.query.c)).not.toThrow();
  });

  it('L3 Bob, c1: t = −r·s makes c1^s·g^t the identity; he draws a fresh t and the verdict is still right', () => {
    const { query } = aliceQuery(key, a, scalarsThen([r]));
    for (const b of [a, a + 1n]) {
      const tBad = mod(-r * s);
      const { reply, trace } = bobRespond(query, b, scalarsThen([s, tBad, 13n]));
      expect([trace.s, trace.t, trace.draws]).toEqual([s, 13n, 2]);
      expect(aliceDecide(key, reply).equal).toBe(b === a);
    }
  });

  it('L3 Bob, c2: t with s(a − b) + x(r·s + t) ≡ 0 makes c2 the identity; he draws a fresh t and Alice reads NOT EQUAL', () => {
    const b = a + 2n;
    const { query } = aliceQuery(key, a, scalarsThen([r]));
    const tBad = mod(-(s * (a - b)) * inv(x) - r * s);
    const { reply, trace } = bobRespond(query, b, scalarsThen([s, tBad, 17n]));
    expect([trace.t, trace.draws]).toEqual([17n, 2]);
    expect(aliceDecide(key, reply).equal).toBe(false);
  });

  it('L3 FAIL-CLOSED: when every draw cancels, Bob refuses with a defined error and sends nothing', () => {
    const { query } = aliceQuery(key, a, scalarsThen([r]));
    const tBad = mod(-r * s);
    expect(() => bobRespond(query, a, scalarsThen([s, ...Array(MAX_DRAWS).fill(tBad)]))).toThrow(IdentityComponentError);
    expect(() => bobRespond(query, a, scalarsThen([s, ...Array(MAX_DRAWS).fill(tBad)]))).toThrow(IDENTITY_REFUSED);
    const rBad = mod(-a * inv(x));
    expect(() => aliceQuery(key, a, scalarsThen(Array(MAX_DRAWS).fill(rBad)))).toThrow(IdentityComponentError);
    // The wire format stays strict: the identity still has no encoding and is still refused on the way in.
    expect(() => encodePoint(IDENTITY)).toThrow();
    expect(() => decodePoint('00')).toThrow(PointError);
  });
});

describe('review L4 — the scalar distribution', () => {
  it('L4 scalarFrom is reduction, not rejection: its bias bound (n − 1)/2^384 is below 2^−128, and the boundary draws map as the formula says', () => {
    expect((N - 1n) * 2n ** 128n < 2n ** 384n).toBe(true);
    const bytes = (v: bigint) => Uint8Array.from(Buffer.from(v.toString(16).padStart(96, '0'), 'hex'));
    expect(scalarFrom(bytes(0n), 1n)).toBe(1n);
    expect(scalarFrom(bytes(N - 2n), 1n)).toBe(N - 1n);
    expect(scalarFrom(bytes(N - 1n), 1n)).toBe(1n); // wraps: this is where the (negligible) bias comes from
    expect(scalarFrom(bytes(2n ** 384n - 1n), 1n)).toBe(1n + ((2n ** 384n - 1n) % (N - 1n)));
  });
});
