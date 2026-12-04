"use client";

// New project: start from an engineering template (a complete project built from the engines' example data, with
// notes and analysis settings), or from a blank circuit / one of Build's worked examples. Creating from a template
// shows where the new project can be opened (Build, Simulate, Embedded).

import { useId, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";

import { TEMPLATES } from "@/lib/nexus/circuit/templates";
import { CATEGORIES, CATEGORY_LABEL, DIFFICULTIES, DIFFICULTY_LABEL, LIMITS, type Category, type Difficulty, type NewProjectInit, type ProjectV3 } from "@/lib/nexus/projects/format";
import { ENGINEERING_TEMPLATES, templateLinks, type EngineeringTemplate, type TemplateLink } from "@/lib/nexus/projects/templates";
import { panelBtn, primaryBtn } from "@/components/originkit/ui/build/editor/ui";
import { CategoryBadge, DifficultyBadge, Modal, Select, inputCls } from "./primitives";

type Cat = Category | "auto";
type Mode = "template" | "blank";

export type NewProjectProps = {
  onCreate: (init: NewProjectInit, open: boolean) => void;
  /** Adds a project built from an engineering template; returns it (null when it could not be saved). */
  onCreateFromTemplate: (templateId: string, name: string) => ProjectV3 | null;
  /** Follows one of the template's links for the created project. */
  onOpenLink: (link: TemplateLink, project: ProjectV3) => void;
  onShow: (projectId: string) => void;
  onClose: () => void;
};

export default function NewProjectDialog({ onCreate, onCreateFromTemplate, onOpenLink, onShow, onClose }: NewProjectProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<Mode>("template");
  const [name, setName] = useState("");
  const [created, setCreated] = useState<{ project: ProjectV3; template: EngineeringTemplate } | null>(null);
  const [tpl, setTpl] = useState<string>(ENGINEERING_TEMPLATES[0].id);
  const [start, setStart] = useState<string>("");
  const [category, setCategory] = useState<Cat>("auto");
  const [difficulty, setDifficulty] = useState<Difficulty>("beginner");
  const modeId = useId();
  const template = TEMPLATES.find((t) => t.id === start);
  const eng = ENGINEERING_TEMPLATES.find((t) => t.id === tpl)!;

  const submitBlank = (open: boolean) => {
    const finalName = name.trim() || template?.name || "Untitled project";
    onCreate(
      {
        name: finalName,
        circuit: template?.build(),
        category: category === "auto" ? undefined : category,
        difficulty,
        notes: template ? `## ${template.name}\n\n${template.blurb}\n\n### Steps\n${template.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n### Expected\n${template.expect}\n` : "",
      },
      open,
    );
    onClose();
  };

  const submitTemplate = () => {
    const p = onCreateFromTemplate(eng.id, name.trim());
    if (p) setCreated({ project: p, template: eng });
  };

  if (created) {
    const links = templateLinks(created.template, created.project.id);
    return (
      <Modal
        title="Project created"
        onClose={onClose}
        wide
        footer={
          <>
            <button type="button" className={`${panelBtn} h-9 px-3`} onClick={onClose}>
              Done
            </button>
            <button
              type="button"
              className={`${panelBtn} h-9 px-3`}
              onClick={() => {
                onShow(created.project.id);
                onClose();
              }}
            >
              Show details
            </button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <p className="text-[14px] leading-[1.55] text-[var(--fg)]" role="status">
            “{created.project.name}” is in your library, with its notes{created.project.analyses ? ", analysis settings" : ""}
            {created.project.firmware ? " and firmware" : ""}. Where do you want to open it?
          </p>
          <div className="flex flex-wrap gap-2">
            {links.map((l, i) => (
              <button
                key={l.href}
                type="button"
                className={`${i === 0 ? primaryBtn : panelBtn} h-10 px-4 text-[13.5px]`}
                onClick={() => {
                  onOpenLink(l, created.project);
                  onClose();
                }}
              >
                {l.label}
              </button>
            ))}
          </div>
          <p className="text-[12.5px] leading-[1.5]">
            {created.template.engine === "digital"
              ? "This is a logic circuit: it opens in Simulate's Digital Logic lab."
              : created.template.engine === "embedded"
                ? "The firmware opens in the Embedded workspace's Blink example; Build shows the pin's LED circuit for a DC check."
                : created.template.engine === "dc"
                  ? "Run DC in Build and compare with the values in the project notes."
                  : "Simulate opens the matching example with the same settings; Build opens this project's circuit."}
          </p>
        </div>
      </Modal>
    );
  }

  const onModeKey = (e: ReactKeyboardEvent) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const next: Mode = mode === "template" ? "blank" : "template";
    setMode(next);
    document.getElementById(`${modeId}-${next}`)?.focus();
  };

  return (
    <Modal
      title="New project"
      onClose={onClose}
      initialFocus={nameRef}
      wide
      footer={
        mode === "template" ? (
          <>
            <button type="button" className={`${panelBtn} h-9 px-3`} onClick={onClose}>
              Cancel
            </button>
            <button type="submit" form="pj-new" className={`${primaryBtn} h-9`}>
              Create from template
            </button>
          </>
        ) : (
          <>
            <button type="button" className={`${panelBtn} h-9 px-3`} onClick={onClose}>
              Cancel
            </button>
            <button type="button" className={`${panelBtn} h-9 px-3`} onClick={() => submitBlank(false)}>
              Create
            </button>
            <button type="submit" form="pj-new" className={`${primaryBtn} h-9`}>
              Create and open in Build
            </button>
          </>
        )
      }
    >
      <form
        id="pj-new"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (mode === "template") submitTemplate();
          else submitBlank(true);
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[var(--muted)]">Name</span>
          <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} placeholder={mode === "template" ? eng.name : (template?.name ?? "Untitled project")} className={inputCls} />
        </label>

        <div role="tablist" aria-label="Start from" className="flex gap-1 border-b border-[var(--border)]" onKeyDown={onModeKey}>
          {(
            [
              ["template", "Engineering templates"],
              ["blank", "Blank or Build example"],
            ] as const
          ).map(([m, label]) => (
            <button
              key={m}
              id={`${modeId}-${m}`}
              type="button"
              role="tab"
              aria-selected={mode === m}
              aria-controls={`${modeId}-panel`}
              tabIndex={mode === m ? 0 : -1}
              onClick={() => setMode(m)}
              className={`relative h-9 shrink-0 cursor-pointer bg-transparent px-2.5 text-[13px] transition-colors ${mode === m ? "text-[var(--fg)]" : "text-[var(--muted)] hover:text-[var(--fg)]"}`}
            >
              {label}
              {mode === m && <span aria-hidden="true" className="absolute inset-x-2 bottom-0 h-px bg-[var(--accent)]" />}
            </button>
          ))}
        </div>

        <div id={`${modeId}-panel`} role="tabpanel" aria-labelledby={`${modeId}-${mode}`} className="flex flex-col gap-4">
          {mode === "template" ? (
            <>
              <fieldset className="m-0 border-0 p-0">
                <legend className="sr-only">Template</legend>
                <ul className="m-0 grid max-h-[46dvh] list-none grid-cols-1 gap-2 overflow-y-auto p-0.5 sm:grid-cols-2">
                  {ENGINEERING_TEMPLATES.map((t) => (
                    <li key={t.id}>
                      <label
                        className={`flex h-full cursor-pointer flex-col gap-1.5 rounded-[var(--radius-md)] border px-3 py-2.5 transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-[var(--accent)] ${
                          tpl === t.id ? "border-[var(--accent)]/60 bg-[rgba(34,211,238,0.07)]" : "border-[var(--border)] bg-[#03060c] hover:border-[#2a3550]"
                        }`}
                      >
                        <span className="flex items-start gap-2">
                          <input type="radio" name="pj-template" value={t.id} checked={tpl === t.id} onChange={() => setTpl(t.id)} className="sr-only" />
                          <span className="min-w-0 flex-1 text-[13.5px] font-medium text-[var(--fg)]">{t.name}</span>
                          {tpl === t.id && (
                            <svg width={14} height={14} viewBox="0 0 20 20" aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent)]" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                              <path d="m4.5 10.5 3.5 3.5 7.5-8" />
                            </svg>
                          )}
                        </span>
                        <span className="flex flex-wrap gap-1.5">
                          <CategoryBadge category={t.category} />
                          <DifficultyBadge difficulty={t.difficulty} />
                        </span>
                        <span className="text-[12.5px] leading-[1.45] text-[var(--muted)]">{t.summary}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
              <div className="rounded-[var(--radius-md)] border border-[var(--border)] bg-[#03060c] px-3 py-2.5" aria-live="polite">
                <span className="label-muted text-[11px]">Governing equation · {eng.name}</span>
                <p className="mt-1 break-words font-[family-name:var(--font-mono)] text-[12px] leading-[1.55] text-[var(--gold)]">{eng.equation}</p>
              </div>
              <p className="text-[12.5px] leading-[1.5]">The project gets beginner notes (what to try, what to expect, the equation) and the analysis settings or firmware the example uses. The expected values are checked against NEXUS&apos;s solvers by automated tests.</p>
            </>
          ) : (
            <>
              <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0">
                <legend className="mb-1.5 p-0 text-[13px] text-[var(--muted)]">Start from</legend>
                <div className="flex max-h-[220px] flex-col gap-1 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border)] bg-[#03060c] p-1">
                  {[{ id: "", name: "Blank circuit", blurb: "An empty breadboard and schematic." }, ...TEMPLATES].map((t) => (
                    <label key={t.id || "blank"} className={`flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-sm)] px-2.5 py-2 text-[13px] ${start === t.id ? "bg-[rgba(34,211,238,0.08)]" : "hover:bg-[rgba(242,245,250,0.04)]"}`}>
                      <input type="radio" name="pj-start" value={t.id} checked={start === t.id} onChange={() => setStart(t.id)} className="mt-[3px] accent-[var(--accent)]" />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-[var(--fg)]">{t.name}</span>
                        <span className="text-[12px] leading-[1.45] text-[var(--muted)]">{t.blurb}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="grid gap-3 sm:grid-cols-2">
                <Select<Cat> label="Category" value={category} options={[{ v: "auto", label: "From the parts" }, ...CATEGORIES.map((c) => ({ v: c, label: CATEGORY_LABEL[c] }))]} onChange={setCategory} className="justify-between" />
                <Select<Difficulty> label="Difficulty" value={difficulty} options={DIFFICULTIES.map((d) => ({ v: d, label: DIFFICULTY_LABEL[d] }))} onChange={setDifficulty} className="justify-between" />
              </div>
              {template && <p className="text-[12.5px] leading-[1.5]">The example&apos;s steps and expected result are copied into the project notes.</p>}
            </>
          )}
        </div>
      </form>
    </Modal>
  );
}
