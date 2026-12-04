"use client";

// DC operating point: solveDc on the selected circuit. Node voltages, a part table (V, I, P, state, transistor region)
// and the solver's diagnostics. Nothing is shown as a value when the solver reports an error.

import { useMemo } from "react";

import { TEMPLATES } from "@/lib/nexus/circuit/templates";
import { fmtA, fmtV, fmtW, solveDc, type PartResult } from "@/lib/nexus/sim/dc";
import { OriginBadge } from "@/components/originkit/ui/shell/controls";
import { Diagnostics, Panel, SourcePicker, useBuildCircuit, useResolvedSource, type SourceOption } from "./common";

const OPTIONS: ReadonlyArray<SourceOption> = TEMPLATES.map((t) => ({ id: t.id, name: t.name, blurb: t.blurb, build: t.build }));
const SKIP = new Set(["ground", "label"]);

const num = (v: number | null, f: (x: number) => string) => (v === null || !Number.isFinite(v) ? "—" : f(Math.abs(v) < 1e-15 ? 0 : v));

function region(p: PartResult): string {
  const t = p.transistor;
  if (!t) return p.state ?? "";
  if (t.type === "bjt") return `${t.polarity.toUpperCase()} ${t.region} · VBE ${fmtV(t.vbe)} · VCE ${fmtV(t.vce)} · IC ${fmtA(t.ic)}${t.beta !== null ? ` · β ${t.beta.toFixed(1)}` : ""}`;
  return `${t.polarity.toUpperCase()} ${t.region} · VGS ${fmtV(t.vgs)} · VDS ${fmtV(t.vds)} · ID ${fmtA(t.id)}`;
}

const th = "border-b border-[var(--border)] px-2 py-1.5 text-left font-[family-name:var(--font-mono)] text-[10.5px] font-normal uppercase tracking-[0.08em] text-[var(--muted)]";
const td = "border-b border-[var(--border)]/60 px-2 py-1.5 align-top font-[family-name:var(--font-mono)] text-[12.5px] tabular-nums";

export default function DcPanel({ example, onExample }: { example: string | null; onExample: (id: string) => void }) {
  const build = useBuildCircuit();
  const source = useResolvedSource(OPTIONS, example, build);
  const result = useMemo(() => (source.doc ? solveDc(source.doc) : null), [source.doc]);
  const tpl = TEMPLATES.find((t) => t.id === source.template);

  return (
    <div className="grid min-w-0 gap-[var(--space-4)] xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
        <SourcePicker options={OPTIONS} value={source.template ?? "my-build"} onChange={onExample} source={source} build={build} editable={() => true} />
        {tpl && (
          <Panel title="Expected">
            <p className="m-0 text-[13px] leading-[1.55] text-[var(--muted)]">{tpl.expect}</p>
          </Panel>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-[var(--space-4)]">
        <Panel title="DC operating point" aside={<OriginBadge origin="circuit-simulation" />}>
          {!result ? (
            <p className="m-0 text-[13px] text-[var(--muted)]">No circuit to solve.</p>
          ) : (
            <>
              <Diagnostics items={result.diagnostics} empty="No diagnostics: the operating point converged cleanly." />
              {result.ok && (
                <>
                  <div className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--accent)]" tabIndex={0} role="region" aria-label="Node voltages table">
                    <table className="w-full min-w-[280px] border-collapse">
                      <caption className="mb-1 text-left text-[12px] text-[var(--muted)]">Node voltages (to ground)</caption>
                      <thead>
                        <tr>
                          <th className={th} scope="col">Net</th>
                          <th className={`${th} text-right`} scope="col">Voltage</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.nodes.map((n) => (
                          <tr key={n.key}>
                            <td className={td}>{n.net === "0" ? "0 (ground)" : n.net}</td>
                            <td className={`${td} text-right text-[var(--accent)]`}>{num(n.v, fmtV)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--accent)]" tabIndex={0} role="region" aria-label="Part results table">
                    <table className="w-full min-w-[560px] border-collapse">
                      <caption className="mb-1 text-left text-[12px] text-[var(--muted)]">Parts (V and I from the first to the second terminal; P absorbed, negative = delivering)</caption>
                      <thead>
                        <tr>
                          <th className={th} scope="col">Ref</th>
                          <th className={th} scope="col">Kind</th>
                          <th className={`${th} text-right`} scope="col">V</th>
                          <th className={`${th} text-right`} scope="col">I</th>
                          <th className={`${th} text-right`} scope="col">P</th>
                          <th className={th} scope="col">State / region</th>
                        </tr>
                      </thead>
                      <tbody>
                        {result.parts
                          .filter((p) => !SKIP.has(p.kind))
                          .map((p) => (
                            <tr key={p.id}>
                              <td className={td}>{p.ref}</td>
                              <td className={`${td} text-[var(--muted)]`}>{p.kind}</td>
                              <td className={`${td} text-right`}>{num(p.v, fmtV)}</td>
                              <td className={`${td} text-right`}>{num(p.i, fmtA)}</td>
                              <td className={`${td} text-right`}>{num(p.p, fmtW)}</td>
                              <td className={`${td} ${p.transistor ? "text-[var(--gold)]" : "text-[var(--muted)]"}`}>{region(p)}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="m-0 font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--muted)]">
                    {result.stats.method} · {result.stats.iterations} iterations · {result.stats.unknowns} unknowns · KCL max {fmtA(result.stats.kclMax)} · ΣP {fmtW(result.stats.powerSum)}
                  </p>
                </>
              )}
            </>
          )}
        </Panel>
      </div>
    </div>
  );
}
