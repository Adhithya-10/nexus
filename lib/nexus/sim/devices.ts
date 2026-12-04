// NEXUS nonlinear device equations: pure functions in SI units, shared by the DC operating-point solver and (later)
// transient companion models and AC small-signal linearisation.
//
// Conventions
//   * Every terminal current is the current flowing INTO the device at that terminal (A). They sum to zero.
//   * A linearisation returns those currents and the Jacobian g[k][l] = ∂I_k/∂V_l with respect to the NODE voltages of
//     the terminals, in the device's terminal order (BJT: collector, base, emitter; MOSFET: drain, gate, source).
//     Because the currents depend only on voltage differences, every row of g sums to zero.
//   * Polarity p = +1 (NPN, NMOS) or −1 (PNP, PMOS). The equations are written once in the "N frame": every terminal
//     voltage is multiplied by p, the N-type equations are evaluated, and the currents are multiplied by p. The Jacobian
//     is unchanged by the mirror (p² = 1).
//
// BJT: transport-form Ebers–Moll (the DC core of SPICE's Gummel–Poon model without high injection, base-width
// modulation by V_BE (VAR), leakage diodes or ohmic resistances):
//   I_CC = Is·(exp(V_BE/Vt) − 1)                   forward transport current
//   I_EC = Is·(exp(V_BC/Vt) − 1)                   reverse transport current
//   q    = 1 − V_BC/VAF                            Early effect on the transport current (1 when VAF is 0 or ∞),
//                                                  SPICE Gummel–Poon's 1/q_b with VAR = ∞ and IKF = IKR = ∞
//   I_T  = (I_CC − I_EC)·q
//   I_C  = I_T − I_EC/βR − gmin·V_BC
//   I_B  = I_CC/βF + I_EC/βR + gmin·(V_BE + V_BC)
//   I_E  = −(I_C + I_B)
//   In forward-active operation (V_BC < 0) q = 1 + V_CB/VAF, so I_C grows linearly with V_CE: the Early effect.
//   q is floored at 0.01 (never reached with physical VAF and limited junction voltages) so it cannot change sign.
//
// MOSFET: level-1 Shichman–Hodges square law (SPICE LEVEL=1 with W = L, no body effect, no junction diodes):
//   β = KP (A/V², with W/L folded in), V_ov = V_GS − V_th (N frame: V_th = p·VTO, so a PMOS has VTO < 0)
//   cutoff      V_ov ≤ 0:          I_D = 0
//   triode      0 ≤ V_DS < V_ov:   I_D = β·(V_ov·V_DS − V_DS²/2)·(1 + λ·V_DS)
//   saturation  V_DS ≥ V_ov:       I_D = (β/2)·V_ov²·(1 + λ·V_DS)
//   The two branches and their derivatives are equal at V_DS = V_ov, so the model is continuous (C¹ in V_DS).
//   For V_DS < 0 the device is symmetric: drain and source swap roles (SPICE does the same).
//   gmin is added from drain to source; the gate draws no DC current.

/** Exponent above which exp() is continued linearly (overflow guard; the limiting below normally keeps us far away). */
export const EXP_LIM = 80;

export type Polarity = 1 | -1;

/** exp(x) with a linear continuation above EXP_LIM, and its derivative. */
function expLin(x: number): [number, number] {
  if (x > EXP_LIM) {
    const e = Math.exp(EXP_LIM);
    return [e * (1 + x - EXP_LIM), e];
  }
  const e = Math.exp(x);
  return [e, e];
}

// ---------- Newton step limiting (SPICE3 devsup.c) ----------

/** SPICE3 pnjlim: limits the junction-voltage step so the exponential cannot run away between iterations. */
export function pnjlim(vnew: number, vold: number, vt: number, vcr: number): number {
  if (vnew > vcr && Math.abs(vnew - vold) > 2 * vt) {
    if (vold > 0) {
      const arg = 1 + (vnew - vold) / vt;
      return arg > 0 ? vold + vt * Math.log(arg) : vcr;
    }
    return vt * Math.log(vnew / vt);
  }
  return vnew;
}

/** The critical voltage of a junction, Vt·ln(Vt/(√2·Is)): above it pnjlim starts limiting. */
export const junctionVcrit = (is: number, vt: number) => vt * Math.log(vt / (Math.SQRT2 * is));

/** SPICE3 DEVfetlim: limits the gate-source step of a FET around its threshold `vto` (N frame). */
export function fetlim(vnew: number, vold: number, vto: number): number {
  const vtsthi = Math.abs(2 * (vold - vto)) + 2;
  const vtstlo = vtsthi / 2 + 2;
  const vtox = vto + 3.5;
  const delv = vnew - vold;
  if (vold >= vto) {
    if (vold >= vtox) {
      if (delv <= 0) {
        if (vnew >= vtox) {
          if (-delv > vtstlo) vnew = vold - vtstlo;
        } else vnew = Math.max(vnew, vto + 2);
      } else if (delv >= vtsthi) vnew = vold + vtsthi;
    } else if (delv <= 0) vnew = Math.max(vnew, vto - 0.5);
    else vnew = Math.min(vnew, vto + 4);
  } else if (delv <= 0) {
    if (-delv > vtsthi) vnew = vold - vtsthi;
  } else {
    const vtemp = vto + 0.5;
    if (vnew <= vtemp) {
      if (delv > vtstlo) vnew = vold + vtstlo;
    } else vnew = vtemp;
  }
  return vnew;
}

/** SPICE3 DEVlimvds: limits the drain-source step of a FET. */
export function limvds(vnew: number, vold: number): number {
  if (vold >= 3.5) {
    if (vnew > vold) return Math.min(vnew, 3 * vold + 2);
    return vnew < 3.5 ? Math.max(vnew, 2) : vnew;
  }
  return vnew > vold ? Math.min(vnew, 4) : Math.max(vnew, -0.5);
}

// ---------- Shared result type ----------

/** Terminal currents INTO the device (A) and the Jacobian g[k][l] = ∂I_k/∂V_l (S) in the device's terminal order. */
export type TerminalLinearization = { readonly i: ReadonlyArray<number>; readonly g: ReadonlyArray<ReadonlyArray<number>> };

/**
 * Norton companion currents for a linearisation taken at node voltages v0: I_k ≈ Σ_l g[k][l]·V_l + ieq[k].
 * An MNA stamp adds g[k][l] to A[row k][col l] and subtracts ieq[k] from b[row k].
 */
export function companionCurrents(lin: TerminalLinearization, v0: ReadonlyArray<number>): number[] {
  return lin.i.map((ik, k) => ik - lin.g[k].reduce((s, g, l) => s + g * v0[l], 0));
}

// ---------- BJT ----------

export type BjtParams = {
  readonly polarity: Polarity;
  /** Transport saturation current Is, A. */
  readonly is: number;
  /** Ideal maximum forward beta βF. */
  readonly bf: number;
  /** Ideal maximum reverse beta βR. */
  readonly br: number;
  /** Forward Early voltage VAF, V. 0 or Infinity = no Early effect. */
  readonly vaf: number;
  /** Thermal voltage kT/q, V. */
  readonly vt: number;
};

export type BjtRegion = "cutoff" | "forward-active" | "saturation" | "reverse-active";

/** Junction voltages in the N frame: V_BE and V_BC (positive = forward-biased for both NPN and PNP). */
export function bjtFrame(m: BjtParams, vc: number, vb: number, ve: number): { vbe: number; vbc: number } {
  return { vbe: m.polarity * (vb - ve), vbc: m.polarity * (vb - vc) };
}

const earlyOf = (m: BjtParams) => (Number.isFinite(m.vaf) && m.vaf > 0 ? 1 / m.vaf : 0);

/**
 * Linearises the BJT at N-frame junction voltages (vbe, vbc). Terminal order [collector, base, emitter].
 * Currents are actual terminal currents (sign-mirrored for PNP).
 */
export function bjtLinearize(m: BjtParams, vbe: number, vbc: number, gmin = 0): TerminalLinearization {
  const vt = m.vt;
  const [ebe, debe] = expLin(vbe / vt);
  const [ebc, debc] = expLin(vbc / vt);
  const icc = m.is * (ebe - 1);
  const iec = m.is * (ebc - 1);
  const gf = (m.is * debe) / vt; // dI_CC/dV_BE
  const gr = (m.is * debc) / vt; // dI_EC/dV_BC
  const inv = earlyOf(m);
  let q = 1 - vbc * inv;
  let dq = -inv; // dq/dV_BC
  if (q < 0.01) {
    q = 0.01;
    dq = 0;
  }
  const it = (icc - iec) * q;
  const ic = it - iec / m.br - gmin * vbc;
  const ib = icc / m.bf + iec / m.br + gmin * (vbe + vbc);
  // Partial derivatives in the N frame.
  const dIcBe = gf * q;
  const dIcBc = -gr * q + (icc - iec) * dq - gr / m.br - gmin;
  const dIbBe = gf / m.bf + gmin;
  const dIbBc = gr / m.br + gmin;
  // V_BE = V_B − V_E, V_BC = V_B − V_C (frame). Columns: [C, B, E].
  const row = (dBe: number, dBc: number) => [-dBc, dBe + dBc, -dBe];
  const gc = row(dIcBe, dIcBc);
  const gb = row(dIbBe, dIbBc);
  const ge = [-(gc[0] + gb[0]), -(gc[1] + gb[1]), -(gc[2] + gb[2])];
  const p = m.polarity;
  return { i: [p * ic, p * ib, -p * (ic + ib)], g: [gc, gb, ge] };
}

/** BJT terminal currents (into the device) at node voltages. */
export function bjtCurrents(m: BjtParams, vc: number, vb: number, ve: number, gmin = 0): { ic: number; ib: number; ie: number } {
  const { vbe, vbc } = bjtFrame(m, vc, vb, ve);
  const { i } = bjtLinearize(m, vbe, vbc, gmin);
  return { ic: i[0], ib: i[1], ie: i[2] };
}

/** A junction counts as forward-biased for reporting when its transport current exceeds 1 µA. */
export const BJT_ON_CURRENT = 1e-6;

/** Operating region from N-frame junction voltages. */
export function bjtRegion(m: BjtParams, vbe: number, vbc: number): BjtRegion {
  const von = m.vt * Math.log1p(BJT_ON_CURRENT / m.is);
  const be = vbe >= von;
  const bc = vbc >= von;
  return be ? (bc ? "saturation" : "forward-active") : bc ? "reverse-active" : "cutoff";
}

// ---------- MOSFET ----------

export type MosParams = {
  readonly polarity: Polarity;
  /** Threshold voltage VTO in SPICE convention, V (NMOS enhancement > 0, PMOS enhancement < 0). */
  readonly vto: number;
  /** Transconductance parameter β = KP·W/L, A/V². */
  readonly kp: number;
  /** Channel-length modulation λ, 1/V. */
  readonly lambda: number;
};

export type MosRegion = "cutoff" | "triode" | "saturation";

/** V_GS and V_DS in the N frame. */
export function mosFrame(m: MosParams, vd: number, vg: number, vs: number): { vgs: number; vds: number } {
  return { vgs: m.polarity * (vg - vs), vds: m.polarity * (vd - vs) };
}

/** N-frame threshold. */
export const mosVth = (m: MosParams) => m.polarity * m.vto;

/** Square-law drain current and its derivatives for vds ≥ 0 (N frame). */
export function mosSquareLaw(m: MosParams, vgs: number, vds: number): { id: number; gm: number; gds: number; region: MosRegion } {
  const vov = vgs - mosVth(m);
  const b = m.kp;
  const l = m.lambda;
  if (vov <= 0) return { id: 0, gm: 0, gds: 0, region: "cutoff" };
  const cl = 1 + l * vds;
  if (vds < vov) {
    const core = vov * vds - (vds * vds) / 2;
    return { id: b * core * cl, gm: b * vds * cl, gds: b * (vov - vds) * cl + b * core * l, region: "triode" };
  }
  return { id: (b / 2) * vov * vov * cl, gm: b * vov * cl, gds: (b / 2) * vov * vov * l, region: "saturation" };
}

/** Linearises the MOSFET at N-frame (vgs, vds). Terminal order [drain, gate, source]. */
export function mosLinearize(m: MosParams, vgs: number, vds: number, gmin = 0): TerminalLinearization {
  let idN: number; // current into the drain, N frame
  let gD: number, gG: number, gS: number; // ∂idN/∂(Vd, Vg, Vs)
  if (vds >= 0) {
    const r = mosSquareLaw(m, vgs, vds);
    idN = r.id + gmin * vds;
    gD = r.gds + gmin;
    gG = r.gm;
    gS = -(r.gm + r.gds + gmin);
  } else {
    // Source and drain swap: the channel current flows from the (frame) source to the drain.
    const r = mosSquareLaw(m, vgs - vds, -vds);
    idN = -r.id + gmin * vds;
    gD = r.gm + r.gds + gmin;
    gG = -r.gm;
    gS = -r.gds - gmin;
  }
  const p = m.polarity;
  return {
    i: [p * idN, 0, -p * idN],
    g: [
      [gD, gG, gS],
      [0, 0, 0],
      [-gD, -gG, -gS],
    ],
  };
}

/** MOSFET terminal currents (into the device) at node voltages. ig is always 0. */
export function mosCurrents(m: MosParams, vd: number, vg: number, vs: number, gmin = 0): { id: number; ig: number; is: number } {
  const { vgs, vds } = mosFrame(m, vd, vg, vs);
  const { i } = mosLinearize(m, vgs, vds, gmin);
  return { id: i[0], ig: 0, is: i[2] };
}

/** Operating region from N-frame (vgs, vds); for vds < 0 the roles of drain and source are swapped. */
export function mosRegion(m: MosParams, vgs: number, vds: number): MosRegion {
  return vds >= 0 ? mosSquareLaw(m, vgs, vds).region : mosSquareLaw(m, vgs - vds, -vds).region;
}

/** SPICE MOS1 limiting of (vgs, vds) against the previous iterate (N frame). */
export function mosLimit(m: MosParams, vgs: number, vds: number, vgsOld: number, vdsOld: number): { vgs: number; vds: number } {
  const von = mosVth(m);
  let vgd = vgs - vds;
  const vgdOld = vgsOld - vdsOld;
  if (vdsOld >= 0) {
    vgs = fetlim(vgs, vgsOld, von);
    vds = vgs - vgd;
    vds = limvds(vds, vdsOld);
  } else {
    vgd = fetlim(vgd, vgdOld, von);
    vds = vgs - vgd;
    vds = -limvds(-vds, -vdsOld);
    vgs = vgd + vds;
  }
  return { vgs, vds };
}

// ---------- Reporting ----------

export type DeviceAt =
  | { readonly type: "bjt"; readonly m: BjtParams; readonly vc: number; readonly vb: number; readonly ve: number }
  | { readonly type: "mos"; readonly m: MosParams; readonly vd: number; readonly vg: number; readonly vs: number };

/** The operating region of a transistor at the given node voltages. */
export function operatingRegion(d: DeviceAt): BjtRegion | MosRegion {
  if (d.type === "bjt") {
    const { vbe, vbc } = bjtFrame(d.m, d.vc, d.vb, d.ve);
    return bjtRegion(d.m, vbe, vbc);
  }
  const { vgs, vds } = mosFrame(d.m, d.vd, d.vg, d.vs);
  return mosRegion(d.m, vgs, vds);
}
