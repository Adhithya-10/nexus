"use client";

import { useId, useState, type KeyboardEvent } from "react";

import { Equation, QuantityField, readQuantity } from "@/components/originkit/ui/shell/controls";
import { E12, E24, seriesNearest } from "@/lib/nexus/circuit";
import { COLOURS, DIGIT_COLOURS, MULTIPLIER_COLOURS, TOLERANCE_COLOURS, decodeBands, encodeResistance, type BandColour } from "@/lib/nexus/colour-code";
import { formatSI } from "@/lib/nexus/units";
import { Cell, Choice, LabFrame } from "../lab-kit";
import type { LessonContent } from "../types";

type Count = 4 | 5;
type Role = "digit" | "multiplier" | "tolerance";

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
const pow10 = (e: number) => `10${String(e).replace(/./g, (c) => SUP[c] ?? c)}`;
const pctText = (tol: number) => `±${Number((tol * 100).toPrecision(3))} %`;

const roleOf = (count: Count, k: number): Role => (k < count - 2 ? "digit" : k === count - 2 ? "multiplier" : "tolerance");
const roleName = (count: Count, k: number) => {
  const r = roleOf(count, k);
  return r === "digit" ? `Digit ${k + 1}` : r === "multiplier" ? "Multiplier" : "Tolerance";
};
const paletteFor = (role: Role): ReadonlyArray<BandColour> => (role === "digit" ? DIGIT_COLOURS : role === "multiplier" ? MULTIPLIER_COLOURS : TOLERANCE_COLOURS);

/** What a colour means in a given band position. */
function meaning(role: Role, c: BandColour): string {
  const info = COLOURS[c];
  if (role === "digit") return String(info.digit);
  if (role === "multiplier") return `×${pow10(info.multiplierExp ?? 0)}`;
  return info.tolerance === undefined ? "—" : pctText(info.tolerance);
}

/** True when the value's two significant figures are in the series (E12/E24 values have two). */
function inSeries(ohms: number, series: ReadonlyArray<number>): boolean {
  if (!(ohms > 0) || !Number.isFinite(ohms)) return false;
  const exp = Math.floor(Math.log10(ohms) + 1e-12);
  const m = ohms / 10 ** exp;
  return series.some((e) => Math.abs(e - m) < 1e-6 * e);
}

// Band x positions on the drawn body (viewBox 400 × 128): digits and multiplier grouped left, tolerance apart on the right.
const BAND_X: Record<Count, number[]> = { 4: [120, 150, 180, 272], 5: [116, 140, 164, 188, 274] };
const BODY = "M112 30a22 30 0 0 0 0 60h176a22 30 0 0 0 0-60z";

function ColourLab() {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [count, setCount] = useState<Count>(4);
  const [bands, setBands] = useState<BandColour[]>(["yellow", "violet", "red", "gold"]);
  const [sel, setSel] = useState(0);
  const [text, setText] = useState("4.7k");
  const [encodeNote, setEncodeNote] = useState<{ exact: boolean; encoded: number } | null>(null);

  const decoded = decodeBands(bands);
  const value = decoded.ok ? decoded.value : null;
  const role = roleOf(count, sel);
  const parsed = readQuantity(text, undefined, "Ω");

  const setFromBands = (next: BandColour[]) => {
    setBands(next);
    setEncodeNote(null);
    const d = decodeBands(next);
    if (d.ok) setText(formatSI(d.value.ohms, "Ω", 4, { trim: true }).text);
  };

  const pick = (c: BandColour) => {
    const next = [...bands];
    next[sel] = c;
    setFromBands(next);
  };

  const switchCount = (n: Count) => {
    if (n === count) return;
    const tol = bands[bands.length - 1];
    const e = value ? encodeResistance(value.ohms, n, tol) : { ok: false as const };
    setCount(n);
    setSel(0);
    if (e.ok) {
      setBands(e.bands);
      setEncodeNote({ exact: e.exact, encoded: e.encoded });
    } else setBands(n === 4 ? ["yellow", "violet", "red", "gold"] : ["yellow", "violet", "black", "brown", "brown"]);
  };

  const onText = (t: string) => {
    setText(t);
    const q = readQuantity(t, undefined, "Ω");
    if (q.error) return;
    const e = encodeResistance(q.value, count, bands[bands.length - 1]);
    if (e.ok) {
      setBands(e.bands);
      setEncodeNote({ exact: e.exact, encoded: e.encoded });
    } else setEncodeNote(null);
  };
  const encodeResult = parsed.error ? null : encodeResistance(parsed.value, count, bands[bands.length - 1]);
  const fieldError = parsed.error ?? (encodeResult && !encodeResult.ok ? encodeResult.error : null);

  const onKey = (e: KeyboardEvent<SVGGElement>, k: number) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setSel(k);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const n = (k + (e.key === "ArrowRight" ? 1 : count - 1)) % count;
      setSel(n);
      (document.getElementById(`${uid}-band-${n}`) as unknown as SVGGElement | null)?.focus();
    }
  };

  const digits = bands.slice(0, count - 2).map((b) => COLOURS[b].digit ?? 0).join("");
  const mExp = COLOURS[bands[count - 2]].multiplierExp ?? 0;
  const e12 = value ? inSeries(value.ohms, E12) : false;
  const e24 = value ? inSeries(value.ohms, E24) : false;

  return (
    <LabFrame
      fig="FIG. 5 · Colour-code bench"
      title="Read and write resistor bands"
      origin={null}
      toolbar={<Choice label="Number of bands" value={String(count) as "4" | "5"} options={[{ v: "4", label: "4-band" }, { v: "5", label: "5-band" }]} onChange={(v) => switchCount(Number(v) as Count)} />}
      footnote="Codes per IEC 60062, read with the tolerance band (set apart, often gold or silver) on the right. Standard-value check covers E12 and E24 only (2 significant figures); 1 % parts use E96. Real bands can be faded or ambiguous: when in doubt, measure."
      readouts={
        value ? (
          <>
            <Cell label="Resistance" value={formatSI(value.ohms, "Ω", 4, { trim: true }).text} tone="accent" />
            <Cell label="Tolerance" value={pctText(value.tolerance)} />
            <Cell label="Range" value={`${formatSI(value.min, "Ω", 4, { trim: true }).text} – ${formatSI(value.max, "Ω", 4, { trim: true }).text}`} />
            <Cell label="Standard value" value={e12 ? "E12 and E24" : e24 ? "E24" : "Not E12/E24"} tone={e12 || e24 ? "fg" : "gold"} note={e12 || e24 ? undefined : `Nearest E24: ${formatSI(seriesNearest(value.ohms, E24), "Ω", 3, { trim: true }).text}`} />
            <Cell label="Working" value={`${digits} × ${pow10(mExp)}`} tone="muted" />
          </>
        ) : (
          <Cell label="Decode" value={decoded.ok ? "" : decoded.error} tone="gold" />
        )
      }
      controls={
        <div className="@min-[420px]:col-span-2">
          <QuantityField
            label="Encode a value"
            hint={`→ ${count} bands`}
            text={text}
            onText={onText}
            symbol="Ω"
            error={fieldError}
          />
          {encodeNote && !encodeNote.exact && (
            <p role="status" className="m-0 mt-1.5 text-[12.5px] text-[var(--gold)]">
              Needs more digits than {count} bands carry: rounded to {formatSI(encodeNote.encoded, "Ω", 4, { trim: true }).text}.
            </p>
          )}
        </div>
      }
    >
      <svg viewBox="0 0 400 128" className="block h-auto w-full" role="group" aria-label={`A ${count}-band resistor. Select a band, then choose its colour below.`} style={{ fontFamily: "var(--font-mono)" }}>
        <defs>
          <linearGradient id={`${uid}-body`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#e8d3ad" />
            <stop offset="0.5" stopColor="#c9ab7c" />
            <stop offset="1" stopColor="#7d6544" />
          </linearGradient>
          <linearGradient id={`${uid}-shade`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
            <stop offset="0.45" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity="0.35" />
          </linearGradient>
          <clipPath id={`${uid}-clip`}>
            <path d={BODY} />
          </clipPath>
        </defs>
        <line x1="10" x2="92" y1="60" y2="60" stroke="#b8c0cc" strokeWidth="3" strokeLinecap="round" />
        <line x1="308" x2="390" y1="60" y2="60" stroke="#b8c0cc" strokeWidth="3" strokeLinecap="round" />
        <path d={BODY} fill={`url(#${uid}-body)`} />
        <g clipPath={`url(#${uid}-clip)`}>
          {bands.map((b, k) => {
            const x = BAND_X[count][k];
            return b === "none" ? (
              <rect key={k} x={x - 6} y={28} width={12} height={64} fill="none" stroke="#5a4a33" strokeDasharray="3 3" strokeWidth="1" />
            ) : (
              <rect key={k} x={x - 6} y={28} width={12} height={64} fill={COLOURS[b].hex} />
            );
          })}
          <rect x="80" y="28" width="240" height="64" fill={`url(#${uid}-shade)`} pointerEvents="none" />
        </g>
        {bands.map((b, k) => {
          const x = BAND_X[count][k];
          const active = k === sel;
          const r = roleOf(count, k);
          return (
            <g
              key={k}
              id={`${uid}-band-${k}`}
              role="button"
              tabIndex={0}
              aria-pressed={active}
              aria-label={`Band ${k + 1}, ${roleName(count, k).toLowerCase()}: ${COLOURS[b].name} (${meaning(r, b)})`}
              onClick={() => setSel(k)}
              onKeyDown={(e) => onKey(e, k)}
              className="cursor-pointer outline-none [&:focus-visible>rect]:stroke-[var(--accent)]"
            >
              <rect x={x - 10} y={22} width={20} height={76} rx="4" fill="transparent" stroke={active ? "var(--accent)" : "transparent"} strokeWidth="1.6" />
              {active && <path d={`M${x - 5} 12 L${x + 5} 12 L${x} 18 Z`} fill="var(--accent)" />}
              <text x={x} y={114} textAnchor="middle" fontSize="12" fill={active ? "var(--accent)" : "var(--muted)"}>
                {r === "digit" ? k + 1 : r === "multiplier" ? "×" : "±"}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="flex flex-col gap-2 border-t border-[var(--border)] p-3">
        <span id={`${uid}-pal`} className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.12em] text-[var(--muted)]">
          Band {sel + 1} · {roleName(count, sel)}
        </span>
        <div role="group" aria-labelledby={`${uid}-pal`} className="grid grid-cols-3 gap-1 @min-[420px]:grid-cols-4">
          {paletteFor(role).map((c) => {
            const on = bands[sel] === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                aria-label={`${COLOURS[c].name}: ${meaning(role, c)}`}
                onClick={() => pick(c)}
                className="flex min-h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-2 text-left text-[12.5px] text-[var(--muted)] transition-colors hover:text-[var(--fg)] aria-pressed:border-[var(--accent)] aria-pressed:text-[var(--fg)]"
              >
                <span
                  aria-hidden="true"
                  className="size-3.5 shrink-0 rounded-[3px] border border-[rgba(255,255,255,0.18)]"
                  style={c === "none" ? { borderStyle: "dashed" } : { background: COLOURS[c].hex }}
                />
                <span className="min-w-0 flex-1 truncate">{COLOURS[c].name}</span>
                <span className="font-[family-name:var(--font-mono)] text-[11px] tabular-nums">{meaning(role, c)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </LabFrame>
  );
}

export const resistorColourCodes: LessonContent = {
  Lab: ColourLab,
  concept: (
    <>
      <p>
        A through-hole resistor is too small to print a readable number on, and printed digits rub off or end up facing the board. Instead its value is painted as
        coloured rings, standardised in <strong>IEC 60062</strong>. Each colour stands for a digit from 0 to 9, and the same colours, in a different position, stand for
        a power of ten or a tolerance.
      </p>
      <h3>Reading the bands</h3>
      <p>
        Hold the resistor so the <strong>tolerance band</strong> is on the right: it is usually set slightly apart from the others, and gold (±5 %) or silver (±10 %) can
        never be a first digit, which settles most cases. Then read left to right:
      </p>
      <ul>
        <li>
          <strong>4-band</strong>: digit, digit, multiplier, tolerance. Yellow (4), violet (7), red (×10²), gold (±5 %) is 47 × 100 = 4.7 kΩ ±5 %.
        </li>
        <li>
          <strong>5-band</strong>: three digits, multiplier, tolerance, used for precision (±1 % and better) parts. Brown, black, black, red, brown is 100 × 10² = 10 kΩ
          ±1 %.
        </li>
        <li>
          <strong>6-band</strong>: as 5-band plus a sixth ring for the temperature coefficient in ppm/K.
        </li>
      </ul>
      <p>
        Gold and silver as a <em>multiplier</em> mean ×0.1 and ×0.01, for values below 10 Ω: green, blue, gold is 5.6 Ω.
      </p>
      <h3>Tolerance and preferred values</h3>
      <p>
        A ±5 % 220 Ω resistor is guaranteed to measure between 209 Ω and 231 Ω. Because no part is exact, manufacturers only make a set of <strong>preferred
        values</strong> (IEC 60063, the E-series) spaced so that neighbouring tolerance bands just meet: E12 has 12 values per decade for ±10 % parts (1.0, 1.2, 1.5,
        1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2), E24 has 24 for ±5 %, and E96 has 96 for ±1 %. A calculated resistance is always rounded to one of these.
      </p>
      <h3>Power rating is not in the code</h3>
      <p>
        The bands say nothing about how much heat the part can shed. That is the body size (and the datasheet): a common 6 mm through-hole carbon-film resistor is rated
        ¼ W, a larger body ½ W or more. Surface-mount resistors use printed digits instead: &ldquo;472&rdquo; is 47 × 10² = 4.7 kΩ, &ldquo;4701&rdquo; is 470 × 10¹ =
        4.7 kΩ.
      </p>
    </>
  ),
  equations: (
    <>
      <Equation label="Value">R = (digits) × 10ᵐ   [Ω]</Equation>
      <p className="mt-3">
        The digit bands form a 2-digit (4-band) or 3-digit (5-band) integer; the multiplier band supplies the exponent m, from −2 (silver) to 9 (white).
      </p>
      <Equation label="Tolerance range">R_min = R·(1 − t),  R_max = R·(1 + t)</Equation>
      <p className="mt-3">t is the tolerance as a fraction (gold = 0.05). The true resistance can be anywhere in that range at the stated reference temperature.</p>
      <Equation label="E-series step">ratio ≈ 10^(1/N)   (E12: ≈ 1.21, E24: ≈ 1.10)</Equation>
      <p className="mt-3">
        N values per decade, in roughly equal ratios, rounded to two (E12, E24) or three (E96) significant figures, which is why 4.7 rather than 4.6 appears.
      </p>
    </>
  ),
  explore: (
    <>
      <p>The resistor on the bench decodes itself with the same functions as the Toolkit&apos;s decoder. Click a band (or Tab to it and press Enter), then choose a colour: only colours that are legal in that position are offered.</p>
      <ul>
        <li>Change only the multiplier band and watch the value step by factors of ten while the digits stay put.</li>
        <li>Type 4k7, 330 or 0.47 into the encoder; then try 4.75k on 4-band: it needs three digits, so it is rounded and flagged.</li>
        <li>Switch between 4 and 5 bands: the same resistance is re-encoded with one more digit band.</li>
        <li>Make a value like 4.6 kΩ and see the standard-value check suggest the nearest E24 part.</li>
      </ul>
    </>
  ),
  applications: [
    { title: "Kitting and assembly", detail: "Sorting loose resistors or checking a populated board against the BOM is done by reading bands, then confirming doubtful ones with a meter." },
    { title: "Repair work", detail: "Identifying a burnt or drifted resistor in older equipment often starts from the colour code of its neighbours or the same part elsewhere." },
    { title: "Choosing divider values", detail: "A calculated 2.43 kΩ becomes an E24 2.4 kΩ or an E96 2.43 kΩ; the tolerance of each part sets the worst-case error of the ratio." },
    { title: "Precision circuits", detail: "Instrumentation and ADC references use 5- or 6-band ±0.1 % parts with low temperature coefficients so the value stays put as the board warms." },
  ],
  assumptions: ["Values are nominal at the reference temperature; real parts drift with temperature (tempco) and age.", "The tolerance band is read on the right; the colour hexes on screen approximate printed paint."],
};
