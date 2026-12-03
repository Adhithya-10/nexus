"use client";

// Knowledge check: one answer per question, locked once chosen, with the explanation shown straight after. When every
// question is answered the score is recorded as the lesson's quizBest (storage keeps the best attempt).

import { useEffect, useRef, useState } from "react";

import { IconCheck, IconClose, IconReset } from "@/components/originkit/ui/shell/icons";
import { PASS_MARK } from "@/lib/nexus/learn/outline";
import type { QuizQuestion } from "@/lib/nexus/models";

export default function Quiz({ questions, best, onScore }: { questions: ReadonlyArray<QuizQuestion>; best: number | null; onScore: (score: number) => void }) {
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [attempt, setAttempt] = useState(1);
  const recorded = useRef(0);
  const answered = questions.filter((q) => answers[q.id] !== undefined).length;
  const correct = questions.filter((q) => answers[q.id] === q.answer).length;
  const done = questions.length > 0 && answered === questions.length;
  const score = questions.length ? correct / questions.length : 0;

  useEffect(() => {
    if (done && recorded.current !== attempt) {
      recorded.current = attempt;
      onScore(score);
    }
  }, [done, attempt, score, onScore]);

  return (
    <div className="flex flex-col gap-[var(--space-5)]">
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] text-[14px] text-[var(--muted)]">
        <span>
          {questions.length} questions · answer each to see why · {Math.round(PASS_MARK * 100)} % or more, with every part read, completes the lesson
        </span>
        {best !== null && (
          <span className="font-[family-name:var(--font-mono)] text-[12px] uppercase tracking-[0.1em]">
            Best <span className="text-[var(--accent)]">{Math.round(best * 100)} %</span>
          </span>
        )}
      </div>
      <ol className="m-0 flex list-none flex-col gap-[var(--space-4)] p-0">
        {questions.map((q, qi) => {
          const chosen = answers[q.id];
          const locked = chosen !== undefined;
          return (
            <li key={`${attempt}-${q.id}`} className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[var(--surface)] p-[var(--space-4)]">
              <fieldset className="m-0 flex min-w-0 flex-col gap-[var(--space-3)] border-0 p-0">
                <legend className="mb-[var(--space-3)] flex gap-[var(--space-3)] p-0 text-[16px] leading-[1.5] text-[var(--fg)]">
                  <span className="pt-[3px] font-[family-name:var(--font-mono)] text-[12px] text-[var(--muted)]">Q{qi + 1}</span>
                  <span>{q.prompt}</span>
                </legend>
                <div className="flex flex-col gap-1.5">
                  {q.choices.map((c, ci) => {
                    const isAnswer = ci === q.answer;
                    const isChosen = ci === chosen;
                    const state = !locked ? "idle" : isAnswer ? "right" : isChosen ? "wrong" : "other";
                    return (
                      <button
                        key={ci}
                        type="button"
                        disabled={locked}
                        aria-pressed={isChosen}
                        onClick={() => setAnswers((a) => (a[q.id] === undefined ? { ...a, [q.id]: ci } : a))}
                        className={`flex min-h-11 w-full items-center gap-[var(--space-3)] rounded-[var(--radius-sm)] border px-[var(--space-3)] py-2 text-left text-[15px] leading-snug transition-colors ${
                          state === "idle"
                            ? "cursor-pointer border-[var(--border)] bg-[#03060c] text-[var(--fg)] hover:border-[#2a3550]"
                            : state === "right"
                              ? "border-[color-mix(in_oklab,var(--accent)_60%,var(--border))] bg-[rgba(34,211,238,0.08)] text-[var(--fg)]"
                              : state === "wrong"
                                ? "border-[color-mix(in_oklab,var(--gold)_60%,var(--border))] bg-[var(--gold-soft)] text-[var(--fg)]"
                                : "border-[var(--border)] bg-transparent text-[var(--muted)]"
                        }`}
                      >
                        <span aria-hidden="true" className="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--border)] font-[family-name:var(--font-mono)] text-[11px] text-[var(--muted)]">
                          {state === "right" ? <IconCheck width={13} height={13} className="text-[var(--accent)]" /> : state === "wrong" ? <IconClose width={13} height={13} className="text-[var(--gold)]" /> : String.fromCharCode(65 + ci)}
                        </span>
                        <span className="min-w-0 flex-1">{c}</span>
                        {state === "right" && <span className="sr-only">(correct answer)</span>}
                        {state === "wrong" && <span className="sr-only">(your answer, incorrect)</span>}
                      </button>
                    );
                  })}
                </div>
                {locked && (
                  <p role="status" className="m-0 border-l-2 pl-[var(--space-3)] text-[14.5px] leading-[1.6] text-[var(--fg)]/90" style={{ borderColor: chosen === q.answer ? "var(--accent)" : "var(--gold)" }}>
                    <strong className={chosen === q.answer ? "text-[var(--accent)]" : "text-[var(--gold)]"}>{chosen === q.answer ? "Correct. " : "Not quite. "}</strong>
                    {q.explanation}
                  </p>
                )}
              </fieldset>
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-[var(--space-3)] rounded-[var(--radius-md)] border border-[var(--border)] px-[var(--space-4)] py-[var(--space-3)]" aria-live="polite">
        <span className="font-[family-name:var(--font-mono)] text-[13px] text-[var(--muted)]">
          {done ? (
            <>
              Score <span className={score >= PASS_MARK ? "text-[var(--accent)]" : "text-[var(--gold)]"}>{correct}/{questions.length} ({Math.round(score * 100)} %)</span> · saved
            </>
          ) : (
            `${answered}/${questions.length} answered`
          )}
        </span>
        <button
          type="button"
          disabled={answered === 0}
          onClick={() => {
            setAnswers({});
            setAttempt((a) => a + 1);
          }}
          className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border)] bg-transparent px-3 text-[13px] text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <IconReset width={15} height={15} /> Try again
        </button>
      </div>
    </div>
  );
}
