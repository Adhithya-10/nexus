// Analog and digital modulation for the communication laboratory. Educational models: ideal, noiseless, with
// carrier and message frequencies scaled down to the audio range so every cycle can be drawn. Pure TypeScript, SI.
//
// Every modulator samples at fs for n samples from t = 0 and returns the message, the unmodulated carrier and the
// modulated output together, on the same time base, so they can be drawn on one shared axis.
// Analog messages are a single tone x(t) = cos(2π·fm·t) of unit peak amplitude.

const TWO_PI = 2 * Math.PI;

export type ModulatedRecord = {
  readonly fs: number;
  readonly n: number;
  /** Message (analog: x(t); digital: the NRZ bit level 0/1 or the symbol stream), dimensionless. */
  readonly message: Float64Array;
  /** Unmodulated carrier Ac·cos(2π·fc·t), V. */
  readonly carrier: Float64Array;
  /** Modulated output s(t), V. */
  readonly output: Float64Array;
};

const carrierWave = (Ac: number, fc: number, fs: number, n: number): Float64Array => {
  const c = new Float64Array(n);
  for (let i = 0; i < n; i++) c[i] = Ac * Math.cos((TWO_PI * fc * i) / fs);
  return c;
};

const toneMessage = (fm: number, fs: number, n: number): Float64Array => {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.cos((TWO_PI * fm * i) / fs);
  return x;
};

// ---------- AM ----------

export type AmParams = { readonly Ac: number; readonly fc: number; readonly fm: number; /** modulation index m ≥ 0 */ readonly m: number };

export type AmResult = ModulatedRecord & {
  /** Upper envelope Ac·[1 + m·x(t)], V (negative where over-modulated). */
  readonly envelope: Float64Array;
  readonly overmodulated: boolean;
  readonly sidebands: ReadonlyArray<{ readonly frequency: number; readonly amplitude: number }>;
  /** Carrier line amplitude Ac. */
  readonly carrierAmplitude: number;
  /** Power efficiency η = m²/(2 + m²): sideband power / total power, tone message. */
  readonly efficiency: number;
  /** Bandwidth 2·fm. */
  readonly bandwidth: number;
};

/** Conventional (DSB-LC) AM: s(t) = Ac·[1 + m·x(t)]·cos(2π·fc·t). Sidebands at fc ± fm, amplitude m·Ac/2 each. */
export function am(p: AmParams, fs: number, n: number): AmResult {
  const message = toneMessage(p.fm, fs, n);
  const carrier = carrierWave(p.Ac, p.fc, fs, n);
  const output = new Float64Array(n);
  const envelope = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    envelope[i] = p.Ac * (1 + p.m * message[i]);
    output[i] = envelope[i] * Math.cos((TWO_PI * p.fc * i) / fs);
  }
  return {
    fs,
    n,
    message,
    carrier,
    output,
    envelope,
    overmodulated: p.m > 1,
    sidebands: [
      { frequency: p.fc - p.fm, amplitude: (p.m * p.Ac) / 2 },
      { frequency: p.fc + p.fm, amplitude: (p.m * p.Ac) / 2 },
    ],
    carrierAmplitude: p.Ac,
    efficiency: amEfficiency(p.m),
    bandwidth: 2 * p.fm,
  };
}

export const amEfficiency = (m: number): number => (m * m) / (2 + m * m);

// ---------- FM ----------

export type FmParams = { readonly Ac: number; readonly fc: number; readonly fm: number; /** peak deviation Δf, Hz */ readonly deviation: number };

export type AngleResult = ModulatedRecord & {
  /** Instantaneous frequency fi(t) = fc + (1/2π)·dφ/dt, Hz (analytic, at each sample instant). */
  readonly instFrequency: Float64Array;
  /** Modulation index β (FM: Δf/fm; PM: kp, the peak phase deviation in rad). */
  readonly beta: number;
  /** Peak frequency deviation, Hz. */
  readonly deviation: number;
  /** Carson's rule bandwidth 2(Δf + fm), Hz (≈ 98 % of the power). */
  readonly carson: number;
};

/** Carson bandwidth 2(Δf + fm). */
export const carsonBandwidth = (deviation: number, fm: number): number => 2 * (Math.abs(deviation) + fm);

/** FM with a tone message: s(t) = Ac·cos(2π·fc·t + β·sin(2π·fm·t)), β = Δf/fm; fi(t) = fc + Δf·cos(2π·fm·t). */
export function fm(p: FmParams, fs: number, n: number): AngleResult {
  const beta = p.fm > 0 ? p.deviation / p.fm : 0;
  const message = toneMessage(p.fm, fs, n);
  const carrier = carrierWave(p.Ac, p.fc, fs, n);
  const output = new Float64Array(n);
  const instFrequency = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    output[i] = p.Ac * Math.cos(TWO_PI * p.fc * t + beta * Math.sin(TWO_PI * p.fm * t));
    instFrequency[i] = p.fc + p.deviation * message[i];
  }
  return { fs, n, message, carrier, output, instFrequency, beta, deviation: Math.abs(p.deviation), carson: carsonBandwidth(p.deviation, p.fm) };
}

// ---------- PM ----------

export type PmParams = { readonly Ac: number; readonly fc: number; readonly fm: number; /** phase sensitivity kp, rad per unit message */ readonly kp: number };

/**
 * PM with a tone message x(t) = cos(2π·fm·t): s(t) = Ac·cos(2π·fc·t + kp·x(t)).
 * Peak phase deviation kp (rad); fi(t) = fc − kp·fm·sin(2π·fm·t), so the peak frequency deviation is kp·fm.
 */
export function pm(p: PmParams, fs: number, n: number): AngleResult {
  const message = toneMessage(p.fm, fs, n);
  const carrier = carrierWave(p.Ac, p.fc, fs, n);
  const output = new Float64Array(n);
  const instFrequency = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs;
    output[i] = p.Ac * Math.cos(TWO_PI * p.fc * t + p.kp * message[i]);
    instFrequency[i] = p.fc - p.kp * p.fm * Math.sin(TWO_PI * p.fm * t);
  }
  const deviation = Math.abs(p.kp * p.fm);
  return { fs, n, message, carrier, output, instFrequency, beta: Math.abs(p.kp), deviation, carson: carsonBandwidth(deviation, p.fm) };
}

// ---------- Bit source ----------

/**
 * Deterministic pseudo-random bits from a Fibonacci LFSR (maximal length): PRBS7 x⁷+x⁶+1, PRBS9 x⁹+x⁵+1,
 * PRBS15 x¹⁵+x¹⁴+1. Period 2^order − 1. The seed is the non-zero initial register.
 */
export function prbs(count: number, seed = 0x5a, order: 7 | 9 | 15 = 7): Uint8Array {
  const taps: Record<number, [number, number]> = { 7: [7, 6], 9: [9, 5], 15: [15, 14] };
  const [a, b] = taps[order];
  const mask = (1 << order) - 1;
  let reg = seed & mask || 1;
  const out = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const bit = ((reg >> (a - 1)) ^ (reg >> (b - 1))) & 1;
    out[i] = reg & 1;
    reg = ((reg << 1) | bit) & mask;
  }
  return out;
}

/** Index of the bit (or symbol) active at sample i. */
const symbolIndex = (i: number, fs: number, rate: number) => Math.floor((i * rate) / fs + 1e-9);

// ---------- Digital keying ----------

export type DigitalResult = ModulatedRecord & {
  readonly bits: Uint8Array;
  /** Bit rate Rb, bit/s. */
  readonly bitRate: number;
  /** Symbol rate, baud. */
  readonly symbolRate: number;
};

export type AskParams = { readonly Ac: number; readonly fc: number; readonly bitRate: number; /** amplitude for a 0 as a fraction of Ac; 0 = OOK */ readonly lowLevel: number };

/** ASK: s(t) = Ac·a(t)·cos(2π·fc·t) with a = 1 for a 1 bit and lowLevel for a 0 (OOK when lowLevel = 0). */
export function ask(p: AskParams, bits: Uint8Array, fs: number, n: number): DigitalResult {
  const message = new Float64Array(n);
  const carrier = carrierWave(p.Ac, p.fc, fs, n);
  const output = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const b = bits[symbolIndex(i, fs, p.bitRate) % bits.length];
    message[i] = b;
    output[i] = (b ? 1 : p.lowLevel) * carrier[i];
  }
  return { fs, n, message, carrier, output, bits, bitRate: p.bitRate, symbolRate: p.bitRate };
}

export type FskParams = { readonly Ac: number; /** tone for a 0, Hz */ readonly f0: number; /** tone for a 1, Hz */ readonly f1: number; readonly bitRate: number };

/** Binary continuous-phase FSK: the phase accumulates 2π·f_b/fs per sample, so it never jumps at a bit edge. */
export function fsk(p: FskParams, bits: Uint8Array, fs: number, n: number): DigitalResult & { readonly instFrequency: Float64Array } {
  const message = new Float64Array(n);
  const fcMid = (p.f0 + p.f1) / 2;
  const carrier = carrierWave(p.Ac, fcMid, fs, n);
  const output = new Float64Array(n);
  const instFrequency = new Float64Array(n);
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const b = bits[symbolIndex(i, fs, p.bitRate) % bits.length];
    const f = b ? p.f1 : p.f0;
    message[i] = b;
    instFrequency[i] = f;
    output[i] = p.Ac * Math.cos(phase);
    phase += (TWO_PI * f) / fs;
    if (phase > TWO_PI) phase -= TWO_PI;
  }
  return { fs, n, message, carrier, output, bits, bitRate: p.bitRate, symbolRate: p.bitRate, instFrequency };
}

export type PskParams = { readonly Ac: number; readonly fc: number; readonly bitRate: number };

export type ConstellationPoint = { readonly i: number; readonly q: number; readonly bits: string; readonly phaseDeg: number };

/** BPSK points: bit 1 → phase 0 (I = +1), bit 0 → phase π (I = −1). */
export const BPSK_POINTS: ReadonlyArray<ConstellationPoint> = [
  { i: 1, q: 0, bits: "1", phaseDeg: 0 },
  { i: -1, q: 0, bits: "0", phaseDeg: 180 },
];

/**
 * QPSK Gray map, two bits b0 b1 per symbol: I = (1 − 2·b0)/√2, Q = (1 − 2·b1)/√2.
 * 00 → 45°, 10 → 135°, 11 → 225°, 01 → 315°: neighbouring points differ in one bit.
 */
export function qpskMap(b0: number, b1: number): ConstellationPoint {
  const i = (1 - 2 * (b0 & 1)) / Math.SQRT2;
  const q = (1 - 2 * (b1 & 1)) / Math.SQRT2;
  let ph = (Math.atan2(q, i) * 180) / Math.PI;
  if (ph < 0) ph += 360;
  return { i, q, bits: `${b0 & 1}${b1 & 1}`, phaseDeg: ph };
}

export const QPSK_POINTS: ReadonlyArray<ConstellationPoint> = [qpskMap(0, 0), qpskMap(1, 0), qpskMap(1, 1), qpskMap(0, 1)];

export type PskResult = DigitalResult & {
  /** I and Q baseband levels at each sample. */
  readonly iBase: Float64Array;
  readonly qBase: Float64Array;
  /** The transmitted symbols in order (whole symbols inside the record). */
  readonly symbols: ReadonlyArray<ConstellationPoint>;
  /** Samples per symbol. */
  readonly samplesPerSymbol: number;
};

/** BPSK: s(t) = Ac·d·cos(2π·fc·t), d = +1 for a 1 bit (phase 0) and −1 for a 0 bit (phase π). */
export function bpsk(p: PskParams, bits: Uint8Array, fs: number, n: number): PskResult {
  const message = new Float64Array(n);
  const carrier = carrierWave(p.Ac, p.fc, fs, n);
  const output = new Float64Array(n);
  const iBase = new Float64Array(n);
  const qBase = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const b = bits[symbolIndex(i, fs, p.bitRate) % bits.length];
    const d = b ? 1 : -1;
    message[i] = b;
    iBase[i] = d;
    output[i] = d * carrier[i];
  }
  const count = Math.floor((n * p.bitRate) / fs);
  const symbols = Array.from({ length: count }, (_, k) => BPSK_POINTS[bits[k % bits.length] ? 0 : 1]);
  return { fs, n, message, carrier, output, bits, bitRate: p.bitRate, symbolRate: p.bitRate, iBase, qBase, symbols, samplesPerSymbol: fs / p.bitRate };
}

/**
 * QPSK (Gray coded): s(t) = Ac·[I·cos(2π·fc·t) − Q·sin(2π·fc·t)], symbol rate Rb/2, each symbol from bits (2k, 2k+1).
 * The carrier phase of a symbol is atan2(Q, I). `message` holds the symbol index 0..3 in Gray order (00, 01, 11, 10).
 */
export function qpsk(p: PskParams, bits: Uint8Array, fs: number, n: number): PskResult {
  const symbolRate = p.bitRate / 2;
  const message = new Float64Array(n);
  const carrier = carrierWave(p.Ac, p.fc, fs, n);
  const output = new Float64Array(n);
  const iBase = new Float64Array(n);
  const qBase = new Float64Array(n);
  const L = bits.length - (bits.length % 2);
  for (let i = 0; i < n; i++) {
    const k = symbolIndex(i, fs, symbolRate);
    const b0 = bits[(2 * k) % L];
    const b1 = bits[(2 * k + 1) % L];
    const pt = qpskMap(b0, b1);
    const t = i / fs;
    iBase[i] = pt.i;
    qBase[i] = pt.q;
    message[i] = b0 * 2 + (b0 ^ b1); // 00→0, 01→1, 11→2, 10→3
    output[i] = p.Ac * (pt.i * Math.cos(TWO_PI * p.fc * t) - pt.q * Math.sin(TWO_PI * p.fc * t));
  }
  const count = Math.floor((n * symbolRate) / fs);
  const symbols = Array.from({ length: count }, (_, k) => qpskMap(bits[(2 * k) % L], bits[(2 * k + 1) % L]));
  return { fs, n, message, carrier, output, bits, bitRate: p.bitRate, symbolRate, iBase, qBase, symbols, samplesPerSymbol: fs / symbolRate };
}

/**
 * Coherent correlation receiver for PSK: for each whole symbol, I = (2/(Ac·L))·Σ s·cos, Q = −(2/(Ac·L))·Σ s·sin over
 * its L samples. Recovers the transmitted constellation point from the modulated samples themselves (exact when the
 * symbol holds a whole number of carrier cycles; otherwise a small double-frequency residue remains).
 */
export function demodulateIQ(output: ArrayLike<number>, Ac: number, fc: number, fs: number, symbolRate: number): Array<{ i: number; q: number }> {
  const sps = fs / symbolRate;
  const count = Math.floor(output.length / sps + 1e-9);
  const res: Array<{ i: number; q: number }> = [];
  for (let k = 0; k < count; k++) {
    const a = Math.round(k * sps);
    const b = Math.round((k + 1) * sps);
    let si = 0;
    let sq = 0;
    for (let j = a; j < b; j++) {
      const w = (TWO_PI * fc * j) / fs;
      si += output[j] * Math.cos(w);
      sq -= output[j] * Math.sin(w);
    }
    const L = b - a;
    res.push({ i: (2 * si) / (Ac * L), q: (2 * sq) / (Ac * L) });
  }
  return res;
}
