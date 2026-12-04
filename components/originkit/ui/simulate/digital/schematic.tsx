"use client";

// The lab's schematic canvas: ANSI gate symbols, wires coloured by logic state, LEDs, input switches and clickable
// nets (each net is a keyboard-focusable button that adds it to or removes it from the logic analyser).

import { useId, useMemo, useState, type KeyboardEvent } from "react";

import type { Logic } from "@/lib/nexus/digital/logic";
import { pinKey, type LogicDoc } from "@/lib/nexus/digital/model";
import type { LogicNetlist } from "@/lib/nexus/digital/netlist";
import { gateBodyPath, gateH, GATE_W, isInverting, junctions, polyD, wirePoints, xorBackPath, type DocGeo, type ElGeo, type Pt } from "./geometry";
import { LOGIC_COLOR, logicColor, logicName } from "./style";

type Props = {
  readonly doc: LogicDoc;
  readonly geo: DocGeo;
  readonly netlist: LogicNetlist;
  readonly value: (netId: string) => Logic | undefined;
  readonly inputValue: (id: string) => Logic | undefined;
  readonly probes: ReadonlyArray<string>;
  readonly onToggleInput: (id: string) => void;
  readonly onToggleProbe: (netId: string) => void;
};

const BODY_FILL = "#0a1120";
const BODY_STROKE = "#8b98ad";

export default function Schematic({ doc, geo, netlist, value, inputValue, probes, onToggleInput, onToggleProbe }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [focusNet, setFocusNet] = useState<string | null>(null);
  const [hoverNet, setHoverNet] = useState<string | null>(null);

  const nets = useMemo(() => {
    const byNet = new Map<string, { polys: Pt[][]; stubs: { a: Pt; b: Pt }[] }>();
    const get = (id: string) => {
      let e = byNet.get(id);
      if (!e) byNet.set(id, (e = { polys: [], stubs: [] }));
      return e;
    };
    for (const w of doc.wires) {
      const id = netlist.netOfPin.get(pinKey(w.a));
      const pts = wirePoints(w, geo);
      if (id && pts) get(id).polys.push(pts);
    }
    for (const g of geo.els.values())
      for (const p of g.pins) {
        const id = netlist.netOfPin.get(pinKey({ el: g.el.id, pin: p.pin }));
        if (id) get(id).stubs.push({ a: p.at, b: p.body });
      }
    return [...byNet.entries()].map(([id, e]) => ({ id, ...e, dots: junctions(e.polys), label: netlist.nets.find((n) => n.id === id)?.label ?? id }));
  }, [doc, geo, netlist]);

  const vb = geo.viewBox;
  const hatch = `dl-hatch-${uid}`;

  const onNetKey = (e: KeyboardEvent, id: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onToggleProbe(id);
    }
  };

  return (
    <svg
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      className="block h-auto w-full select-none"
      style={{ minWidth: Math.round(vb.w * 0.72) }}
      role="group"
      aria-label={`Schematic of ${doc.name}. Each net is a button that adds it to the logic analyser.`}
    >
      <defs>
        <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="5" height="5" fill="rgba(212,166,74,0.12)" />
          <line x1="0" y1="0" x2="0" y2="5" stroke={LOGIC_COLOR.X} strokeWidth="1.6" />
        </pattern>
      </defs>

      {/* wires and pin stubs, one focusable group per net */}
      {nets.map((n) => {
        const v = value(n.id);
        const col = logicColor(v);
        const probeIdx = probes.indexOf(n.id);
        const probed = probeIdx >= 0;
        const hasWires = n.polys.length > 0;
        const hl = focusNet === n.id || hoverNet === n.id;
        const dash = v === "Z" || v === undefined ? "4 3" : undefined;
        const tag = n.polys[0] ? tagPoint(n.polys[0]) : null;
        return (
          <g
            key={n.id}
            role={hasWires ? "button" : undefined}
            tabIndex={hasWires ? 0 : undefined}
            aria-pressed={hasWires ? probed : undefined}
            aria-label={hasWires ? `Net ${n.label}: ${logicName(v)}. ${probed ? "Remove from" : "Add to"} the analyser.` : undefined}
            aria-hidden={hasWires ? undefined : true}
            onClick={hasWires ? () => onToggleProbe(n.id) : undefined}
            onKeyDown={hasWires ? (e) => onNetKey(e, n.id) : undefined}
            onFocus={() => setFocusNet(n.id)}
            onBlur={() => setFocusNet((f) => (f === n.id ? null : f))}
            onPointerEnter={() => setHoverNet(n.id)}
            onPointerLeave={() => setHoverNet((h) => (h === n.id ? null : h))}
            className={hasWires ? "cursor-pointer outline-none" : undefined}
          >
            {/* wide transparent hit area / focus + probe halo */}
            {n.polys.map((p, i) => (
              <path key={`h${i}`} d={polyD(p)} fill="none" stroke={hl ? "rgba(242,245,250,0.22)" : probed ? "rgba(99,102,241,0.28)" : "transparent"} strokeWidth={hl ? 9 : probed ? 7 : 12} strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {n.polys.map((p, i) => (
              <path key={`w${i}`} d={polyD(p)} fill="none" stroke={col} strokeWidth={v === 1 ? 2 : 1.6} strokeDasharray={dash} strokeLinejoin="round" />
            ))}
            {n.stubs.map((s, i) => (
              <line key={`s${i}`} x1={s.a.x} y1={s.a.y} x2={s.b.x} y2={s.b.y} stroke={col} strokeWidth={v === 1 ? 2 : 1.6} strokeDasharray={dash} />
            ))}
            {n.dots.map((d, i) => (
              <circle key={`j${i}`} cx={d.x} cy={d.y} r={2.8} fill={col} />
            ))}
            {probed && tag && (
              <g aria-hidden="true" transform={`translate(${tag.x} ${tag.y - 9})`}>
                <rect x={-7} y={-6} width={14} height={12} rx={3} fill="#6366f1" />
                <text x={0} y={3} textAnchor="middle" fontSize={8.5} fontFamily="var(--font-mono)" fill="#f2f5fa">
                  {probeIdx + 1}
                </text>
              </g>
            )}
            {hasWires && <title>{`${n.label} = ${logicName(v)} — click to ${probed ? "remove from" : "add to"} the analyser`}</title>}
          </g>
        );
      })}

      {/* element symbols */}
      {[...geo.els.values()].map((g) => (
        <Symbol key={g.el.id} g={g} hatch={hatch} value={value} netOf={(pin) => netlist.netOfPin.get(pinKey({ el: g.el.id, pin }))} inputValue={inputValue} onToggleInput={onToggleInput} />
      ))}
    </svg>
  );
}

/** Where to put a probe tag: the middle of the longest horizontal segment. */
function tagPoint(p: ReadonlyArray<Pt>): Pt {
  let best = { x: (p[0].x + p[1].x) / 2, y: p[0].y };
  let len = -1;
  for (let i = 1; i < p.length; i++) {
    if (p[i].y !== p[i - 1].y) continue;
    const l = Math.abs(p[i].x - p[i - 1].x);
    if (l > len) {
      len = l;
      best = { x: (p[i].x + p[i - 1].x) / 2, y: p[i].y };
    }
  }
  return best;
}

const refText = { fontSize: 9.5, fontFamily: "var(--font-mono)", fill: "#9aa4b6" } as const;

function Symbol({ g, hatch, value, netOf, inputValue, onToggleInput }: { g: ElGeo; hatch: string; value: (net: string) => Logic | undefined; netOf: (pin: string) => string | undefined; inputValue: (id: string) => Logic | undefined; onToggleInput: (id: string) => void }) {
  const { el, box } = g;
  const T = `translate(${box.x} ${box.y})`;
  const out = (pin: string) => {
    const n = netOf(pin);
    return n ? value(n) : undefined;
  };
  switch (el.kind) {
    case "input": {
      const v = inputValue(el.id);
      const col = logicColor(v);
      return (
        <g transform={T} aria-hidden="true" className="cursor-pointer" onClick={() => onToggleInput(el.id)}>
          <text x={-6} y={14} textAnchor="end" {...refText} fill="#f2f5fa" fontSize={11}>
            {el.ref}
          </text>
          <rect x={0} y={0} width={40} height={20} rx={10} fill={v === 1 ? "rgba(34,211,238,0.16)" : "#03060c"} stroke={col} strokeWidth={1.4} />
          <circle cx={v === 1 ? 30 : 10} cy={10} r={6} fill={v === 1 ? col : v === 0 ? "#4b5a73" : LOGIC_COLOR.X} />
          <title>{`Input ${el.ref} = ${logicName(v)} (click to toggle)`}</title>
        </g>
      );
    }
    case "const0":
    case "const1":
      return (
        <g transform={T} aria-hidden="true">
          <rect width={20} height={20} rx={3} fill={BODY_FILL} stroke={BODY_STROKE} strokeWidth={1.2} />
          <text x={10} y={14} textAnchor="middle" {...refText} fontSize={11} fill={el.kind === "const1" ? LOGIC_COLOR["1"] : "#9aa4b6"}>
            {el.kind === "const1" ? "1" : "0"}
          </text>
        </g>
      );
    case "clock": {
      const col = logicColor(out("Y"));
      return (
        <g transform={T} aria-hidden="true">
          <text x={-6} y={14} textAnchor="end" {...refText} fill="#f2f5fa" fontSize={11}>
            {el.ref}
          </text>
          <rect width={40} height={20} rx={3} fill={BODY_FILL} stroke={BODY_STROKE} strokeWidth={1.2} />
          <path d="M6 14 H12 V6 H20 V14 H28 V6 H34" fill="none" stroke={col} strokeWidth={1.4} />
          <title>{`Clock ${el.ref}: period ${el.params?.period ?? "?"} ticks`}</title>
        </g>
      );
    }
    case "output": {
      const v = out("A");
      const fill = v === 1 ? LOGIC_COLOR["1"] : v === 0 ? "#111a2b" : v === "X" ? `url(#${hatch})` : "transparent";
      return (
        <g transform={T} aria-hidden="true">
          {v === 1 && <circle cx={10} cy={10} r={15} fill="rgba(34,211,238,0.18)" />}
          <circle cx={10} cy={10} r={10} fill={fill} stroke={v === 1 ? "#a5f3fc" : v === "X" ? LOGIC_COLOR.X : "#4b5a73"} strokeWidth={1.4} strokeDasharray={v === "Z" || v === undefined ? "3 2" : undefined} />
          <text x={26} y={14} {...refText} fill="#f2f5fa" fontSize={11}>
            {el.ref}
          </text>
          <title>{`Output ${el.ref} = ${logicName(v)}`}</title>
        </g>
      );
    }
    case "not":
    case "buffer":
      return (
        <g transform={T} aria-hidden="true">
          <path d={gateBodyPath(el.kind, 40)} fill={BODY_FILL} stroke={BODY_STROKE} strokeWidth={1.4} strokeLinejoin="round" />
          {el.kind === "not" && <circle cx={36} cy={20} r={4} fill={BODY_FILL} stroke={BODY_STROKE} strokeWidth={1.4} />}
          <text x={14} y={-5} textAnchor="middle" {...refText}>
            {el.ref}
          </text>
          <title>{`${el.ref} · ${el.kind.toUpperCase()}`}</title>
        </g>
      );
    case "dff": {
      const lbl = { ...refText, fontSize: 9, fill: "#c3cad6" };
      return (
        <g transform={T} aria-hidden="true">
          <rect width={60} height={80} rx={3} fill={BODY_FILL} stroke={BODY_STROKE} strokeWidth={1.4} />
          <text x={5} y={23} {...lbl}>D</text>
          <path d="M0 53 L8 60 L0 67" fill="none" stroke={BODY_STROKE} strokeWidth={1.2} />
          <text x={55} y={23} textAnchor="end" {...lbl}>Q</text>
          <text x={55} y={63} textAnchor="end" {...lbl}>Q̅</text>
          {el.params?.clr && <text x={30} y={76} textAnchor="middle" {...lbl} fontSize={7.5}>CLR</text>}
          {el.params?.pre && <text x={30} y={10} textAnchor="middle" {...lbl} fontSize={7.5}>PRE</text>}
          <text x={30} y={44} textAnchor="middle" {...refText}>
            {el.ref}
          </text>
          <title>{`${el.ref} · D flip-flop (rising edge${el.params?.clr ? ", async CLR" : ""}${el.params?.pre ? ", async PRE" : ""})`}</title>
        </g>
      );
    }
    case "and":
    case "or":
    case "nand":
    case "nor":
    case "xor":
    case "xnor": {
      const h = box.h || gateH(2);
      return (
        <g transform={T} aria-hidden="true">
          <path d={gateBodyPath(el.kind, h)} fill={BODY_FILL} stroke={BODY_STROKE} strokeWidth={1.4} strokeLinejoin="round" />
          {(el.kind === "xor" || el.kind === "xnor") && <path d={xorBackPath(h)} fill="none" stroke={BODY_STROKE} strokeWidth={1.4} />}
          {isInverting(el.kind) && <circle cx={GATE_W + 4} cy={h / 2} r={4} fill={BODY_FILL} stroke={BODY_STROKE} strokeWidth={1.4} />}
          <text x={GATE_W / 2} y={-5} textAnchor="middle" {...refText}>
            {el.ref}
          </text>
          <title>{`${el.ref} · ${el.kind.toUpperCase()}${box.h > 40 ? ` (${box.h / 20} inputs)` : ""}`}</title>
        </g>
      );
    }
    default:
      return (
        <g transform={T} aria-hidden="true">
          <rect width={box.w} height={box.h} fill="none" stroke={LOGIC_COLOR.X} strokeDasharray="4 3" />
          <text x={4} y={12} {...refText} fill={LOGIC_COLOR.X}>
            {el.ref} ?
          </text>
        </g>
      );
  }
}
