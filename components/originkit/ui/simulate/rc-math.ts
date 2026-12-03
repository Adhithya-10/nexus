// Exact analytic steady state of a first-order RC low-pass filter (Vin → R → Vout → C → ground).
// τ = RC, ωc = 1/τ, H(jω) = 1 / (1 + jωτ).

export type Shape = "sine" | "square";

export const TAU = 2 * Math.PI;

export function response(f: number, tau: number) {
  const wt = TAU * f * tau;
  const mag = 1 / Math.sqrt(1 + wt * wt);
  const phase = -Math.atan(wt); // radians
  return { mag, phase, db: 20 * Math.log10(mag) };
}

/** Peak of the square-wave steady state: Vp = A·tanh(T / 4τ). */
export const squarePeak = (A: number, f: number, tau: number) => A * Math.tanh(1 / (4 * f * tau));

/** Input and output at time t (s) in steady state. Input sine A·sin(ωt) or square +A on [0,T/2), −A on [T/2,T). */
export function sample(shape: Shape, A: number, f: number, tau: number, t: number) {
  if (shape === "sine") {
    const { mag, phase } = response(f, tau);
    const w = TAU * f;
    return { vin: A * Math.sin(w * t), vout: A * mag * Math.sin(w * t + phase) };
  }
  const T = 1 / f;
  const Vp = squarePeak(A, f, tau);
  const ph = ((t % T) + T) % T;
  if (ph < T / 2) return { vin: A, vout: A + (-Vp - A) * Math.exp(-ph / tau) };
  return { vin: -A, vout: -A + (Vp + A) * Math.exp(-(ph - T / 2) / tau) };
}

const PREFIX: [number, string][] = [
  [1e6, "M"], [1e3, "k"], [1, ""], [1e-3, "m"], [1e-6, "µ"], [1e-9, "n"], [1e-12, "p"],
];

/** SI prefix, 3 significant figures kept visible: 1.59 kHz, 100 µs, 847 mV, 1.00 kHz. */
export function si(v: number, unit: string) {
  if (!Number.isFinite(v)) return `— ${unit}`;
  if (v === 0) return `0 ${unit}`;
  const a = Math.abs(v);
  let i = PREFIX.findIndex(([s]) => a >= s * 0.9995);
  if (i < 0) i = PREFIX.length - 1;
  if (i > 0 && Math.abs(v / PREFIX[i][0]) >= 999.5) i -= 1;
  const [scale, p] = PREFIX[i];
  return `${(v / scale).toPrecision(3)} ${p}${unit}`;
}
