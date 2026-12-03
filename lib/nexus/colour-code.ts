// Resistor colour code (IEC 60062): 4-band (2 digits), 5-band (3 digits) and 6-band (3 digits + tempco).
// Shared by the Toolkit's decoder/encoder and the colour-code lesson. Pure functions, SI ohms.

export type BandColour =
  | "black" | "brown" | "red" | "orange" | "yellow" | "green" | "blue" | "violet" | "grey" | "white" | "gold" | "silver" | "none";

export type ColourInfo = {
  readonly id: BandColour;
  readonly name: string;
  /** Display colour for drawing bands. */
  readonly hex: string;
  readonly digit?: number;
  /** Multiplier exponent: value × 10^exp. */
  readonly multiplierExp?: number;
  /** Tolerance as a fraction (0.01 = ±1 %). */
  readonly tolerance?: number;
  /** Temperature coefficient, ppm/K (6-band). */
  readonly tempco?: number;
};

export const COLOURS: Readonly<Record<BandColour, ColourInfo>> = {
  black: { id: "black", name: "Black", hex: "#111111", digit: 0, multiplierExp: 0, tempco: 250 },
  brown: { id: "brown", name: "Brown", hex: "#7a4a24", digit: 1, multiplierExp: 1, tolerance: 0.01, tempco: 100 },
  red: { id: "red", name: "Red", hex: "#d8312b", digit: 2, multiplierExp: 2, tolerance: 0.02, tempco: 50 },
  orange: { id: "orange", name: "Orange", hex: "#f08a1c", digit: 3, multiplierExp: 3, tolerance: 0.0005, tempco: 15 },
  yellow: { id: "yellow", name: "Yellow", hex: "#f4d21f", digit: 4, multiplierExp: 4, tolerance: 0.0002, tempco: 25 },
  green: { id: "green", name: "Green", hex: "#2e9d4a", digit: 5, multiplierExp: 5, tolerance: 0.005, tempco: 20 },
  blue: { id: "blue", name: "Blue", hex: "#2a6fdb", digit: 6, multiplierExp: 6, tolerance: 0.0025, tempco: 10 },
  violet: { id: "violet", name: "Violet", hex: "#8a3fc4", digit: 7, multiplierExp: 7, tolerance: 0.001, tempco: 5 },
  grey: { id: "grey", name: "Grey", hex: "#8c8f94", digit: 8, multiplierExp: 8, tolerance: 0.0001, tempco: 1 },
  white: { id: "white", name: "White", hex: "#f2f2f2", digit: 9, multiplierExp: 9 },
  gold: { id: "gold", name: "Gold", hex: "#d4a64a", multiplierExp: -1, tolerance: 0.05 },
  silver: { id: "silver", name: "Silver", hex: "#c3c7cc", multiplierExp: -2, tolerance: 0.1 },
  none: { id: "none", name: "None", hex: "transparent", tolerance: 0.2 },
};

export const DIGIT_COLOURS: ReadonlyArray<BandColour> = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey", "white"];
export const MULTIPLIER_COLOURS: ReadonlyArray<BandColour> = [...DIGIT_COLOURS, "gold", "silver"];
export const TOLERANCE_COLOURS: ReadonlyArray<BandColour> = ["brown", "red", "green", "blue", "violet", "grey", "orange", "yellow", "gold", "silver", "none"];
export const TEMPCO_COLOURS: ReadonlyArray<BandColour> = ["black", "brown", "red", "orange", "yellow", "green", "blue", "violet", "grey"];

export type BandCount = 4 | 5 | 6;

export type Decoded = {
  readonly ohms: number;
  readonly tolerance: number;
  readonly min: number;
  readonly max: number;
  readonly tempco?: number;
};

export type DecodeResult = { readonly ok: true; readonly value: Decoded } | { readonly ok: false; readonly error: string };

/**
 * Decodes bands read left to right (tolerance band last, or tempco last for 6-band).
 * 4-band: d d × tol · 5-band: d d d × tol · 6-band: d d d × tol tempco.
 */
export function decodeBands(bands: ReadonlyArray<BandColour>): DecodeResult {
  const n = bands.length;
  if (n !== 4 && n !== 5 && n !== 6) return { ok: false, error: "Choose 4, 5 or 6 bands" };
  const nd = n === 4 ? 2 : 3;
  let digits = 0;
  for (let k = 0; k < nd; k++) {
    const d = COLOURS[bands[k]].digit;
    if (d === undefined) return { ok: false, error: `Band ${k + 1} must be a digit colour (black to white)` };
    digits = digits * 10 + d;
  }
  const mult = COLOURS[bands[nd]].multiplierExp;
  if (mult === undefined) return { ok: false, error: `Band ${nd + 1} must be a multiplier colour` };
  const tol = COLOURS[bands[nd + 1]].tolerance;
  if (tol === undefined) return { ok: false, error: `Band ${nd + 2} is not a tolerance colour` };
  let tempco: number | undefined;
  if (n === 6) {
    tempco = COLOURS[bands[5]].tempco;
    if (tempco === undefined) return { ok: false, error: "Band 6 is not a temperature-coefficient colour" };
  }
  // Integer digits × 10^exp, rounded to remove binary noise (e.g. 47 × 0.1).
  const ohms = Number((digits * 10 ** mult).toPrecision(12));
  return { ok: true, value: { ohms, tolerance: tol, min: ohms * (1 - tol), max: ohms * (1 + tol), tempco } };
}

export type EncodeResult = { readonly ok: true; readonly bands: BandColour[]; readonly exact: boolean; readonly encoded: number } | { readonly ok: false; readonly error: string };

/**
 * Encodes a resistance into bands. 4-band keeps 2 significant digits, 5/6-band keep 3. If the value needs more
 * digits it is rounded and `exact` is false. Fails outside the code's range (multiplier silver … white).
 */
export function encodeResistance(ohms: number, count: BandCount = 4, tolerance: BandColour = "gold", tempco: BandColour = "brown"): EncodeResult {
  if (!Number.isFinite(ohms) || ohms <= 0) return { ok: false, error: "Resistance must be greater than zero" };
  if (COLOURS[tolerance].tolerance === undefined) return { ok: false, error: "Not a tolerance colour" };
  const nd = count === 4 ? 2 : 3;
  let exp = Math.floor(Math.log10(ohms)) - (nd - 1);
  let digits = Math.round(ohms / 10 ** exp);
  if (digits >= 10 ** nd) {
    digits = Math.round(digits / 10);
    exp += 1;
  }
  if (exp < -2 || exp > 9) return { ok: false, error: "Outside the colour code's range" };
  const ds = String(digits).padStart(nd, "0").split("").map(Number);
  const bands: BandColour[] = [...ds.map((d) => DIGIT_COLOURS[d]), exp === -1 ? "gold" : exp === -2 ? "silver" : DIGIT_COLOURS[exp], tolerance];
  if (count === 6) bands.push(tempco);
  const encoded = Number((digits * 10 ** exp).toPrecision(12));
  return { ok: true, bands, exact: Math.abs(encoded - ohms) <= Math.abs(ohms) * 1e-9, encoded };
}
