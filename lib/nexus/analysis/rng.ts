// Seeded pseudo-random numbers for repeatable analyses (Monte Carlo, sampled tolerance runs).
//
// Generator: sfc32 (Chris Doty-Humphrey's Small Fast Counting generator, 128-bit state), its four state words filled
// from the 32-bit seed by splitmix32, then 12 outputs discarded. Same seed → the same sequence on every JavaScript engine
// (only 32-bit integer arithmetic and Math.imul are used). Not cryptographic.
//
// Distributions:
//   uniform(a, b)          a + (b − a)·u, u ∈ [0, 1) with 32-bit resolution.
//   normal(μ, σ)           Box–Muller: z = √(−2 ln u₁)·cos(2π u₂), u₁ ∈ (0, 1]. The paired sine value is cached and
//                          returned by the next call, so two consecutive normals cost one pair of uniforms.
//   truncNormal(μ, σ, k)   a normal truncated to [μ − kσ, μ + kσ] by rejection (redraw until inside). The acceptance
//                          rate is erf(k/√2): 68 % at k = 1, 99.7 % at k = 3. k must be in [TRUNC_SIGMAS_MIN, TRUNC_SIGMAS_MAX].

export type Rng = {
  /** The seed it was created with (as an unsigned 32-bit integer). */
  readonly seed: number;
  /** Uniform in [0, 1). */
  next(): number;
  uniform(a: number, b: number): number;
  normal(mu: number, sigma: number): number;
  truncNormal(mu: number, sigma: number, k: number): number;
};

export const TRUNC_SIGMAS_MIN = 1;
export const TRUNC_SIGMAS_MAX = 6;

/** Is `seed` an acceptable seed: an integer in [0, 2³² − 1]? */
export const validSeed = (seed: unknown): seed is number => typeof seed === "number" && Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff;

function splitmix32(a: number): () => number {
  let s = a >>> 0;
  return () => {
    s = (s + 0x9e3779b9) | 0;
    let z = s;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return (z ^ (z >>> 16)) >>> 0;
  };
}

export function createRng(seed: number): Rng {
  if (!validSeed(seed)) throw new Error(`Seed must be an integer from 0 to 4294967295 (got ${String(seed)}).`);
  const sm = splitmix32(seed);
  let a = sm();
  let b = sm();
  let c = sm();
  let d = sm();
  const raw = (): number => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 12; i++) raw();
  const next = () => raw() / 4294967296;
  let spare: number | null = null;
  const stdNormal = (): number => {
    if (spare !== null) {
      const z = spare;
      spare = null;
      return z;
    }
    const u1 = 1 - next(); // (0, 1]: log never sees 0
    const u2 = next();
    const r = Math.sqrt(-2 * Math.log(u1));
    spare = r * Math.sin(2 * Math.PI * u2);
    return r * Math.cos(2 * Math.PI * u2);
  };
  return {
    seed,
    next,
    uniform: (lo, hi) => lo + (hi - lo) * next(),
    normal: (mu, sigma) => mu + sigma * stdNormal(),
    truncNormal(mu, sigma, k) {
      if (!(k >= TRUNC_SIGMAS_MIN && k <= TRUNC_SIGMAS_MAX)) throw new Error(`Truncation must be ${TRUNC_SIGMAS_MIN} to ${TRUNC_SIGMAS_MAX} standard deviations (got ${k}).`);
      for (;;) {
        const z = stdNormal();
        if (Math.abs(z) <= k) return mu + sigma * z;
      }
    },
  };
}
