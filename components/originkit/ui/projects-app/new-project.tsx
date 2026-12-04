"use client";

// New project: a name, a category and difficulty, and a blank circuit or one of Build's worked examples.

import { useRef, useState } from "react";

import { TEMPLATES } from "@/lib/nexus/circuit/templates";
import { CATEGORIES, CATEGORY_LABEL, DIFFICULTIES, DIFFICULTY_LABEL, LIMITS, type Category, type Difficulty, type NewProjectInit } from "@/lib/nexus/projects/format";
import { panelBtn, primaryBtn } from "@/components/originkit/ui/build/editor/ui";
import { Modal, Select, inputCls } from "./primitives";

type Cat = Category | "auto";

export default function NewProjectDialog({ onCreate, onClose }: { onCreate: (init: NewProjectInit, open: boolean) => void; onClose: () => void }) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [start, setStart] = useState<string>("");
  const [category, setCategory] = useState<Cat>("auto");
  const [difficulty, setDifficulty] = useState<Difficulty>("beginner");
  const template = TEMPLATES.find((t) => t.id === start);
  const submit = (open: boolean) => {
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
  return (
    <Modal
      title="New project"
      onClose={onClose}
      initialFocus={nameRef}
      footer={
        <>
          <button type="button" className={`${panelBtn} h-9 px-3`} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={`${panelBtn} h-9 px-3`} onClick={() => submit(false)}>
            Create
          </button>
          <button type="submit" form="pj-new" className={`${primaryBtn} h-9`}>
            Create and open in Build
          </button>
        </>
      }
    >
      <form
        id="pj-new"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit(true);
        }}
      >
        <label className="flex flex-col gap-1.5">
          <span className="text-[13px] text-[var(--muted)]">Name</span>
          <input ref={nameRef} value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name} placeholder={template?.name ?? "Untitled project"} className={inputCls} />
        </label>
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
      </form>
    </Modal>
  );
}
