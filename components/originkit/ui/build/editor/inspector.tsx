"use client";

// Context-sensitive properties panel: the selected part (reference, parameters, actions, live result), the selected
// wire, or — with nothing selected — the guide (beginner) or circuit summary (pro), plus the DC supply and the DMM.

import Link from "next/link";
import { useEffect, useState } from "react";

import { describeBus, holeById } from "@/lib/nexus/circuit/board";
import { addWire, flipSch, isSeated, moveBb, removeFromBoard, setParam, setRef, setWireColour } from "@/lib/nexus/circuit/edit";
import type { End, Part } from "@/lib/nexus/circuit/model";
import { LED_MODELS, diodeModelOf, paramOf, specOf, type ParamSpec } from "@/lib/nexus/circuit/parts";
import { WIRE_COLOURS, engNumber } from "@/lib/nexus/circuit/project";
import type { TransistorOp } from "@/lib/nexus/sim/dc";
import { parseQuantity } from "@/lib/nexus/units";
import Dmm from "./dmm";
import { simulateHref, type EditorState } from "./use-editor";
import { IDuplicate, IFlip, IRotate, ITrash, REGION_LABEL, Row, Section, SimTag, fieldCls, panelBtn, si } from "./ui";

// ---------- Parameter fields ----------

function NumberField({ spec, part, onSet }: { spec: ParamSpec; part: Part; onSet: (v: number) => string | null }) {
  const v = Number(paramOf(part, spec.key));
  const shown = spec.unit ? engNumber(v) : String(v);
  const [text, setText] = useState(shown);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setText(shown);
    setErr(null);
  }, [shown, part.id]);
  const apply = () => {
    const r = parseQuantity(text, spec.unit ?? "");
    if (!r.ok) return setErr(r.error);
    if (r.value === v) return setErr(null);
    setErr(onSet(r.value));
  };
  const id = `p-${part.id}-${spec.key}`;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="flex items-baseline justify-between text-[12px] text-[var(--muted)]">
        {spec.label}
        {spec.unit !== undefined && spec.unit !== "" && <span className="font-[family-name:var(--font-mono)] text-[10.5px]">{spec.unit}</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          className={`${fieldCls} pr-8`}
          value={text}
          inputMode="decimal"
          spellCheck={false}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-err` : spec.hint ? `${id}-hint` : undefined}
          onChange={(e) => setText(e.target.value)}
          onBlur={apply}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              apply();
              (e.target as HTMLInputElement).select();
            } else if (e.key === "Escape") {
              setText(shown);
              setErr(null);
            }
          }}
        />
        <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">{spec.unit}</span>
      </div>
      {spec.key === "position" && (
        <input
          type="range"
          className="nx-range h-6!"
          min={0}
          max={1}
          step={0.01}
          value={v}
          aria-label={`${spec.label} slider`}
          onChange={(e) => onSet(Number(e.target.value))}
        />
      )}
      {err ? (
        <span id={`${id}-err`} className="text-[11.5px] text-[var(--gold)]">
          {err}
        </span>
      ) : spec.hint ? (
        <span id={`${id}-hint`} className="text-[11px] leading-[1.4] text-[var(--muted)]">
          {spec.hint}
        </span>
      ) : null}
    </div>
  );
}

function ParamField({ spec, part, ed }: { spec: ParamSpec; part: Part; ed: EditorState }) {
  const set = (value: string | number | boolean) => {
    const r = setParam(ed.doc, part.id, spec.key, value);
    if (!r.ok) return r.message ?? "Invalid value";
    ed.commit(r.doc);
    return null;
  };
  if (spec.kind === "number") return <NumberField spec={spec} part={part} onSet={set} />;
  const id = `p-${part.id}-${spec.key}`;
  const v = paramOf(part, spec.key);
  if (spec.kind === "enum")
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={id} className="text-[12px] text-[var(--muted)]">
          {spec.label}
        </label>
        <select id={id} className={`${fieldCls} cursor-pointer`} value={String(v)} onChange={(e) => set(e.target.value)}>
          {spec.options?.map((o) => (
            <option key={o.v} value={o.v}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    );
  if (spec.kind === "boolean")
    return (
      <div className="flex items-center justify-between gap-2">
        <span id={`${id}-l`} className="text-[12px] text-[var(--muted)]">
          {spec.label}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={v === true}
          aria-labelledby={`${id}-l`}
          onClick={() => set(v !== true)}
          className={`relative inline-flex h-6 w-11 cursor-pointer items-center rounded-full border transition-colors ${v === true ? "border-[var(--accent)]/60 bg-[rgba(34,211,238,0.18)]" : "border-[var(--border)] bg-[#03060c]"}`}
        >
          <span className={`absolute size-4 rounded-full transition-[left] ${v === true ? "left-[22px] bg-[var(--accent)]" : "left-[3px] bg-[var(--muted)]"}`} />
          <span className="sr-only">{v === true ? "Closed" : "Open"}</span>
        </button>
      </div>
    );
  return <TextField id={id} label={spec.label} value={String(v)} hint={spec.hint} onSet={(t) => set(t)} />;
}

function TextField({ id, label, value, hint, onSet }: { id: string; label: string; value: string; hint?: string; onSet: (v: string) => string | null }) {
  const [text, setText] = useState(value);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setText(value);
    setErr(null);
  }, [value, id]);
  const apply = () => (text === value ? setErr(null) : setErr(onSet(text)));
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-[12px] text-[var(--muted)]">
        {label}
      </label>
      <input
        id={id}
        className={fieldCls}
        value={text}
        spellCheck={false}
        aria-invalid={err ? true : undefined}
        onChange={(e) => setText(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") apply();
          else if (e.key === "Escape") setText(value);
        }}
      />
      {err ? <span className="text-[11.5px] text-[var(--gold)]">{err}</span> : hint ? <span className="text-[11px] text-[var(--muted)]">{hint}</span> : null}
    </div>
  );
}

// ---------- Part ----------

/** Operating point of a BJT or MOSFET in device terms (terminal currents are into the device). */
function TransistorRows({ t }: { t: TransistorOp }) {
  return (
    <div className="flex flex-col gap-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 py-2">
      <Row label="Region" mono={false} tone={t.region === "cutoff" ? "muted" : "accent"}>
        {REGION_LABEL[t.region] ?? t.region}
      </Row>
      {t.type === "bjt" ? (
        <>
          <Row label="V_BE">{si(t.vbe, "V")}</Row>
          <Row label="V_CE">{si(t.vce, "V")}</Row>
          <Row label="I_C">{si(t.ic, "A")}</Row>
          <Row label="I_B">{si(t.ib, "A")}</Row>
          <Row label="β (I_C / I_B)">{t.beta === null ? "—" : t.beta.toFixed(1)}</Row>
        </>
      ) : (
        <>
          <Row label="V_GS">{si(t.vgs, "V")}</Row>
          <Row label="V_DS">{si(t.vds, "V")}</Row>
          <Row label="I_D">{si(t.id, "A")}</Row>
          <Row label="V_th">{si(t.vth, "V")}</Row>
        </>
      )}
    </div>
  );
}

function PartPanel({ part, ed }: { part: Part; ed: EditorState }) {
  const spec = specOf(part.kind)!;
  const res = ed.fresh?.parts.find((p) => p.id === part.id);
  const view = ed.activeView;
  const seated = isSeated(ed.doc, part.id);
  const placeOnBoard = () => {
    const c = ed.bbRef.current?.center() ?? [32, -6];
    const r = moveBb(ed.doc, part.id, { x: Math.round(c[0]), y: Math.round(c[1]), rot: 0 });
    if (r.ok) ed.commit(r.doc, r.message);
    else ed.notify(r.message ?? "Could not place", "warn");
  };
  const led = part.kind === "led" ? LED_MODELS[String(paramOf(part, "colour"))] : undefined;
  return (
    <>
      <Section title="Part">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <TextField
              id={`ref-${part.id}`}
              label="Reference"
              value={part.ref}
              onSet={(t) => {
                const r = setRef(ed.doc, part.id, t);
                if (!r.ok) return r.message ?? "Invalid";
                ed.commit(r.doc);
                return null;
              }}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] text-[var(--fg)]">{spec.name}</span>
          <SimTag sim={spec.sim} />
        </div>
        {spec.params.map((ps) => (
          <ParamField key={ps.key} spec={ps} part={part} ed={ed} />
        ))}
        <div className="flex flex-wrap gap-1.5 pt-1">
          <button type="button" className={panelBtn} onClick={() => ed.rotateSel()} title={`Rotate in the ${view === "sch" ? "schematic" : "breadboard"}  R`}>
            <IRotate /> Rotate
          </button>
          {view === "sch" && (
            <button type="button" className={panelBtn} onClick={() => ed.commit(flipSch(ed.doc, part.id))} title="Mirror the symbol">
              <IFlip /> Flip
            </button>
          )}
          <button type="button" className={panelBtn} onClick={() => ed.duplicateSel()} title="Duplicate  ⌘D">
            <IDuplicate /> Duplicate
          </button>
          <button type="button" className={`${panelBtn} hover:border-[#ff7a85]/50! hover:text-[#ff9aa2]!`} onClick={() => ed.deleteSel()} title="Delete  ⌫">
            <ITrash /> Delete
          </button>
        </div>
        {spec.bb !== "none" && part.kind !== "ground" && (
          <div className="flex flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 py-2">
            <Row label="Breadboard" mono={false} tone={part.bb ? (spec.bb === "board" && !seated ? "gold" : undefined) : "muted"}>
              {!part.bb ? "Not placed" : spec.bb === "off-board" ? "Beside the board" : seated ? "Inserted" : "Not inserted"}
            </Row>
            {part.bb ? (
              <button type="button" className={`${panelBtn} w-full`} onClick={() => { const r = removeFromBoard(ed.doc, part.id); ed.commit(r.doc, r.message); }}>
                Remove from breadboard
              </button>
            ) : (
              <button type="button" className={`${panelBtn} w-full`} onClick={placeOnBoard}>
                Place on breadboard
              </button>
            )}
          </div>
        )}
      </Section>

      <Connections part={part} ed={ed} />

      {(ed.fresh || ed.stale || ed.failed) && spec.sim === "supported" && part.kind !== "ground" && (
        <Section title="DC result">
          {ed.stale ? (
            <p className="m-0 text-[12px] text-[var(--gold)]">Out of date: the circuit changed. Run again for values.</p>
          ) : !res ? (
            <p className="m-0 text-[12px] text-[var(--muted)]">No values: the last run failed. See Results.</p>
          ) : (
            <>
              <Row label="Voltage (V₁ − V₂)" tone="gold">{si(res.v, "V")}</Row>
              <Row label="Current" tone="gold">{si(res.i, "A")}</Row>
              <Row label={res.p !== null && res.p < 0 ? "Power delivered" : "Power absorbed"} tone="gold">
                {si(res.p === null ? null : Math.abs(res.p), "W")}
              </Row>
              {res.state && !res.transistor && <Row label="State" mono={false}>{res.state}</Row>}
              {res.transistor && <TransistorRows t={res.transistor} />}
              {led && res.brightness !== undefined && (
                <div className="flex flex-col gap-1">
                  <span className="text-[12px] text-[var(--muted)]">Relative brightness (I / 20 mA)</span>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[#03060c]" role="meter" aria-valuemin={0} aria-valuemax={150} aria-valuenow={Math.round(res.brightness * 100)} aria-label="LED brightness">
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, (res.brightness / 1.5) * 100)}%`, background: led.colour }} />
                  </div>
                </div>
              )}
              <div className="mt-1 flex flex-col gap-1 border-t border-[var(--border)] pt-2">
                {res.terminals.map((t) => (
                  <Row key={t.pin} label={<span className="font-[family-name:var(--font-mono)] text-[11.5px]">{spec.pins.find((p) => p.id === t.pin)?.name ?? t.pin} · {t.net}</span>}>
                    {si(t.v, "V")}
                  </Row>
                ))}
              </div>
            </>
          )}
        </Section>
      )}

      <Section title={ed.prefs.mode === "beginner" ? "About this part" : "Model"} defaultOpen={ed.prefs.mode === "beginner"}>
        {ed.prefs.mode === "beginner" && <p className="m-0 text-[12.5px] leading-[1.55] text-[var(--fg)]">{spec.hint}</p>}
        <p className="m-0 text-[12px] leading-[1.55] text-[var(--muted)]">{spec.model}</p>
        {(part.kind === "led" || part.kind === "diode") && <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">{diodeModelOf(part)?.source}</p>}
        {spec.component && (
          <Link href={`/components/${spec.component}`} className="text-[12.5px] text-[var(--accent)] hover:underline">
            Datasheet facts and pinout in the Component Explorer →
          </Link>
        )}
      </Section>
    </>
  );
}

// ---------- Connections (keyboard wiring) ----------

// A keyboard and screen-reader way to wire: pick one of this part's pins and any other part's pin, then Connect.
// It writes the same model edit as the schematic's "route this connection" click (addWire with pin ends and an
// empty schematic route), so the netlist, both views, undo and the simulators all see an ordinary wire.
function Connections({ part, ed }: { part: Part; ed: EditorState }) {
  const spec = specOf(part.kind)!;
  const netOf = (partId: string, pin: string) => {
    const key = ed.netlist.uf.find(`p:${partId}.${pin}`);
    return ed.netlist.nets.find((n) => n.key === key)?.name ?? "not connected";
  };
  const targets = ed.doc.parts.flatMap((p) => {
    if (p.id === part.id) return [];
    const s = specOf(p.kind);
    return (s?.pins ?? []).map((q) => ({ v: `${p.id}|${q.id}`, label: `${p.ref} · ${q.name}`, part: p.id, pin: q.id }));
  });
  const [from, setFrom] = useState(spec.pins[0]?.id ?? "");
  const [to, setTo] = useState(targets[0]?.v ?? "");
  useEffect(() => {
    setFrom(spec.pins[0]?.id ?? "");
  }, [part.id, spec.pins]);
  useEffect(() => {
    if (!targets.some((t) => t.v === to)) setTo(targets[0]?.v ?? "");
  }, [targets, to]);
  const connect = () => {
    const t = targets.find((x) => x.v === to);
    if (!t || !from) return;
    const r = addWire(ed.doc, { t: "pin", part: part.id, pin: from }, { t: "pin", part: t.part, pin: t.pin }, { sch: { points: [] } });
    const fromName = spec.pins.find((p) => p.id === from)?.name ?? from;
    if (r.ok) ed.commit(r.doc, `Wire added: ${part.ref}.${fromName} to ${t.label.replace(" · ", ".")}.`);
    else ed.notify(r.message ?? "Could not add that wire", "warn");
  };
  const idFrom = `conn-from-${part.id}`;
  const idTo = `conn-to-${part.id}`;
  return (
    <Section title="Connections" defaultOpen={false}>
      <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`${part.ref} pins and their nets`}>
        {spec.pins.map((p) => (
          <li key={p.id}>
            <Row label={<span className="font-[family-name:var(--font-mono)] text-[11.5px]">{p.name}</span>} tone="accent">
              {netOf(part.id, p.id)}
            </Row>
          </li>
        ))}
      </ul>
      {targets.length > 0 ? (
        <div className="flex flex-col gap-2 border-t border-[var(--border)] pt-2">
          <div className="flex flex-col gap-1">
            <label htmlFor={idFrom} className="text-[12px] text-[var(--muted)]">
              Connect pin
            </label>
            <select id={idFrom} className={`${fieldCls} cursor-pointer`} value={from} onChange={(e) => setFrom(e.target.value)}>
              {spec.pins.map((p) => (
                <option key={p.id} value={p.id}>
                  {part.ref} · {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor={idTo} className="text-[12px] text-[var(--muted)]">
              To
            </label>
            <select id={idTo} className={`${fieldCls} cursor-pointer`} value={to} onChange={(e) => setTo(e.target.value)}>
              {targets.map((t) => (
                <option key={t.v} value={t.v}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <button type="button" className={`${panelBtn} w-full`} onClick={connect}>
            Connect with a wire
          </button>
          <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">Adds an ordinary wire, drawn straight in the schematic. Undo removes it.</p>
        </div>
      ) : (
        <p className="m-0 text-[11.5px] text-[var(--muted)]">Add another part to connect to.</p>
      )}
    </Section>
  );
}

// ---------- Wire ----------

function endText(ed: EditorState, e: End): string {
  if (e.t === "pin") {
    const p = ed.doc.parts.find((x) => x.id === e.part);
    return p ? `${p.ref}.${specOf(p.kind)?.pins.find((x) => x.id === e.pin)?.name ?? e.pin}` : "?";
  }
  if (e.t === "hole") {
    const h = holeById(e.hole);
    return h ? `hole ${h.label} (${describeBus(h.bus)})` : e.hole;
  }
  return "junction";
}

function WirePanel({ id, ed }: { id: string; ed: EditorState }) {
  const l = ed.doc.links.find((x) => x.id === id);
  if (!l) return null;
  const net = ed.netlist.nets.find((n) => n.key === ed.netlist.uf.find(l.a.t === "pin" ? `p:${l.a.part}.${l.a.pin}` : l.a.t === "hole" ? `h:${l.a.hole}` : `n:${l.a.node}`));
  return (
    <Section title={l.kind === "seat" ? "Lead in hole" : l.bb ? "Jumper wire" : "Wire"}>
      <Row label="From" mono={false}>{endText(ed, l.a)}</Row>
      <Row label="To" mono={false}>{endText(ed, l.b)}</Row>
      <Row label="Net" tone="accent">{net?.name ?? "—"}</Row>
      <Row label="Drawn in" mono={false}>{l.sch ? "Schematic" : l.kind === "seat" ? "Breadboard (lead)" : "Breadboard"}</Row>
      {l.bb && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] text-[var(--muted)]">Colour</span>
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Wire colour">
            {WIRE_COLOURS.map((c) => (
              <button
                key={c.v}
                type="button"
                role="radio"
                aria-checked={l.bb!.colour === c.v}
                aria-label={c.name}
                title={c.name}
                onClick={() => ed.commit(setWireColour(ed.doc, l.id, c.v))}
                className={`size-6 cursor-pointer rounded-full border-2 ${l.bb!.colour === c.v ? "border-[var(--accent)]" : "border-[var(--border)]"}`}
                style={{ background: c.v }}
              />
            ))}
          </div>
        </div>
      )}
      <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">Wires are ideal 0 Ω connections. Wires that cross without a junction dot are not connected.</p>
      <button type="button" className={`${panelBtn} hover:border-[#ff7a85]/50! hover:text-[#ff9aa2]!`} onClick={() => ed.deleteSel()}>
        <ITrash /> Delete {l.kind === "seat" ? "(pulls the lead out)" : "wire"}
      </button>
    </Section>
  );
}

// ---------- Nothing selected ----------

function Guide({ ed }: { ed: EditorState }) {
  const t = ed.template;
  if (!t)
    return (
      <Section title="Getting started">
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-4 text-[12.5px] leading-[1.5] text-[var(--fg)]">
          <li>Drag a DC voltage source and a ground from the palette (they sit beside the breadboard).</li>
          <li>Drop resistors and LEDs onto the board: each lead snaps into a hole. Holes a–e in one column are one strip.</li>
          <li>Pick the Wire tool (W) and click hole to hole to add jumpers. Hover a hole to see everything it connects to.</li>
          <li>Press Run. Hover parts to read voltages and currents, or open the Results tab.</li>
        </ol>
        <p className="m-0 text-[11.5px] text-[var(--muted)]">Or open an example (DC, AC or transient) from File ▸ Examples.</p>
      </Section>
    );
  return (
    <Section title={`Guide · ${t.name}`}>
      <p className="m-0 text-[12.5px] leading-[1.55] text-[var(--muted)]">{t.blurb}</p>
      <ol className="m-0 flex list-decimal flex-col gap-2 pl-4 text-[12.5px] leading-[1.55] text-[var(--fg)]">
        {t.steps.map((s, i) => (
          <li key={i}>{s}</li>
        ))}
      </ol>
      <div className="rounded-[var(--radius-sm)] border border-[var(--gold)]/25 bg-[var(--gold-soft)] px-2.5 py-2">
        <span className="block font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.14em] text-[var(--gold)]">Check by hand</span>
        <p className="m-0 mt-1 text-[12.5px] leading-[1.5] text-[var(--fg)]">{t.expect}</p>
      </div>
      {ed.templateLab && (
        <Link href={simulateHref(ed.templateLab, t.id)} className="text-[12.5px] text-[var(--accent)] hover:underline">
          {ed.templateLab === "ac" ? "Analyse in Simulate (AC sweep) →" : "Analyse in Simulate (transient) →"}
        </Link>
      )}
    </Section>
  );
}

function Summary({ ed }: { ed: EditorState }) {
  const count = (s: "error" | "warning" | "info") => ed.erc.filter((x) => x.severity === s).length;
  return (
    <Section title="Circuit">
      <Row label="Parts">{ed.doc.parts.length}</Row>
      <Row label="Nets">{ed.netlist.nets.length}</Row>
      <Row label="Links (wires + leads)">{ed.doc.links.length}</Row>
      <Row label="Junctions">{ed.doc.nodes.length}</Row>
      <Row label="ERC" mono={false}>
        <span className="text-[#ff9aa2]">{count("error")} E</span> · <span className="text-[var(--gold)]">{count("warning")} W</span> · <span className="text-[var(--muted)]">{count("info")} I</span>
      </Row>
      <Row label="Breadboard rails" mono={false}>{ed.doc.board.splitRails ? "Split at hole 25/26" : "Continuous"}</Row>
    </Section>
  );
}

function Supply({ ed }: { ed: EditorState }) {
  const sources = ed.doc.parts.filter((p) => p.kind === "vsource" || p.kind === "isource");
  if (!sources.length) return null;
  return (
    <Section title="DC power supply">
      {sources.map((p) => {
        const spec = specOf(p.kind)!;
        const res = ed.fresh?.parts.find((r) => r.id === p.id);
        const delivered = res?.p === null || res?.p === undefined ? null : -res.p;
        return (
          <div key={p.id} className="flex flex-col gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 py-2">
            <div className="flex items-center justify-between">
              <span className="font-[family-name:var(--font-mono)] text-[12px] text-[var(--fg)]">{p.ref}</span>
              <span className="text-[11px] text-[var(--muted)]">{p.kind === "vsource" ? "constant voltage" : "constant current"}</span>
            </div>
            <ParamField spec={spec.params[0]} part={p} ed={ed} />
            {res && (
              <>
                {p.kind === "vsource" ? <Row label="Output current" tone="gold">{si(res.i === null ? null : -res.i, "A")}</Row> : <Row label="Compliance voltage" tone="gold">{si(res.v === null ? null : -res.v, "V")}</Row>}
                <Row label="Power delivered" tone="gold">{si(delivered, "W")}</Row>
              </>
            )}
          </div>
        );
      })}
      <p className="m-0 text-[11px] leading-[1.45] text-[var(--muted)]">Ideal supply: no internal resistance and no current limit.</p>
    </Section>
  );
}

export default function Inspector({ ed }: { ed: EditorState }) {
  const sel = ed.selection;
  const parts = sel.parts.map((id) => ed.doc.parts.find((p) => p.id === id)).filter((p): p is Part => !!p);
  return (
    <div className="flex flex-col">
      {parts.length === 1 && <PartPanel key={parts[0].id} part={parts[0]} ed={ed} />}
      {parts.length > 1 && (
        <Section title={`${parts.length} parts selected`}>
          <p className="m-0 text-[12.5px] text-[var(--muted)]">{parts.map((p) => p.ref).join(", ")}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={panelBtn} onClick={() => ed.rotateSel()}>
              <IRotate /> Rotate
            </button>
            <button type="button" className={panelBtn} onClick={() => ed.duplicateSel()}>
              <IDuplicate /> Duplicate
            </button>
            <button type="button" className={panelBtn} onClick={() => ed.deleteSel()}>
              <ITrash /> Delete
            </button>
          </div>
        </Section>
      )}
      {parts.length === 0 && sel.links.length === 1 && <WirePanel id={sel.links[0]} ed={ed} />}
      {parts.length === 0 && sel.links.length === 0 && (ed.prefs.mode === "beginner" ? <Guide ed={ed} /> : <Summary ed={ed} />)}
      <Dmm ed={ed} />
      {parts.length === 0 && <Supply ed={ed} />}
      {parts.length === 0 && sel.links.length === 0 && ed.prefs.mode === "pro" && ed.template && <Guide ed={ed} />}
    </div>
  );
}

