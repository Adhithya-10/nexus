// Project exports and the engineering report (Phase 10 M5).
//
// The file exports (project JSON, firmware files and bundle, notes, simulation settings) live in ./format.ts and are
// re-exported here so the UI has one module to import. This file adds the engineering report: a Markdown document
// (projectReport) and a printable, self-contained HTML version (projectReportHtml) built from the same blocks.
//
// The report never invents values: the DC operating point is solved NOW with lib/nexus/sim/dc.ts solveDc on the
// circuit as stored; saved results are listed with their status and a stale one (electrical key differs from the
// current circuit's) is flagged and its values are NOT reproduced. Compatibility claims stay within what exists: the
// SPICE netlist export is validated against NEXUS's own grammar checker only.

import { buildNetlist } from "../circuit/nets.ts";
import { bomRows, engNumber } from "../circuit/project.ts";
import { specOf } from "../circuit/parts.ts";
import { DEFAULTS, fmtA, fmtV, fmtW, solveDc, type DcResult } from "../sim/dc.ts";
import { parseLogic } from "../digital/model.ts";
import {
  ANALYSIS_KINDS,
  BOARD_LABEL,
  CATEGORY_LABEL,
  DIFFICULTY_LABEL,
  circuitKey,
  fileSlug,
  resultsWithStatus,
  type AnalysisKind,
  type ExportFile,
  type ProjectV3,
} from "./format.ts";

export { exportProjectV3Json, firmwareBundle, firmwareExports, notesMarkdown, projectFileName, simConfigExport, type ExportFile } from "./format.ts";

// ---------- Report blocks (rendered to Markdown and to HTML) ----------

type Block =
  | { readonly t: "p"; readonly text: string }
  | { readonly t: "h3"; readonly text: string }
  | { readonly t: "list"; readonly items: ReadonlyArray<string> }
  | { readonly t: "table"; readonly head: ReadonlyArray<string>; readonly rows: ReadonlyArray<ReadonlyArray<string>> }
  | { readonly t: "code"; readonly text: string; readonly lang?: string }
  | { readonly t: "flag"; readonly tone: "warn" | "info"; readonly text: string };

type Section = { readonly id: string; readonly title: string; readonly blocks: ReadonlyArray<Block> };

const ANALYSIS_LABEL: Readonly<Record<AnalysisKind, string>> = { dc: "DC operating point", ac: "AC sweep", tran: "Transient", digital: "Digital logic" };

/** A short, stable fingerprint of an electrical key (FNV-1a, 32 bit) for display; the full key is in the project file. */
export function keyFingerprint(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

const p = (text: string): Block => ({ t: "p", text });
const fv = (v: number | null) => (v === null ? "indeterminate" : fmtV(v));
const fa = (v: number | null) => (v === null ? "indeterminate" : fmtA(v));
const fw = (v: number | null) => (v === null ? "indeterminate" : fmtW(v));

function paramText(part: ProjectV3["circuit"]["parts"][number]): string {
  const s = specOf(part.kind);
  if (!s) return "";
  return s.params
    .map((ps) => {
      const v = part.params[ps.key] ?? ps.default;
      const shown = ps.kind === "number" ? `${engNumber(Number(v))}${ps.unit ? ` ${ps.unit}` : ""}` : ps.kind === "enum" ? (ps.options?.find((o) => o.v === v)?.label ?? String(v)) : String(v);
      return `${ps.label} = ${shown}`;
    })
    .join("; ");
}

function metadata(pr: ProjectV3, now: Date): Section {
  return {
    id: "metadata",
    title: "Project metadata",
    blocks: [
      {
        t: "table",
        head: ["Field", "Value"],
        rows: [
          ["Name", pr.name],
          ["Project id", pr.id],
          ["Category", CATEGORY_LABEL[pr.category]],
          ["Difficulty", DIFFICULTY_LABEL[pr.difficulty]],
          ["Tags", pr.tags.length ? pr.tags.join(", ") : "none"],
          ["Created", pr.createdAt],
          ["Last changed", pr.updatedAt],
          ["Generator", pr.generator],
          ["Format", "nexus.project version 3"],
          ["Circuit fingerprint", keyFingerprint(circuitKey(pr))],
          ["Report generated", now.toISOString()],
        ],
      },
      ...(pr.description ? [p(pr.description)] : []),
    ],
  };
}

function partsList(pr: ProjectV3): Section {
  const rows = bomRows(pr.circuit);
  const parts = pr.circuit.parts.filter((x) => x.kind !== "ground" && specOf(x.kind)?.sim !== "annotation");
  if (!rows.length) return { id: "bom", title: "Parts list (bill of materials)", blocks: [p("The circuit has no parts.")] };
  return {
    id: "bom",
    title: "Parts list (bill of materials)",
    blocks: [
      { t: "table", head: ["Qty", "Part", "Value", "References", "Simulation"], rows: rows.map((r) => [String(r.qty), r.part, r.value || "—", r.refs.join(" ") || "—", r.simulation]) },
      { t: "h3", text: "Part parameters" },
      { t: "table", head: ["Ref", "Part", "Parameters"], rows: parts.map((x) => [x.ref, specOf(x.kind)?.name ?? x.kind, paramText(x) || "—"]) },
    ],
  };
}

function netlist(pr: ProjectV3): Section {
  if (!pr.circuit.parts.length) return { id: "netlist", title: "Netlist", blocks: [p("No nets: the circuit is empty.")] };
  const nl = buildNetlist(pr.circuit);
  const ref = new Map(pr.circuit.parts.map((x) => [x.id, x.ref]));
  const blocks: Block[] = [
    p("Each net and the part pins on it, derived from the drawn wires and breadboard connections (ground is net 0)."),
    { t: "table", head: ["Net", "Pins"], rows: nl.nets.map((n) => [n.name + (n.labels.length && !n.labels.includes(n.name) ? ` (${n.labels.join(", ")})` : ""), n.pins.map((e) => `${ref.get(e.part) ?? e.part}.${e.pin}`).join(", ")]) },
  ];
  if (nl.unconnected.length) blocks.push({ t: "flag", tone: "warn", text: `Unconnected pins: ${nl.unconnected.map((e) => `${ref.get(e.part) ?? e.part}.${e.pin}`).join(", ")}.` });
  return { id: "netlist", title: "Netlist", blocks };
}

function diagList(r: DcResult): Block[] {
  if (!r.diagnostics.length) return [p("Diagnostics: none.")];
  return [{ t: "h3", text: "Diagnostics" }, { t: "list", items: r.diagnostics.map((d) => `${d.severity.toUpperCase()} ${d.code}: ${d.message}`) }];
}

function operatingPoint(pr: ProjectV3, dc: DcResult | null): Section {
  const title = "DC operating point (computed for this report)";
  if (!dc) return { id: "dc", title, blocks: [p("Not computed: the project has no analog circuit.")] };
  if (!dc.ok) return { id: "dc", title, blocks: [{ t: "flag", tone: "warn", text: "The DC solver could not produce an operating point for this circuit, so no values are reported." }, ...diagList(dc)] };
  const ref = new Map(pr.circuit.parts.map((x) => [x.id, x.ref]));
  const transistors = dc.parts.filter((x) => x.transistor);
  const blocks: Block[] = [
    p(`Solved now with NEXUS's DC solver (${dc.stats.method}, ${dc.stats.iterations} iteration${dc.stats.iterations === 1 ? "" : "s"}, ${dc.stats.unknowns} unknowns, largest KCL error ${dc.stats.kclMax.toExponential(2)} A). Voltages are relative to ground (net 0).`),
    { t: "h3", text: "Node voltages" },
    { t: "table", head: ["Net", "Voltage"], rows: dc.nodes.filter((n) => n.net !== "0").map((n) => [n.net, fv(n.v)]) },
    { t: "h3", text: "Parts: voltage, current, power" },
    p("V is from the part's first terminal to its second, I flows through it in that direction, P is the power absorbed (negative = delivering)."),
    { t: "table", head: ["Ref", "Part", "V", "I", "P", "State"], rows: dc.parts.map((x) => [x.ref || ref.get(x.id) || x.id, specOf(x.kind)?.name ?? x.kind, fv(x.v), fa(x.i), fw(x.p), x.transistor ? x.transistor.region : (x.state ?? "")]) },
  ];
  if (transistors.length) {
    blocks.push({ t: "h3", text: "Transistors" });
    blocks.push({
      t: "table",
      head: ["Ref", "Type", "Region", "Bias", "Current"],
      rows: transistors.map((x) => {
        const o = x.transistor!;
        return o.type === "bjt"
          ? [x.ref, o.polarity.toUpperCase(), o.region, `V_BE ${fmtV(o.vbe)}, V_CE ${fmtV(o.vce)}`, `I_C ${fmtA(o.ic)}, I_B ${fmtA(o.ib)}${o.beta !== null ? `, I_C/I_B ${o.beta.toFixed(1)}` : ""}`]
          : [x.ref, o.polarity.toUpperCase(), o.region, `V_GS ${fmtV(o.vgs)}, V_DS ${fmtV(o.vds)}, V_th ${fmtV(o.vth)}`, `I_D ${fmtA(o.id)}`];
      }),
    });
  }
  blocks.push(...diagList(dc));
  return { id: "dc", title, blocks };
}

function analyses(pr: ProjectV3): Section {
  const a = pr.analyses;
  const blocks: Block[] = [];
  if (!a || !ANALYSIS_KINDS.some((k) => a[k])) blocks.push(p("No analysis configuration is saved with this project."));
  else {
    if (a.active) blocks.push(p(`Active analysis: ${ANALYSIS_LABEL[a.active]}.`));
    for (const k of ANALYSIS_KINDS) {
      const c = a[k];
      if (!c) continue;
      blocks.push({ t: "h3", text: ANALYSIS_LABEL[k] });
      blocks.push({ t: "code", lang: "json", text: JSON.stringify(c, null, 2) });
    }
  }
  if (pr.instruments && (pr.instruments.scope || pr.instruments.dmm)) {
    blocks.push({ t: "h3", text: "Instruments" });
    blocks.push({ t: "code", lang: "json", text: JSON.stringify(pr.instruments, null, 2) });
  }
  return { id: "analyses", title: "Analysis configuration", blocks };
}

function savedResults(pr: ProjectV3): Section {
  const rs = resultsWithStatus(pr);
  if (!rs.length) return { id: "results", title: "Saved results", blocks: [p("No analysis results are saved with this project.")] };
  const key = circuitKey(pr);
  const blocks: Block[] = [
    { t: "table", head: ["Analysis", "Saved", "Status", "Circuit fingerprint at save"], rows: rs.map((r) => [ANALYSIS_LABEL[r.kind], r.savedAt, r.status === "current" ? "CURRENT" : "STALE", keyFingerprint(r.electricalKey)]) },
  ];
  const stale = rs.filter((r) => r.status === "stale");
  if (stale.length)
    blocks.push({
      t: "flag",
      tone: "warn",
      text: `STALE: ${stale.map((r) => ANALYSIS_LABEL[r.kind]).join(", ")} ${stale.length === 1 ? "was" : "were"} saved for a different circuit (the circuit fingerprint is now ${keyFingerprint(key)}). ${stale.length === 1 ? "Its values are" : "Their values are"} not reproduced here; run the analysis again.`,
    });
  return { id: "results", title: "Saved results", blocks };
}

function assumptions(pr: ProjectV3): Section {
  const kinds = [...new Set(pr.circuit.parts.map((x) => x.kind))].filter((k) => k !== "ground" && specOf(k)?.sim !== "annotation");
  const models = kinds.map((k) => {
    const s = specOf(k);
    return s ? `${s.name}: ${s.model}${s.sim !== "supported" ? " (no simulation model: design-only)" : ""}` : `${k}: unknown part`;
  });
  return {
    id: "assumptions",
    title: "Simulation assumptions",
    blocks: [
      {
        t: "list",
        items: [
          "Sources are ideal: voltage sources have zero internal resistance, current sources infinite; wires and breadboard connections are ideal 0 Ω.",
          "DC analysis: capacitors are open circuits, inductors are short circuits, switches are ideal (0 Ω closed, open when open).",
          "Diodes and LEDs use the Shockley exponential with series resistance; BJTs use transport-form Ebers–Moll with the Early effect; MOSFETs use the level-1 square law. Device temperature is the SPICE default, 27 °C.",
          `Solver: Modified Nodal Analysis with Newton–Raphson; tolerances reltol ${DEFAULTS.reltol.toExponential()}, vntol ${DEFAULTS.vntol.toExponential()} V, abstol ${DEFAULTS.abstol.toExponential()} A, gmin ${DEFAULTS.gmin.toExponential()} S, at most ${DEFAULTS.maxIter} Newton iterations per attempt (then gmin stepping, then source stepping).`,
          "No parasitics, tolerances, thermal effects or component ratings are simulated beyond the warnings the solver reports.",
        ],
      },
      ...(models.length ? [{ t: "h3", text: "Models used in this circuit" } as Block, { t: "list", items: models } as Block] : []),
      { t: "h3", text: "Compatibility" },
      p("The SPICE netlist export (Build → Export) is validated against NEXUS's own grammar checker only; it has not been verified in any external SPICE or EDA tool. No other EDA format is exported."),
    ],
  };
}

/** Data bytes in an Intel HEX text (record type 00), or null when it is not Intel HEX. */
export function hexDataBytes(hex: string): number | null {
  let n = 0;
  let records = 0;
  for (const raw of hex.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (!/^:[0-9A-Fa-f]{10,}$/.test(line)) return null;
    records++;
    if (line.slice(7, 9) === "00") n += parseInt(line.slice(1, 3), 16);
  }
  return records ? n : null;
}

function firmware(pr: ProjectV3): Section {
  const f = pr.firmware;
  if (!f) return { id: "firmware", title: "Firmware", blocks: [p("No firmware is saved with this project.")] };
  const hex = f.files.filter((x) => x.kind === "hex");
  const blocks: Block[] = [
    p(`Board: ${BOARD_LABEL[f.board]}. ${f.files.length} file${f.files.length === 1 ? "" : "s"}${f.activeFile ? `; active file ${f.activeFile}` : ""}.`),
    { t: "table", head: ["File", "Kind", "Lines", "Size"], rows: f.files.map((x) => [x.path, x.kind, String(x.content.split("\n").length), `${x.content.length} chars`]) },
  ];
  for (const h of hex) {
    const n = hexDataBytes(h.content);
    blocks.push(p(n === null ? `${h.path} is marked as firmware but is not valid Intel HEX.` : `${h.path}: Intel HEX, ${n} bytes of program data.`));
  }
  blocks.push(
    p(
      f.board === "arduino-uno-r3"
        ? "NEXUS can run ATmega328P Intel HEX firmware in its browser emulator (/embedded). Source files such as .ino are reference text only: NEXUS has no C/C++ compiler."
        : "NEXUS has no emulator for this board: the files are source only and must be built and flashed with the vendor toolchain.",
    ),
  );
  return { id: "firmware", title: "Firmware", blocks };
}

function logic(pr: ProjectV3): Section | null {
  if (!pr.logic) return null;
  const r = parseLogic(pr.logic);
  if (!r.ok) return { id: "logic", title: "Digital logic", blocks: [{ t: "flag", tone: "warn", text: `The digital logic document cannot be read: ${r.error}` }] };
  const counts = new Map<string, number>();
  for (const e of r.doc.elements) counts.set(e.kind, (counts.get(e.kind) ?? 0) + 1);
  return {
    id: "logic",
    title: "Digital logic",
    blocks: [p(`“${r.doc.name}”: ${r.doc.elements.length} elements and ${r.doc.wires.length} wires (${[...counts].map(([k, n]) => `${n}× ${k}`).join(", ")}). Simulated by NEXUS's event-driven four-state (0, 1, X, Z) logic engine over integer time ticks (gate delays from each element's parameters, default 1 tick); no analog timing.`)],
  };
}

function notesSection(pr: ProjectV3): Section {
  const body = pr.notes.trim();
  return { id: "notes", title: "Project notes", blocks: body ? [{ t: "code", lang: "markdown", text: body }] : [p("No notes.")] };
}

export type ReportOptions = { readonly now?: Date };

function sections(pr: ProjectV3, opts: ReportOptions = {}): { title: string; sections: Section[] } {
  const now = opts.now ?? new Date();
  const dc = pr.circuit.parts.length ? solveDc(pr.circuit) : null;
  const list = [metadata(pr, now), partsList(pr), netlist(pr), operatingPoint(pr, dc), analyses(pr), savedResults(pr), assumptions(pr), firmware(pr), logic(pr), notesSection(pr)].filter((s): s is Section => s !== null);
  return { title: `${pr.name}: engineering report`, sections: list.map((x, i) => ({ ...x, title: `${i + 1}. ${x.title}` })) };
}

// ---------- Markdown ----------

const mdCell = (s: string) => s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");

function blockMd(b: Block): string {
  switch (b.t) {
    case "p":
      return b.text;
    case "h3":
      return `### ${b.text}`;
    case "list":
      return b.items.map((x) => `- ${x.replace(/\r?\n/g, " ")}`).join("\n");
    case "table":
      return [`| ${b.head.map(mdCell).join(" | ")} |`, `| ${b.head.map(() => "---").join(" | ")} |`, ...b.rows.map((r) => `| ${r.map(mdCell).join(" | ")} |`)].join("\n");
    case "code": {
      const fence = b.text.includes("```") ? "~~~~" : "```";
      return `${fence}${b.lang ?? ""}\n${b.text}\n${fence}`;
    }
    case "flag":
      return `> **${b.tone === "warn" ? "Warning" : "Note"}:** ${b.text}`;
  }
}

/** The engineering report as Markdown. */
export function projectReport(pr: ProjectV3, opts: ReportOptions = {}): string {
  const r = sections(pr, opts);
  const out = [`# ${r.title}`, "", "_Generated by NEXUS from the project as stored in this browser. DC values are computed at generation time._"];
  for (const s of r.sections) {
    out.push("", `## ${s.title}`);
    for (const b of s.blocks) out.push("", blockMd(b));
  }
  return out.join("\n") + "\n";
}

export function reportMarkdownFile(pr: ProjectV3, opts: ReportOptions = {}): ExportFile {
  return { filename: `${fileSlug(pr.name)}.report.md`, content: projectReport(pr, opts), mime: "text/markdown" };
}

// ---------- Printable HTML ----------

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

function blockHtml(b: Block): string {
  switch (b.t) {
    case "p":
      return `<p>${esc(b.text)}</p>`;
    case "h3":
      return `<h3>${esc(b.text)}</h3>`;
    case "list":
      return `<ul>${b.items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
    case "table":
      return `<div class="tw"><table><thead><tr>${b.head.map((h) => `<th scope="col">${esc(h)}</th>`).join("")}</tr></thead><tbody>${b.rows
        .map((r) => `<tr>${r.map((c) => `<td${c === "STALE" ? ' class="stale"' : c === "CURRENT" ? ' class="cur"' : ""}>${esc(c)}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></div>`;
    case "code":
      return `<pre><code>${esc(b.text)}</code></pre>`;
    case "flag":
      return `<p class="flag ${b.tone}" role="note"><strong>${b.tone === "warn" ? "Warning" : "Note"}:</strong> ${esc(b.text)}</p>`;
  }
}

const CSS = `
:root{color-scheme:light dark;--bg:#05080f;--panel:#0c1220;--fg:#e8edf5;--muted:#8b96ab;--line:#1c2638;--cyan:#22d3ee;--indigo:#6366f1;--gold:#d4a64a}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:960px;margin:0 auto;padding:32px 20px 64px}
header{border-bottom:1px solid var(--line);padding-bottom:16px;margin-bottom:8px}
.eyebrow{font:11px/1 ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:.14em;text-transform:uppercase;color:var(--cyan)}
h1{font-size:26px;line-height:1.2;margin:10px 0 6px;letter-spacing:-.015em}
h2{font-size:18px;margin:32px 0 10px;padding-top:12px;border-top:1px solid var(--line);color:var(--fg)}
h3{font-size:14px;margin:18px 0 8px;color:var(--gold);font-weight:600}
p,li{color:#c6cfdd}
.tw{overflow-x:auto;border:1px solid var(--line);border-radius:8px;margin:8px 0}
table{border-collapse:collapse;width:100%;font-size:13px}
th{text-align:left;font:10.5px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);background:var(--panel);padding:8px 10px}
td{padding:7px 10px;border-top:1px solid var(--line);vertical-align:top;font-variant-numeric:tabular-nums;word-break:break-word}
td.stale{color:var(--gold);font-weight:700}td.cur{color:var(--cyan);font-weight:700}
pre{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:12px;overflow-x:auto;font-size:12.5px;white-space:pre-wrap;word-break:break-word}
.flag{border-left:3px solid var(--indigo);background:rgba(99,102,241,.08);padding:10px 12px;border-radius:6px}
.flag.warn{border-left-color:var(--gold);background:rgba(212,166,74,.1)}
.actions{margin-top:12px}
button{font:inherit;font-size:13px;border:1px solid var(--cyan);background:transparent;color:var(--cyan);border-radius:6px;padding:6px 12px;cursor:pointer}
button:focus-visible{outline:2px solid var(--cyan);outline-offset:2px}
@media (max-width:480px){main{padding:20px 12px 48px}h1{font-size:21px}}
@media print{
  :root{--bg:#fff;--panel:#f4f6fa;--fg:#0b1220;--muted:#4a5568;--line:#d5dbe5;--cyan:#0e7490;--gold:#8a6414}
  body{font-size:11pt}p,li{color:#1f2937}.actions{display:none}main{padding:0;max-width:none}
  h2{break-after:avoid}table,pre,.flag{break-inside:avoid}.tw{overflow:visible}
}`;

/** The engineering report as one self-contained, printable HTML document (no scripts other than the Print button). */
export function projectReportHtml(pr: ProjectV3, opts: ReportOptions = {}): string {
  const r = sections(pr, opts);
  const body = r.sections.map((s) => `<section aria-labelledby="s-${s.id}"><h2 id="s-${s.id}">${esc(s.title)}</h2>${s.blocks.map(blockHtml).join("\n")}</section>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(r.title)}</title>
<style>${CSS}</style>
</head>
<body>
<main>
<header>
<div class="eyebrow">NEXUS · Engineering report</div>
<h1>${esc(r.title)}</h1>
<p>Generated from the project as stored in this browser. DC values are computed at generation time.</p>
<div class="actions"><button type="button" onclick="window.print()">Print or save as PDF</button></div>
</header>
${body}
</main>
</body>
</html>
`;
}

export function reportHtmlFile(pr: ProjectV3, opts: ReportOptions = {}): ExportFile {
  return { filename: `${fileSlug(pr.name)}.report.html`, content: projectReportHtml(pr, opts), mime: "text/html" };
}
