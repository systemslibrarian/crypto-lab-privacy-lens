/**
 * The private equality test (PET): Lipmaa's homomorphic PET (ASIACRYPT 2003,
 * Protocol 3), in the asymmetric two-message form Narayanan et al. use for
 * proximity testing (NDSS 2011, §3.1 "Protocol 1"):
 *
 *   Alice (chooser)   x, h = g^x;  r uniform nonzero;  sends pk = h and
 *                     c = Enc(a; r) = (g^r, g^a·h^r).
 *   Bob (sender)      checks pk and both points of c are points of P-256; draws
 *                     s and t uniform nonzero; replies with the fresh encryption
 *                       c' = (c · Enc(−b; 0))^s · Enc(0; t)
 *                          = (c1^s · g^t,  (c2 · g^−b)^s · h^t)
 *                          = Enc(s·(a − b); s·r + t).
 *   Alice             decrypts m = g^{s(a−b)} and says EQUAL exactly when m is
 *                     the identity. Bob learns nothing; Alice learns a = b or,
 *                     when a ≠ b, a uniformly random NON-identity element
 *                     (s is uniform over the nonzero scalars and n is prime).
 *
 * Narayanan et al. encode the location as h^a instead of g^a, which saves one
 * exponentiation; the result Alice tests (identity or not) is the same. The
 * unit tests run both forms and check they agree.
 *
 * Invariant 1 (module boundary): bobRespond receives Alice's message only as
 * the strings of its wire form, and Bob's own cell. There is no parameter
 * through which Alice's a could reach Bob.
 * Invariant 2: the verdict is computed by DECRYPTION (aliceDecide), never by
 * comparing plaintexts.
 */
import { decodePoint, encodePoint, gPow, mul, add, isIdentity, scalarFrom, sub, webRandom, N, type Point, type RandomBytes } from '../group/ec';
import { decrypt, encrypt, fromWire, toWire, type Ciphertext, type KeyPair, type WireCiphertext } from '../elgamal/exp';

/** Alice's first message, exactly as it travels. */
export interface PetQuery { readonly pk: string; readonly c: WireCiphertext }

export const S_ZERO_REFUSED = 'REFUSED — Bob’s blinding factor s is 0: the reply would decrypt to the identity whatever the cells, so every answer would read EQUAL.';

/** How Bob chooses s. 'random' is the protocol; a fixed scalar exists only for the broken-mode exhibit and the refusal test. */
export type BlindingChoice = 'random' | bigint;

export interface BobTrace { readonly s: bigint; readonly t: bigint }

export function aliceQuery(key: KeyPair, a: bigint, random: RandomBytes = webRandom): { query: PetQuery; r: bigint } {
  const r = scalarFrom(random(48), 1n);
  const c = encrypt(key.h, a, r);
  return { query: { pk: encodePoint(key.h), c: toWire(c) }, r };
}

/**
 * Bob's reply. Fails closed: a public key or ciphertext component that is not
 * a point of P-256 is refused (PointError), and s = 0 is refused.
 */
export function bobRespond(query: PetQuery, b: bigint, random: RandomBytes = webRandom, blinding: BlindingChoice = 'random'): { reply: WireCiphertext; trace: BobTrace } {
  const h = decodePoint(query.pk);
  const c = fromWire(query.c);
  const s = blinding === 'random' ? scalarFrom(random(48), 1n) : blinding;
  if (((s % N) + N) % N === 0n) throw new RangeError(S_ZERO_REFUSED);
  const t = scalarFrom(random(48), 1n);
  // (c2 · g^−b)^s · h^t and c1^s · g^t
  const c1 = add(mul(c.c1, s), gPow(t));
  const c2 = add(mul(sub(c.c2, gPow(b)), s), mul(h, t));
  return { reply: { c1: encodePoint(c1), c2: encodePoint(c2) }, trace: { s, t } };
}

/**
 * A MALICIOUS Bob (outside the semi-honest model the page assumes): ignore the
 * query and reply (g^u, h^u) for a random u. It is a valid encryption of 0, so
 * Alice reads EQUAL whatever the cells. Narayanan et al. point this out for
 * Protocol 1; stopping it needs proofs that the reply is well formed, which
 * this page names and does not build.
 */
export function bobFakeEqual(query: PetQuery, random: RandomBytes = webRandom): { reply: WireCiphertext; trace: BobTrace } {
  const h = decodePoint(query.pk);
  fromWire(query.c);
  const u = scalarFrom(random(48), 1n);
  return { reply: { c1: encodePoint(gPow(u)), c2: encodePoint(mul(h, u)) }, trace: { s: u, t: 0n } };
}

/** Alice's verdict: decrypt and test for the identity. Strict parsing of the reply. */
export function aliceDecide(key: KeyPair, reply: WireCiphertext): { equal: boolean; m: Point } {
  const c: Ciphertext = fromWire(reply);
  const m = decrypt(key.x, c);
  return { equal: isIdentity(m), m };
}

/** The result as Alice sees it: the identity has no 65-byte encoding, so it is shown by name. */
export const describeResult = (m: Point): string => (isIdentity(m) ? 'identity' : encodePoint(m));

/** Narayanan et al.'s h-encoding of Protocol 1, for the cross-check: C_a = (g^r, h^{a+r}), C_b = (g1^s·g^t, g2^s·h^{t−s·b}). Alice tests g2'/g1'^x = 1. */
export function ndssProtocol1(key: KeyPair, a: bigint, b: bigint, r: bigint, s: bigint, t: bigint): boolean {
  const g1 = gPow(r);
  const g2 = mul(key.h, a + r);
  const u1 = add(mul(g1, s), gPow(t));
  const u2 = add(mul(g2, s), mul(key.h, t - s * b));
  return isIdentity(sub(u2, mul(u1, key.x)));
}
