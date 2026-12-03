// Charge-carrier relations for the "voltage, current and resistance" lesson. SI in and out. Pure TypeScript.

import { CONSTANTS } from "../units.ts";

/**
 * Free-electron density of copper, m⁻³: one conduction electron per atom (8.49 × 10²⁸ m⁻³, the standard textbook
 * value from copper's density 8.96 g/cm³ and molar mass 63.55 g/mol).
 */
export const COPPER_ELECTRON_DENSITY = 8.49e28;

/** Electrons per second passing any cross-section for a current I: N = I / e. */
export const electronsPerSecond = (i: number): number => Math.abs(i) / CONSTANTS.q;

/** Charge moved in a time t by a steady current: Q = I·t (C). */
export const chargeMoved = (i: number, t: number): number => i * t;

/** Mean drift speed of the carriers: v = I / (n·e·A), m/s. NaN for a non-positive area or density. */
export const driftVelocity = (i: number, area: number, n: number = COPPER_ELECTRON_DENSITY): number =>
  area > 0 && n > 0 ? Math.abs(i) / (n * CONSTANTS.q * area) : Number.NaN;

/** Resistance of a uniform conductor: R = ρ·L / A (Ω), ρ in Ω·m. */
export const resistanceOfConductor = (rho: number, length: number, area: number): number =>
  area > 0 ? (rho * length) / area : Number.NaN;

/** Resistivities at 20 °C, Ω·m (CRC Handbook values; nichrome varies with alloy). */
export const RESISTIVITY = {
  copper: 1.68e-8,
  aluminium: 2.65e-8,
  nichrome: 1.1e-6,
} as const;
