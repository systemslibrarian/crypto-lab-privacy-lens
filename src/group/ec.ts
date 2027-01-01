/**
 * The prime-order group: NIST P-256 (FIPS 186-5 / SEC 2), through @noble/curves.
 *
 * Why P-256 and not a safe-prime subgroup (§0): the private equality test needs
 * a cyclic group of public PRIME order in which DDH is believed hard (Lipmaa,
 * ASIACRYPT 2003, Theorem 4(a); Narayanan et al., NDSS 2011, Protocol 1). P-256
 * has prime order n and cofactor 1, so every point that is on the curve and not
 * the identity is in the group, and a 2048-bit safe-prime group would make each
 * exponentiation about a hundred times slower in the browser. The curve
 * arithmetic is the vetted library's; the ElGamal and PET layers on top are
 * written out by hand in elgamal/exp.ts and pet/protocol.ts.
 *
 * Encoding (batch requirement 4): a group element crosses a module boundary as
 * its SEC 1 UNCOMPRESSED encoding, 65 bytes 0x04 ‖ X ‖ Y, as lowercase hex.
 * decodePoint() is the only way in: it refuses any other length or prefix, a
 * point that is not on the curve, and the identity (which has no 65-byte form).
 */
import { p256 } from '@noble/curves/nist.js';

export type Point = InstanceType<typeof p256.Point>;
export const Point = p256.Point;
/** The group order n (prime). */
export const N: bigint = p256.Point.Fn.ORDER;
/** The generator G of FIPS 186-5 / SEC 2. */
export const G: Point = p256.Point.BASE;
export const IDENTITY: Point = p256.Point.ZERO;

export const mod = (a: bigint): bigint => ((a % N) + N) % N;

/** k·P with k reduced mod n; 0·P is the identity (the library refuses a 0 scalar in multiply). */
export function mul(P: Point, k: bigint): Point {
  const e = mod(k);
  return e === 0n ? IDENTITY : P.multiply(e);
}
/** g^k in multiplicative notation: k·G. */
export const gPow = (k: bigint): Point => mul(G, k);
export const add = (P: Point, Q: Point): Point => P.add(Q);
export const sub = (P: Point, Q: Point): Point => P.add(Q.negate());
export const isIdentity = (P: Point): boolean => P.is0();
export const equal = (P: Point, Q: Point): boolean => P.equals(Q);

const HEX = /^[0-9a-f]*$/;
export const toHex = (b: Uint8Array): string => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
export function fromHex(h: string): Uint8Array {
  if (h.length % 2 !== 0 || !HEX.test(h)) throw new TypeError('not lowercase hexadecimal');
  const out = new Uint8Array(h.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.slice(2 * i, 2 * i + 2), 16);
  return out;
}

/** SEC 1 uncompressed encoding, 130 hex digits. The identity has no such encoding and is refused. */
export function encodePoint(P: Point): string {
  if (P.is0()) throw new RangeError('the identity is not a valid ciphertext component');
  return toHex(P.toBytes(false));
}

export class PointError extends Error {}
export const POINT_REFUSED = 'REFUSED — not a point on P-256 (strict 65-byte uncompressed encoding required).';

/** Strict parsing at every module boundary: exact length, 0x04 prefix, on the curve, not the identity. */
export function decodePoint(h: string): Point {
  if (typeof h !== 'string' || h.length !== 130 || !h.startsWith('04') || !HEX.test(h)) throw new PointError(POINT_REFUSED);
  let P: Point;
  try {
    P = Point.fromBytes(fromHex(h));
    P.assertValidity();
  } catch {
    throw new PointError(POINT_REFUSED);
  }
  // Cofactor 1: on the curve and not the identity means in the prime-order group.
  if (P.is0()) throw new PointError(POINT_REFUSED);
  return P;
}

/**
 * A scalar in [lo, n − 1] from 48 random bytes by reduction: 384 uniform bits mod (n − lo).
 * NOT exactly uniform — its statistical distance from uniform is below (n − lo) / 2^384 < 2^−128,
 * a negligible bias (review L4, 2027-01-01). No rejection loop, so every draw costs exactly 48 bytes.
 */
export function scalarFrom(bytes: Uint8Array, lo: bigint): bigint {
  if (bytes.length !== 48) throw new RangeError('a scalar needs 48 random bytes');
  let x = 0n;
  for (const b of bytes) x = (x << 8n) | BigInt(b);
  return lo + (x % (N - lo));
}

export type RandomBytes = (n: number) => Uint8Array;
export const webRandom: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
