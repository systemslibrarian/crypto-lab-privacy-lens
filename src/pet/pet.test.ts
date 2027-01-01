import { createECDH } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decodePoint, encodePoint, gPow, isIdentity, N, POINT_REFUSED, PointError, scalarFrom, G, IDENTITY } from '../group/ec';
import { ctAdd, ctPow, decrypt, encrypt, keygen, toWire } from '../elgamal/exp';
import { aliceDecide, aliceQuery, bobFakeEqual, bobRespond, ndssProtocol1, S_ZERO_REFUSED } from './protocol';
import { proximity } from './proximity';
import { recoverUnblinded } from './unblinded';
import { encodeCell, type GridIndex } from '../grid/hex';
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
