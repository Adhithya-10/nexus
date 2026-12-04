"use client";

// Assistant panel (not NEXUS AI, which is planned): the local engineering assistant (lib/nexus/assist) on the open circuit.
//
// It is a deterministic rule engine over the circuit and the simulators' results, and the panel says so. Findings show
// their certainty (confirmed vs potential), their evidence and a suggested correction. A correction is never applied
// silently: "Review" opens a dialog with the edits and the before/after DC values from two real solves, and only
// "Apply change" hands the new document to the editor (one undo step). Questions are answered from the same engine;
// unsupported questions are answered as unsupported. History is kept in this browser only.

import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { useModalFocus } from "../shared/modal-focus";

import { ask, circuitHealth, diagnose, previewChange, suggestQuestions, LOCAL_PROVIDER, type AcContext, type Answer, type Finding, type Level, type ProposedChange, type TranContext } from "@/lib/nexus/assist";
import type { CircuitDoc } from "@/lib/nexus/circuit/model";
import { COMPONENT_NAMES, lessonBySlug } from "@/lib/nexus/registry";
import type { DcResult } from "@/lib/nexus/sim/dc";
import type { StoreSpec } from "@/lib/nexus/storage";
import { useStore } from "@/components/originkit/ui/shell/store";
import Recommendations from "./recommendations";

// ---------- Local history ----------

type HistoryItem = { readonly at: string; readonly circuit: string; readonly question: string; readonly intent: string; readonly supported: boolean; readonly summary: string };
const HISTORY: StoreSpec<ReadonlyArray<HistoryItem>> = {
  key: "nexus.assist.history",
  version: 1,
  fallback: [],
  validate: (d) =>
    Array.isArray(d)
      ? d
          .filter((x): x is HistoryItem => !!x && typeof x === "object" && typeof x.question === "string" && typeof x.summary === "string" && typeof x.at === "string")
          .slice(0, 40)
      : undefined,
};

const LEVELS: ReadonlyArray<{ v: Level; label: string }> = [
  { v: "beginner", label: "Beginner" },
  { v: "intermediate", label: "Intermediate" },
  { v: "professional", label: "Professional" },
];

const SEV_STYLE = {
  error: "border-[#ff7a85]/45 text-[#ff9aa2]",
  warning: "border-[var(--gold)]/45 text-[var(--gold)]",
  info: "border-[var(--border)] text-[var(--muted)]",
} as const;

const chip = "inline-flex h-[19px] shrink-0 items-center rounded-[4px] border px-1.5 font-[family-name:var(--font-mono)] text-[9.5px] uppercase tracking-[0.06em]";
const btn =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 text-[12.5px] text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-40";
const primary =
  "inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border border-transparent bg-[var(--accent)] px-3 text-[12.5px] font-medium text-[var(--accent-fg)] transition-colors hover:bg-[#67e8f9] disabled:opacity-50";

export type AssistPanelProps = {
  readonly doc: CircuitDoc;
  readonly circuitName: string;
  readonly dc?: DcResult | null;
  readonly ac?: AcContext;
  readonly tran?: TranContext;
  /** Part id the user has selected: questions about "this part" use it. */
  readonly selectedPart?: string | null;
  /** Commits a confirmed change as one undo step. Absent: proposals can be reviewed but not applied here. */
  readonly onApply?: (doc: CircuitDoc, message: string) => void;
  /** Where to apply when onApply is absent (e.g. "Open in Build"). */
  readonly applyElsewhere?: { readonly href: string; readonly label: string };
  readonly onHighlight?: (parts: ReadonlyArray<string>, nets: ReadonlyArray<string>) => void;
};

export default function AssistPanel(props: AssistPanelProps) {
  const { doc, circuitName, dc, ac, tran, selectedPart, onApply, applyElsewhere, onHighlight } = props;
  const [level, setLevel] = useState<Level>("intermediate");
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<{ q: string; a: Answer; level: Level } | null>(null);
  const [review, setReview] = useState<ProposedChange | null>(null);
  const [history, setHistory] = useStore(HISTORY);
  const deferred = useDeferredValue(doc);

  const ctx = useMemo(() => ({ doc: deferred, dc: dc ?? undefined, ac, tran, meta: { name: circuitName } }), [deferred, dc, ac, tran, circuitName]);
  const findings = useMemo(() => (deferred.parts.length ? diagnose(ctx) : []), [ctx, deferred.parts.length]);
  const health = useMemo(() => circuitHealth(ctx, findings), [ctx, findings]);
  const refOf = useMemo(() => new Map(doc.parts.map((p) => [p.id, p.ref])), [doc]);
  const suggested = useMemo(() => suggestQuestions(deferred, { dcFailed: !!dc && !dc.ok, hasTran: !!tran }), [deferred, dc, tran]);
  const stale = deferred !== doc;

  const submit = useCallback(
    (q: string) => {
      const text = q.trim();
      if (!text) return;
      const a = ask(text, { ...ctx, doc }, level, selectedPart ? { part: selectedPart } : {});
      setAnswer({ q: text, a, level });
      setHistory((h) => [{ at: new Date().toISOString(), circuit: circuitName, question: text, intent: a.intent, supported: a.supported, summary: a.summary }, ...h].slice(0, 40));
      if (a.highlights.parts.length || a.highlights.nets.length) onHighlight?.(a.highlights.parts, a.highlights.nets);
    },
    [ctx, doc, level, selectedPart, circuitName, setHistory, onHighlight],
  );

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5 px-4 py-5 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <span className="label">{LOCAL_PROVIDER.label}</span>
          <h2 className="m-0 text-[22px] tracking-[-0.02em]">Engineering assistant</h2>
          <p className="m-0 max-w-[62ch] text-[13px] leading-[1.55] text-[var(--muted)]">
            Checks and answers computed from this circuit&rsquo;s netlist, rule check and simulation results with fixed engineering rules. It is not a language model and runs entirely in your browser.
          </p>
        </div>
        <div role="radiogroup" aria-label="Explanation level" className="flex rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] p-0.5">
          {LEVELS.map((l) => (
            <button
              key={l.v}
              type="button"
              role="radio"
              aria-checked={level === l.v}
              onClick={() => setLevel(l.v)}
              className="h-7 cursor-pointer rounded-[4px] border-0 bg-transparent px-2.5 text-[12px] text-[var(--muted)] hover:text-[var(--fg)] aria-checked:bg-[rgba(34,211,238,0.12)] aria-checked:text-[var(--fg)]"
            >
              {l.label}
            </button>
          ))}
        </div>
      </header>

      {/* Health */}
      <section aria-label="Circuit health" className="instrument flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3.5" aria-busy={stale || undefined}>
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`size-2.5 rounded-full ${health.status === "errors" ? "bg-[#ff7a85]" : health.status === "warnings" ? "bg-[var(--gold)]" : health.status === "notes" ? "bg-[var(--muted)]" : "bg-[var(--accent)]"}`}
          />
          <span className="text-[14px] text-[var(--fg)]">{doc.parts.length ? health.statusText : "No circuit yet"}</span>
        </div>
        <dl className="m-0 flex gap-5 font-[family-name:var(--font-mono)] text-[12px] tabular-nums">
          {(
            [
              ["Errors", health.counts.error],
              ["Warnings", health.counts.warning],
              ["Notes", health.counts.info],
              ["Confirmed", health.certainty.confirmed],
              ["Potential", health.certainty.potential],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="flex flex-col">
              <dt className="text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">{k}</dt>
              <dd className="m-0 text-[var(--fg)]">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="m-0 basis-full text-[11.5px] leading-[1.5] text-[var(--muted)]">{health.disclaimer}</p>
      </section>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        {/* Diagnostics */}
        <section aria-labelledby="as-diag" className="flex min-w-0 flex-col gap-2.5">
          <h3 id="as-diag" className="label m-0">
            Diagnostics ({findings.length})
          </h3>
          {!doc.parts.length && <p className="m-0 text-[13px] text-[var(--muted)]">Place parts or open an example to see diagnostics.</p>}
          {doc.parts.length > 0 && !findings.length && <p className="m-0 text-[13px] text-[var(--muted)]">No findings from the implemented checks.</p>}
          {findings.map((f) => (
            <FindingCard key={f.id} f={f} level={level} refOf={refOf} onReview={setReview} onHighlight={onHighlight} />
          ))}
        </section>

        {/* Ask */}
        <section aria-labelledby="as-ask" className="flex min-w-0 flex-col gap-2.5">
          <h3 id="as-ask" className="label m-0">
            Ask about this circuit
          </h3>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit(question);
            }}
          >
            <label htmlFor="as-q" className="sr-only">
              Question
            </label>
            <input
              id="as-q"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={selectedPart ? `e.g. What happens if I change ${refOf.get(selectedPart) ?? "this part"}?` : "e.g. Why is my LED not turning on?"}
              className="h-9 min-w-0 flex-1 rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-2.5 text-[13px] text-[var(--fg)] outline-none placeholder:text-[#6b7588] focus-visible:border-[var(--accent)]"
            />
            <button type="submit" className={primary} disabled={!question.trim() || !doc.parts.length}>
              Ask
            </button>
          </form>
          <div className="flex flex-wrap gap-1.5" aria-label="Suggested questions for this circuit">
            {suggested.map((q) => (
              <button
                key={q}
                type="button"
                disabled={!doc.parts.length}
                onClick={() => {
                  setQuestion(q);
                  submit(q);
                }}
                className="h-7 cursor-pointer rounded-full border border-[var(--border)] bg-transparent px-2.5 text-[11.5px] text-[var(--muted)] hover:border-[var(--accent)]/50 hover:text-[var(--fg)] disabled:opacity-40"
              >
                {q.replace(/ \(.*\)$/, "")}
              </button>
            ))}
          </div>
          {answer && <AnswerCard a={answer.a} q={answer.q} level={answer.level} refOf={refOf} onReview={setReview} onHighlight={onHighlight} />}

          <details className="instrument group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.14em] text-[var(--muted)] hover:text-[var(--fg)]">
              Guided calculations
              <span className="transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="border-t border-[var(--border)] p-3.5">
              <Recommendations doc={doc} onPropose={setReview} compact />
            </div>
          </details>

          <details className="instrument group">
            <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.14em] text-[var(--muted)] hover:text-[var(--fg)]">
              History ({history.length}) · this browser only
              <span className="transition-transform group-open:rotate-90">›</span>
            </summary>
            <div className="flex flex-col gap-2 border-t border-[var(--border)] p-3.5">
              {!history.length && <p className="m-0 text-[12.5px] text-[var(--muted)]">Questions you ask are listed here.</p>}
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {history.slice(0, 12).map((h, i) => (
                  <li key={`${h.at}-${i}`} className="text-[12.5px] leading-[1.45]">
                    <button type="button" onClick={() => setQuestion(h.question)} className="cursor-pointer border-0 bg-transparent p-0 text-left text-[var(--fg)] hover:text-[var(--accent)]">
                      {h.question}
                    </button>
                    <span className="block text-[11.5px] text-[var(--muted)]">
                      {h.circuit} · {h.supported ? h.summary.slice(0, 110) : "Outside the engine's supported questions"}
                    </span>
                  </li>
                ))}
              </ul>
              {history.length > 0 && (
                <button type="button" className={`${btn} w-fit`} onClick={() => setHistory([])}>
                  Clear history
                </button>
              )}
            </div>
          </details>
        </section>
      </div>

      {review && <ReviewDialog doc={doc} change={review} onClose={() => setReview(null)} onApply={onApply} applyElsewhere={applyElsewhere} />}
    </div>
  );
}

// ---------- Pieces ----------

function RefLinks({ lessons, components }: { lessons: ReadonlyArray<string>; components: ReadonlyArray<string> }) {
  if (!lessons.length && !components.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
      {lessons.map((s) => (
        <a key={s} href={`/learn/${s}`} className="text-[var(--accent)] underline-offset-2 hover:underline">
          Lesson: {lessonBySlug(s)?.title ?? s}
        </a>
      ))}
      {components.map((c) => (
        <a key={c} href={`/components/${c}`} className="text-[var(--muted)] underline-offset-2 hover:text-[var(--fg)] hover:underline">
          {(COMPONENT_NAMES as Record<string, string>)[c] ?? c}
        </a>
      ))}
    </div>
  );
}

function Evidence({ items }: { items: Finding["evidence"] }) {
  if (!items.length) return null;
  return (
    <table className="w-full border-collapse text-left text-[12px]">
      <caption className="sr-only">Evidence</caption>
      <tbody>
        {items.map((e, i) => (
          <tr key={i} className="border-t border-[var(--border)]">
            <th scope="row" className="py-1 pr-3 font-normal text-[var(--muted)]">
              {e.label}
            </th>
            <td className="py-1 pr-3 font-[family-name:var(--font-mono)] tabular-nums text-[var(--fg)]">{e.value}</td>
            <td className="py-1 font-[family-name:var(--font-mono)] text-[11.5px] text-[var(--gold)]">{e.formula ?? ""}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function FindingCard({ f, level, refOf, onReview, onHighlight }: { f: Finding; level: Level; refOf: Map<string, string>; onReview: (c: ProposedChange) => void; onHighlight?: AssistPanelProps["onHighlight"] }) {
  const [open, setOpen] = useState(f.severity === "error");
  const where = [...f.parts.map((p) => refOf.get(p) ?? p), ...f.nets.map((n) => `net ${n}`)].join(", ");
  return (
    <article className={`instrument overflow-hidden border-l-2 ${f.severity === "error" ? "border-l-[#ff7a85]" : f.severity === "warning" ? "border-l-[var(--gold)]" : "border-l-[var(--border)]"}`}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full cursor-pointer items-start gap-2 border-0 bg-transparent px-3.5 py-2.5 text-left">
        <span className={`${chip} ${SEV_STYLE[f.severity]}`}>{f.severity}</span>
        <span className={`${chip} ${f.certainty === "confirmed" ? "border-[var(--accent)]/40 text-[var(--accent)]" : "border-[var(--border)] text-[var(--muted)]"}`}>{f.certainty}</span>
        <span className="min-w-0 flex-1 text-[13px] leading-[1.45] text-[var(--fg)]">
          {f.title}
          {where && <span className="block text-[11.5px] text-[var(--muted)]">{where}</span>}
        </span>
      </button>
      {open && (
        <div className="flex flex-col gap-2.5 border-t border-[var(--border)] px-3.5 py-3">
          <p className="m-0 text-[12.5px] leading-[1.55] text-[var(--fg)]">{level === "beginner" ? f.explanation.split(/(?<=\.)\s/)[0] : f.explanation}</p>
          {level !== "beginner" && <Evidence items={f.evidence} />}
          {level === "beginner" && f.evidence.length > 0 && <Evidence items={f.evidence.slice(0, 2)} />}
          <p className="m-0 text-[12.5px] leading-[1.55] text-[var(--muted)]">
            <span className="text-[var(--fg)]">Suggestion:</span> {f.suggestion}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {(f.parts.length > 0 || f.nets.length > 0) && onHighlight && (
              <button type="button" className={btn} onClick={() => onHighlight(f.parts, f.nets)}>
                Highlight
              </button>
            )}
            {f.fix && (
              <button type="button" className={btn} onClick={() => onReview(f.fix!)}>
                Review fix: {f.fix.title}
              </button>
            )}
            <span className="font-[family-name:var(--font-mono)] text-[10.5px] text-[#6b7588]">{f.code}</span>
          </div>
          <RefLinks lessons={f.refs.lessons} components={f.refs.components} />
        </div>
      )}
    </article>
  );
}

function AnswerCard({ a, q, level, refOf, onReview, onHighlight }: { a: Answer; q: string; level: Level; refOf: Map<string, string>; onReview: (c: ProposedChange) => void; onHighlight?: AssistPanelProps["onHighlight"] }) {
  return (
    <article aria-live="polite" className="instrument flex flex-col gap-2.5 px-3.5 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="font-[family-name:var(--font-mono)] text-[10.5px] uppercase tracking-[0.12em] text-[var(--muted)]">
          {a.supported ? `${a.intent.replace(/-/g, " ")} · ${level}` : "Not supported by the local engine"}
        </span>
      </div>
      <p className="m-0 text-[12px] text-[var(--muted)]">&ldquo;{q}&rdquo;</p>
      <p className={`m-0 text-[13.5px] leading-[1.55] ${a.supported ? "text-[var(--fg)]" : "text-[var(--gold)]"}`}>{a.summary}</p>
      {a.steps.length > 0 && (
        <ol className="m-0 flex list-decimal flex-col gap-1.5 pl-5 text-[12.5px] leading-[1.5] text-[var(--fg)]">
          {a.steps.map((s, i) => (
            <li key={i}>
              {s.text}
              {s.equation && <code className="ml-1.5 rounded bg-[rgba(242,245,250,0.05)] px-1 font-[family-name:var(--font-mono)] text-[12px] text-[var(--gold)]">{s.equation}</code>}
              {s.value && <span className="ml-1.5 font-[family-name:var(--font-mono)] tabular-nums text-[var(--accent)]">= {s.value}</span>}
            </li>
          ))}
        </ol>
      )}
      {(a.findings ?? []).filter((f) => f.fix).length > 0 && (
        <div className="flex flex-wrap gap-2">
          {(a.findings ?? [])
            .filter((f) => f.fix)
            .map((f) => (
              <button key={f.id} type="button" className={btn} onClick={() => onReview(f.fix!)}>
                Review fix: {f.fix!.title}
              </button>
            ))}
        </div>
      )}
      {(a.highlights.parts.length > 0 || a.highlights.nets.length > 0) && onHighlight && (
        <button type="button" className={`${btn} w-fit`} onClick={() => onHighlight(a.highlights.parts, a.highlights.nets)}>
          Highlight {[...a.highlights.parts.map((p) => refOf.get(p) ?? p), ...a.highlights.nets].slice(0, 4).join(", ")}
        </button>
      )}
      <RefLinks lessons={a.refs.lessons} components={a.refs.components} />
    </article>
  );
}

function ReviewDialog({ doc, change, onClose, onApply, applyElsewhere }: { doc: CircuitDoc; change: ProposedChange; onClose: () => void; onApply?: AssistPanelProps["onApply"]; applyElsewhere?: AssistPanelProps["applyElsewhere"] }) {
  const pv = useMemo(() => previewChange(doc, change), [doc, change]);
  const modalRef = useRef<HTMLDivElement>(null);
  useModalFocus(modalRef, onClose);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/60 p-4 backdrop-blur-[2px]" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={modalRef} role="dialog" aria-modal="true" aria-labelledby="as-review-title" className="instrument flex max-h-[86dvh] w-full max-w-[560px] flex-col overflow-hidden">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border)] pl-4 pr-2">
          <h2 id="as-review-title" className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">
            Review proposed change
          </h2>
          <button type="button" className={btn} onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-4">
          <div>
            <h3 className="m-0 text-[16px] text-[var(--fg)]">{change.title}</h3>
            <p className="m-0 mt-1 text-[12.5px] leading-[1.55] text-[var(--muted)]">{change.purpose}</p>
          </div>
          <div>
            <span className="label">Edits</span>
            <ul className="m-0 mt-1 flex list-disc flex-col gap-1 pl-5 font-[family-name:var(--font-mono)] text-[12.5px] text-[var(--fg)]">
              {pv.edits.map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
          {pv.ok ? (
            <div>
              <span className="label">Effect (DC, two real solves)</span>
              {pv.effects.length ? (
                <table className="mt-1 w-full border-collapse text-left text-[12.5px]">
                  <thead>
                    <tr className="text-[11px] text-[var(--muted)]">
                      <th className="py-1 font-normal">Quantity</th>
                      <th className="py-1 font-normal">Before</th>
                      <th className="py-1 font-normal">After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pv.effects.map((e) => (
                      <tr key={e.label} className="border-t border-[var(--border)] font-[family-name:var(--font-mono)] tabular-nums">
                        <td className="py-1 text-[var(--muted)]">{e.label}</td>
                        <td className="py-1 text-[var(--fg)]">{e.before}</td>
                        <td className="py-1 text-[var(--accent)]">{e.after}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="m-0 mt-1 text-[12.5px] text-[var(--muted)]">{pv.after && !pv.after.ok ? "The circuit does not solve after the change; see its diagnostics after applying." : "No DC quantity changes (the edit affects ratings or AC/transient behaviour only)."}</p>
              )}
            </div>
          ) : (
            <p className="m-0 text-[12.5px] text-[#ff9aa2]" role="alert">
              Cannot apply: {pv.message}
            </p>
          )}
          <p className="m-0 text-[11.5px] leading-[1.5] text-[var(--muted)]">Applying edits the circuit as one undo step (⌘Z reverts it). Nothing changes until you confirm.</p>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className={btn} onClick={onClose}>
              Cancel
            </button>
            {onApply ? (
              <button
                type="button"
                className={primary}
                disabled={!pv.ok}
                onClick={() => {
                  onApply(pv.doc, `Applied: ${change.title}`);
                  onClose();
                }}
              >
                Apply change
              </button>
            ) : applyElsewhere ? (
              <a href={applyElsewhere.href} className={primary}>
                {applyElsewhere.label}
              </a>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
