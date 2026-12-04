// CodeMirror 6 setup for the embedded workspace. Loaded only on /embedded, through a dynamic import from
// code-editor.tsx, so no other page ships the editor.

import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { cpp } from "@codemirror/lang-cpp";
import { HighlightStyle, StreamLanguage, bracketMatching, indentOnInput, syntaxHighlighting } from "@codemirror/language";
import { Compartment, EditorState, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from "@codemirror/view";
import { tags as t } from "@lezer/highlight";

import { MNEMONICS } from "@/lib/nexus/embedded/avr-asm";

export type Lang = "cpp" | "avr-asm" | "hex" | "text";

const MN = new Set(MNEMONICS);

/** AVR assembly in the syntax lib/nexus/embedded/avr-asm.ts accepts. */
const avrAsm = StreamLanguage.define<{ start: boolean }>({
  name: "avr-asm",
  startState: () => ({ start: true }),
  token(stream, state) {
    if (stream.sol()) state.start = true;
    if (stream.eatSpace()) return null;
    if (stream.match(";") || stream.match("//")) {
      stream.skipToEnd();
      return "comment";
    }
    if (stream.match(/^"(?:[^"\\]|\\.)*"/)) return "string";
    if (stream.match(/^'(?:\\?.)'/)) return "string";
    if (stream.match(/^\.\w+/)) return "keyword";
    if (stream.match(/^(0x[0-9a-f]+|\$[0-9a-f]+|0b[01]+|\d+)/i)) return "number";
    const w = stream.match(/^[A-Za-z_][\w]*/) as RegExpMatchArray | null;
    if (w) {
      const word = w[0];
      if (stream.peek() === ":") {
        state.start = false;
        return "labelName";
      }
      if (state.start && MN.has(word.toLowerCase())) {
        state.start = false;
        return "operatorKeyword";
      }
      state.start = false;
      if (/^(r([12]?\d|3[01])|[xyz][lh]?)$/i.test(word)) return "variableName.special";
      if (/^(lo8|hi8|low|high)$/i.test(word)) return "variableName.function";
      return "variableName";
    }
    stream.next();
    return null;
  },
  languageData: { commentTokens: { line: ";" } },
});

/** Intel HEX: start code, byte count, address, type, data, checksum. */
const intelHex = StreamLanguage.define<null>({
  name: "intel-hex",
  startState: () => null,
  token(stream) {
    if (stream.sol() && stream.match(/^:[0-9a-f]{2}/i)) return "keyword";
    if (stream.column() === 3 && stream.match(/^[0-9a-f]{4}/i)) return "number";
    if (stream.column() === 7 && stream.match(/^[0-9a-f]{2}/i)) return "operatorKeyword";
    const rest = stream.string.length - stream.pos;
    if (rest === 2 && stream.match(/^[0-9a-f]{2}$/i)) return "comment";
    stream.next();
    return "string";
  },
});

const style = HighlightStyle.define([
  { tag: t.comment, color: "#7d8aa3", fontStyle: "italic" },
  { tag: [t.keyword, t.controlKeyword, t.modifier, t.definitionKeyword, t.moduleKeyword], color: "#a5a8ff" },
  { tag: t.operatorKeyword, color: "#22d3ee" },
  { tag: [t.typeName, t.standard(t.typeName)], color: "#67e8f9" },
  { tag: [t.string, t.special(t.string)], color: "#d4a64a" },
  { tag: [t.number, t.bool, t.null], color: "#f5c451" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#e6edf7" },
  { tag: t.labelName, color: "#22d3ee", fontWeight: "600" },
  { tag: t.special(t.variableName), color: "#c4b5fd" },
  { tag: [t.processingInstruction, t.macroName, t.meta], color: "#9aa4b6" },
  { tag: t.variableName, color: "#e6edf7" },
  { tag: t.operator, color: "#9aa4b6" },
  { tag: t.invalid, color: "#ff7a85" },
]);

const theme = EditorView.theme(
  {
    "&": { height: "100%", backgroundColor: "#03060c", color: "#e6edf7", fontSize: "13px" },
    ".cm-scroller": { fontFamily: "var(--font-mono)", lineHeight: "1.6" },
    ".cm-content": { caretColor: "#22d3ee", padding: "10px 0" },
    ".cm-cursor, .cm-dropCursor": { borderLeftColor: "#22d3ee", borderLeftWidth: "2px" },
    "&.cm-focused": { outline: "none" },
    "&.cm-focused .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": { backgroundColor: "rgba(99,102,241,0.32) !important" },
    ".cm-activeLine": { backgroundColor: "rgba(34,211,238,0.045)" },
    ".cm-gutters": { backgroundColor: "#05080f", color: "#7d8aa0", border: "none", borderRight: "1px solid #1a2335" },
    ".cm-activeLineGutter": { backgroundColor: "rgba(34,211,238,0.06)", color: "#9aa4b6" },
    ".cm-lineNumbers .cm-gutterElement": { padding: "0 10px 0 12px" },
    ".cm-matchingBracket": { backgroundColor: "rgba(212,166,74,0.22)", outline: "1px solid rgba(212,166,74,0.5)" },
    ".cm-placeholder": { color: "#7d8aa0" },
    ".cm-line.nx-pc-line": { backgroundColor: "rgba(212,166,74,0.14)", boxShadow: "inset 2px 0 0 #d4a64a" },
  },
  { dark: true },
);

// The line the program counter is on (when stepping an assembled file).
const setPcLine = StateEffect.define<number | null>();
const pcLine = StateField.define({
  create: () => Decoration.none,
  update(deco, tr) {
    for (const e of tr.effects)
      if (e.is(setPcLine)) {
        const n = e.value;
        if (n === null || n < 1 || n > tr.state.doc.lines) return Decoration.none;
        return Decoration.set([Decoration.line({ class: "nx-pc-line" }).range(tr.state.doc.line(n).from)]);
      }
    return deco.map(tr.changes);
  },
  provide: (f) => EditorView.decorations.from(f),
});

function language(lang: Lang): Extension {
  if (lang === "cpp") return cpp();
  if (lang === "avr-asm") return avrAsm;
  if (lang === "hex") return intelHex;
  return [];
}

export type EditorHandle = {
  view: EditorView;
  setDoc(doc: string, lang: Lang, readOnly: boolean, label: string): void;
  replaceIfDifferent(doc: string): void;
  /** Marks a 1-based line (the program counter's source line), scrolling it into view; null clears it. */
  markLine(line: number | null): void;
  destroy(): void;
};

export function createEditor(parent: HTMLElement, opts: { doc: string; lang: Lang; readOnly: boolean; label: string; onChange: (doc: string) => void }): EditorHandle {
  const langC = new Compartment();
  const roC = new Compartment();
  let silent = false;
  let label = opts.label;
  const extensions = (lang: Lang, ro: boolean): Extension[] => [
    lineNumbers(),
    highlightActiveLineGutter(),
    history(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    highlightActiveLine(),
    syntaxHighlighting(style),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
    theme,
    placeholder("Empty file"),
    EditorView.contentAttributes.of({ "aria-label": label, "aria-description": "Tab indents. To leave the editor, press Escape, then Tab." }),
    EditorView.updateListener.of((u) => {
      if (u.docChanged && !silent) opts.onChange(u.state.doc.toString());
    }),
    pcLine,
    langC.of(language(lang)),
    roC.of([EditorState.readOnly.of(ro), EditorView.editable.of(!ro)]),
  ];
  const view = new EditorView({ parent, state: EditorState.create({ doc: opts.doc, extensions: extensions(opts.lang, opts.readOnly) }) });
  return {
    view,
    setDoc(doc, lang, ro, l) {
      // A fresh state per file: its own undo history and language.
      label = l;
      view.setState(EditorState.create({ doc, extensions: extensions(lang, ro) }));
    },
    replaceIfDifferent(doc) {
      const cur = view.state.doc.toString();
      if (cur === doc) return;
      silent = true;
      view.dispatch({ changes: { from: 0, to: cur.length, insert: doc } });
      silent = false;
    },
    markLine(line) {
      const ok = line !== null && line >= 1 && line <= view.state.doc.lines;
      view.dispatch({ effects: [setPcLine.of(line), ...(ok ? [EditorView.scrollIntoView(view.state.doc.line(line!).from, { y: "center" })] : [])] });
    },
    destroy() {
      view.destroy();
    },
  };
}
