/**
 * Exponential ("lifted") ElGamal on P-256 — Lipmaa's E_K(m; r) = (m·h^r, g^r)
 * with the message carried in the exponent, written here in the usual order:
 *
 *   key        x in [1, n−1] (negligible bias: group/ec.ts scalarFrom),  h = g^x
 *   Enc(m; r)  = (c1, c2) = (g^r, g^m · h^r)
 *   Dec(c)     = c2 / c1^x = g^m            (no discrete log is taken)
 *
 * It is additively homomorphic: Enc(a; r)·Enc(b; t) = Enc(a + b; r + t), and
 * Enc(m; r)^s = Enc(s·m; s·r). Decryption returns the GROUP ELEMENT g^m;
 * the private equality test only ever asks whether that element is the
 * identity, which is why no discrete logarithm is ever needed (brief fact 2b).
 *
 * Wire form: { c1, c2 }, each the 130-hex-digit SEC 1 uncompressed point.
 */
import { add, decodePoint, encodePoint, gPow, mul, scalarFrom, sub, webRandom, type Point, type RandomBytes } from '../group/ec';

export interface KeyPair { readonly x: bigint; readonly h: Point }
export interface Ciphertext { readonly c1: Point; readonly c2: Point }
export interface WireCiphertext { readonly c1: string; readonly c2: string }

export function keygen(random: RandomBytes = webRandom): KeyPair {
  const x = scalarFrom(random(48), 1n);
  return { x, h: gPow(x) };
}

/** Enc(m; r) = (g^r, g^m·h^r). r must be nonzero: r = 0 would put g^m in the clear. */
export function encrypt(h: Point, m: bigint, r: bigint): Ciphertext {
  if (r === 0n) throw new RangeError('encryption randomness r must be nonzero');
  return { c1: gPow(r), c2: add(gPow(m), mul(h, r)) };
}

/** Dec(c) = c2 − x·c1 = g^m (additive notation for the curve). */
export const decrypt = (x: bigint, c: Ciphertext): Point => sub(c.c2, mul(c.c1, x));

/** Enc(a)·Enc(b) = Enc(a + b). */
export const ctAdd = (a: Ciphertext, b: Ciphertext): Ciphertext => ({ c1: add(a.c1, b.c1), c2: add(a.c2, b.c2) });
/** Enc(m)^s = Enc(s·m). */
export const ctPow = (c: Ciphertext, s: bigint): Ciphertext => ({ c1: mul(c.c1, s), c2: mul(c.c2, s) });

export const toWire = (c: Ciphertext): WireCiphertext => ({ c1: encodePoint(c.c1), c2: encodePoint(c.c2) });
/** Strict: both components must decode as points of P-256 (see group/ec.ts). */
export const fromWire = (w: WireCiphertext): Ciphertext => ({ c1: decodePoint(w.c1), c2: decodePoint(w.c2) });
