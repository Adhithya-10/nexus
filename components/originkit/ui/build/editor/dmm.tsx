"use client";

// Digital multimeter on the DC solution.
//   V  ideal probe: reads V(A) − V(B) from the solved circuit and changes nothing.
//      "10 MΩ input" adds the meter's input resistance between A and B and solves THAT circuit (topology changes).
//   A  ideal: reads the current into one terminal of a part from the solved circuit.
//      "Inline, burden R" breaks the connection at that terminal and inserts the meter's shunt resistance (topology
//      changes), then solves again: the difference is the meter's loading error.

import { useMemo, useState } from "react";

import { specOf } from "@/lib/nexus/circuit/parts";
import { solveDc } from "@/lib/nexus/sim/dc";
import { formatSI, parseQuantity } from "@/lib/nexus/units";
import type { EditorState } from "./use-editor";
import { IProbe, Section, fieldCls, panelBtn } from "./ui";

function Lcd({ value, unit, label, dim = false }: { value: number | null; unit: string; label: string; dim?: boolean }) {
  const f = value === null ? null : formatSI(Math.abs(value) < 1e-15 ? 0 : value, unit, 4);
  return (
    <div className={`screen flex items-baseline justify-between gap-2 px-3 py-2 ${dim ? "opacity-70" : ""}`}>
      <span className="font-[family-name:var(--font-mono)] text-[9.5px] uppercase tracking-[0.14em] text-[var(--muted)]">{label}</span>
      <span className="font-[family-name:var(--font-mono)] tabular-nums tracking-[0.04em] text-[var(--accent)] [text-shadow:0_0_12px_rgba(34,211,238,0.35)]" aria-live="polite">
        <span className="text-[22px] leading-none">{f ? f.value : "– – – –"}</span>
        <span className="ml-1 text-[12px] text-[var(--muted)]">{f ? f.unit : unit}</span>
      </span>
    </div>
  );
}

export default function Dmm({ ed }: { ed: EditorState }) {
  const [mode, setMode] = useState<"V" | "A">("V");
  const [loadV, setLoadV] = useState(false);
  const [inline, setInline] = useState(false);
  const [burdenText, setBurdenText] = useState("1");
  const [pinKey, setPinKey] = useState<string>("");
  const nets = ed.netlist.nets;
  const ground = nets.find((n) => n.ground);
  const a = ed.probe.a ?? nets.find((n) => !n.ground)?.key ?? null;
  const b = ed.probe.b ?? ground?.key ?? null;
  const netA = nets.find((n) => n.key === a);
  const netB = nets.find((n) => n.key === b);
  const r = ed.fresh;

  const nodeV = (key: string | null) => (r && key ? (r.nodes.find((n) => n.key === key)?.v ?? null) : null);
  const ideal = r && netA && netB ? (nodeV(netA.key) === null || nodeV(netB.key) === null ? null : nodeV(netA.key)! - nodeV(netB.key)!) : null;

  const loaded = useMemo(() => {
    if (!r || mode !== "V" || !loadV || !netA || !netB || netA.key === netB.key) return null;
    const lr = solveDc(ed.doc, { extraResistors: [{ a: netA.name, b: netB.name, r: 10e6, label: "DMM" }] });
    if (!lr.ok) return { v: null as number | null, err: lr.diagnostics[0]?.message ?? "Failed" };
    const va = lr.nodes.find((n) => n.net === netA.name)?.v ?? null;
    const vb = lr.nodes.find((n) => n.net === netB.name)?.v ?? null;
    return { v: va === null || vb === null ? null : va - vb, err: null as string | null };
  }, [r, mode, loadV, netA, netB, ed.doc]);

  // Current mode: terminals of simulated parts.
  const terminals = useMemo(
    () =>
      ed.doc.parts
        .filter((p) => specOf(p.kind)?.sim === "supported" && p.kind !== "ground")
        .flatMap((p) => (specOf(p.kind)?.pins ?? []).map((pin) => ({ key: `${p.id}|${pin.id}`, part: p.id, pin: pin.id, label: `${p.ref} · ${pin.name}` }))),
    [ed.doc.parts],
  );
  const selPart = ed.selection.parts[0];
  const term = terminals.find((t) => t.key === pinKey) ?? terminals.find((t) => t.part === selPart) ?? terminals[0];
  const idealI = r && term ? (r.parts.find((p) => p.id === term.part)?.terminals.find((t) => t.pin === term.pin)?.i ?? null) : null;
  const burden = parseQuantity(burdenText, "Ω");
  const inlineRes = useMemo(() => {
    if (!r || mode !== "A" || !inline || !term || !burden.ok || !(burden.value > 0)) return null;
    const lr = solveDc(ed.doc, { insertAt: { part: term.part, pin: term.pin, r: burden.value, label: "DMM" } });
    if (!lr.ok) return { i: null as number | null, err: lr.diagnostics[0]?.message ?? "Failed" };
    return { i: lr.parts.find((p) => p.id === term.part)?.terminals.find((t) => t.pin === term.pin)?.i ?? null, err: null as string | null };
  }, [r, mode, inline, term, burden.ok, burden.ok ? burden.value : 0, ed.doc]);

  const diff = (x: number | null | undefined, y: number | null) => (x === null || x === undefined || y === null ? null : x - y);
  const probing = ed.tool.kind === "probe";

  return (
    <Section title="Multimeter" aside={<span className="font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)]">{r ? "DC" : ed.stale ? "stale" : "no data"}</span>}>
      <div className="nx-seg w-full" role="group" aria-label="Meter function">
        {(["V", "A"] as const).map((m) => (
          <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className="h-7! flex-1 px-2! text-[11px]!">
            {m === "V" ? "V  DC volts" : "A  DC amps"}
          </button>
        ))}
      </div>

      {mode === "V" ? (
        <>
          <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1.5">
            {(["a", "b"] as const).map((slot) => (
              <div key={slot} className="contents">
                <span className={`font-[family-name:var(--font-mono)] text-[11px] ${slot === "a" ? "text-[#ff7a85]" : "text-[var(--muted)]"}`}>{slot === "a" ? "+ red" : "− COM"}</span>
                <select
                  aria-label={slot === "a" ? "Red probe net" : "Common probe net"}
                  className={`${fieldCls} cursor-pointer`}
                  value={(slot === "a" ? a : b) ?? ""}
                  onChange={(e) => ed.setProbe((p) => ({ ...p, [slot]: e.target.value || null }))}
                >
                  {nets.map((n) => (
                    <option key={n.key} value={n.key}>
                      {n.ground ? "0 (GND)" : n.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className={`${panelBtn} w-8 px-0! ${probing && ed.tool.kind === "probe" && ed.tool.slot === slot ? "border-[var(--accent)]! text-[var(--accent)]!" : ""}`}
                  aria-label={`Pick the ${slot === "a" ? "red" : "common"} probe point on the canvas`}
                  title="Pick on the canvas"
                  onClick={() => {
                    ed.setTool({ kind: "probe", slot });
                    if (ed.tab !== "bb" && ed.tab !== "sch") ed.setTab("bb");
                  }}
                >
                  <IProbe />
                </button>
              </div>
            ))}
          </div>
          {probing && <p className="m-0 text-[11.5px] text-[var(--accent)]">Click a lead, hole, wire or junction for the {ed.tool.kind === "probe" && ed.tool.slot === "a" ? "red" : "common"} probe. Esc cancels.</p>}
          <Lcd label="Ideal probe" value={ideal} unit="V" />
          <label className="flex cursor-pointer items-start gap-2 text-[12px] leading-[1.45] text-[var(--muted)]">
            <input type="checkbox" checked={loadV} onChange={(e) => setLoadV(e.target.checked)} className="mt-[3px] accent-[var(--accent)]" />
            <span>
              Model a real meter: <span className="text-[var(--fg)]">10 MΩ input</span>. This adds a resistor between the probes and solves the changed circuit.
            </span>
          </label>
          {loadV && (
            <>
              <Lcd label="10 MΩ meter" value={loaded?.v ?? null} unit="V" dim={!loaded} />
              {loaded?.err ? <p className="m-0 text-[11.5px] text-[var(--gold)]">{loaded.err}</p> : <p className="m-0 text-[11.5px] text-[var(--muted)]">Loading error: <span className="font-[family-name:var(--font-mono)] text-[var(--gold)]">{diff(loaded?.v, ideal) === null ? "—" : formatSI(diff(loaded?.v, ideal)!, "V", 3).text}</span></p>}
            </>
          )}
        </>
      ) : (
        <>
          <label className="flex flex-col gap-1 text-[12px] text-[var(--muted)]">
            Current into terminal
            <select className={`${fieldCls} cursor-pointer`} value={term?.key ?? ""} onChange={(e) => setPinKey(e.target.value)}>
              {terminals.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
          <Lcd label="Ideal (no meter)" value={idealI} unit="A" />
          <label className="flex cursor-pointer items-start gap-2 text-[12px] leading-[1.45] text-[var(--muted)]">
            <input type="checkbox" checked={inline} onChange={(e) => setInline(e.target.checked)} className="mt-[3px] accent-[var(--accent)]" />
            <span>
              Insert a real ammeter in series at this terminal. This <span className="text-[var(--fg)]">breaks the connection</span> and adds the meter's burden resistance.
            </span>
          </label>
          {inline && (
            <>
              <label className="flex items-center justify-between gap-2 text-[12px] text-[var(--muted)]">
                Burden resistance
                <input className={`${fieldCls} w-24`} value={burdenText} onChange={(e) => setBurdenText(e.target.value)} aria-invalid={!burden.ok || undefined} />
              </label>
              <Lcd label="Inline ammeter" value={inlineRes?.i ?? null} unit="A" dim={!inlineRes} />
              {inlineRes?.err ? <p className="m-0 text-[11.5px] text-[var(--gold)]">{inlineRes.err}</p> : <p className="m-0 text-[11.5px] text-[var(--muted)]">Loading error: <span className="font-[family-name:var(--font-mono)] text-[var(--gold)]">{diff(inlineRes?.i, idealI) === null ? "—" : formatSI(diff(inlineRes?.i, idealI)!, "A", 3).text}</span></p>}
            </>
          )}
        </>
      )}
      {!r && <p className="m-0 text-[11.5px] text-[var(--muted)]">{ed.stale ? "The circuit changed since the last run. Run again to read the meter." : "Run the DC simulation to read the meter."}</p>}
    </Section>
  );
}
