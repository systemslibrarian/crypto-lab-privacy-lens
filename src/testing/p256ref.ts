/**
 * An independent P-256 for TESTS ONLY: affine BigInt arithmetic written from
 * the curve's definition in FIPS 186-5 / SEC 2 (y² = x³ − 3x + b over F_p),
 * sharing no code with @noble/curves. The unit and browser tests recompute the
 * page's ElGamal and PET arithmetic with it, so a bug in how the lab drives the
 * library cannot agree with itself. Never imported by the UI.
 */
export const P = 2n ** 256n - 2n ** 224n + 2n ** 192n + 2n ** 96n - 1n;
export const B = 0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604bn;
export const N = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n;
export const GX = 0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296n;
export const GY = 0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5n;

export type Aff = { x: bigint; y: bigint } | null; // null = identity
const m = (a: bigint, q = P): bigint => ((a % q) + q) % q;
function inv(a: bigint): bigint {
  let [r0, r1, s0, s1] = [m(a), P, 1n, 0n];
  while (r1 !== 0n) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
  }
  return m(s0);
}
export const G: Aff = { x: GX, y: GY };
export const onCurve = (p: Aff): boolean => p === null || m(p.y * p.y - (p.x * p.x * p.x - 3n * p.x + B)) === 0n;
export function add(a: Aff, b: Aff): Aff {
  if (a === null) return b;
  if (b === null) return a;
  if (a.x === b.x && m(a.y + b.y) === 0n) return null;
  const l = a.x === b.x ? m((3n * a.x * a.x - 3n) * inv(2n * a.y)) : m((b.y - a.y) * inv(b.x - a.x));
  const x = m(l * l - a.x - b.x);
  return { x, y: m(l * (a.x - x) - a.y) };
}
export const neg = (a: Aff): Aff => (a === null ? null : { x: a.x, y: m(-a.y) });
export function mul(a: Aff, k: bigint): Aff {
  let e = m(k, N);
  let acc: Aff = null;
  let d = a;
  while (e > 0n) {
    if (e & 1n) acc = add(acc, d);
    d = add(d, d);
    e >>= 1n;
  }
  return acc;
}
const h64 = (v: bigint): string => v.toString(16).padStart(64, '0');
export const enc = (a: Aff): string => (a === null ? 'identity' : `04${h64(a.x)}${h64(a.y)}`);
export const dec = (h: string): Aff => (h === 'identity' ? null : { x: BigInt(`0x${h.slice(2, 66)}`), y: BigInt(`0x${h.slice(66)}`) });
