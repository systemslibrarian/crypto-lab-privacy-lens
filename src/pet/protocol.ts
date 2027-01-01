/**
 * The private equality test (PET): Lipmaa's homomorphic PET (ASIACRYPT 2003,
 * Protocol 3), in the asymmetric two-message form Narayanan et al. use for
 * proximity testing (NDSS 2011, §3.1 "Protocol 1"):
 *
 *   Alice (chooser)   x, h = g^x;  r random nonzero;  sends pk = h and
 *                     c = Enc(a; r) = (g^r, g^a·h^r).
 *   Bob (sender)      checks pk and both points of c are points of P-256; draws
 *                     s and t random nonzero; replies with the fresh encryption
 *                       c' = (c · Enc(−b; 0))^s · Enc(0; t)
 *                          = (c1^s · g^t,  (c2 · g^−b)^s · h^t)
 *                          = Enc(s·(a − b); s·r + t).
 *   Alice             decrypts m = g^{s(a−b)} and says EQUAL exactly when m is
 *                     the identity. Under DDH, with both parties semi-honest,
 *                     Bob learns no plaintext information about a; Alice learns
 *                     a = b or, when a ≠ b, a NON-identity element within 2^−128
 *                     of uniform (s is drawn with negligible bias over the
 *                     nonzero scalars, and n is prime).
 *
 * Every random scalar here comes from group/ec.ts scalarFrom: 48 bytes reduced
 * mod (n − 1), so its distribution has negligible bias (below 2^−128), not
 * exact uniformity (review L4, 2027-01-01).
 *
 * IDENTITY CANCELLATION (review L3). The wire format has no encoding for the
 * identity, so a component that comes out as the identity cannot be sent.
 * With valid nonzero scalars that still happens when exponents cancel: Alice's
 * c2 = g^(a + x·r) when a + x·r ≡ 0, Bob's c1' = g^(r·s + t) when r·s + t ≡ 0,
 * his c2' when s(a − b) + x(r·s + t) ≡ 0 — each with probability about 2^−256.
 * The party then draws fresh randomness (Alice a new r; Bob a new t, keeping
 * s), up to MAX_DRAWS times, and otherwise REFUSES with IDENTITY_REFUSED. The
 * strict wire format is unchanged.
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

/** Fresh-randomness attempts before a party refuses to send a ciphertext with an identity component. */
export const MAX_DRAWS = 4;
export const IDENTITY_REFUSED = `REFUSED — a ciphertext component cancelled to the identity on ${MAX_DRAWS} fresh draws in a row, and the identity has no encoding on the wire. Nothing was sent.`;
/** A party could not produce a ciphertext without an identity component (review L3). */
export class IdentityComponentError extends Error {
  constructor() {
    super(IDENTITY_REFUSED);
    this.name = 'IdentityComponentError';
  }
}

export interface BobTrace { readonly s: bigint; readonly t: bigint; /** t values drawn, 1 unless a component cancelled. */ readonly draws: number }

export function aliceQuery(key: KeyPair, a: bigint, random: RandomBytes = webRandom): { query: PetQuery; r: bigint; draws: number } {
  for (let draws = 1; draws <= MAX_DRAWS; draws++) {
    const r = scalarFrom(random(48), 1n);
    const c = encrypt(key.h, a, r);
    // c1 = g^r is never the identity (1 ≤ r < n); c2 = g^(a + x·r) is when a + x·r ≡ 0 (mod n).
    if (!isIdentity(c.c1) && !isIdentity(c.c2)) return { query: { pk: encodePoint(key.h), c: toWire(c) }, r, draws };
  }
  throw new IdentityComponentError();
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
  for (let draws = 1; draws <= MAX_DRAWS; draws++) {
    const t = scalarFrom(random(48), 1n);
    // (c2 · g^−b)^s · h^t and c1^s · g^t
    const c1 = add(mul(c.c1, s), gPow(t));
    const c2 = add(mul(sub(c.c2, gPow(b)), s), mul(h, t));
    if (!isIdentity(c1) && !isIdentity(c2)) return { reply: { c1: encodePoint(c1), c2: encodePoint(c2) }, trace: { s, t, draws } };
  }
  throw new IdentityComponentError();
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
  return { reply: { c1: encodePoint(gPow(u)), c2: encodePoint(mul(h, u)) }, trace: { s: u, t: 0n, draws: 1 } };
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
