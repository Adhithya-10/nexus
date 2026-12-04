"use client";

// The code editor: CodeMirror 6, loaded on demand (dynamic import) so only this page pays for it. If the editor fails
// to load, a plain textarea with the same content and change handling stands in.

import { useEffect, useRef, useState } from "react";

import type { EditorHandle, Lang } from "./codemirror";

export function langForPath(path: string): Lang {
  if (/\.(ino|c|cc|cpp|h|hpp)$/i.test(path)) return "cpp";
  if (/\.(asm|s)$/i.test(path)) return "avr-asm";
  if (/\.(hex|ihex)$/i.test(path)) return "hex";
  return "text";
}

export default function CodeEditor({ path, value, onChange, readOnly = false, markLine = null }: { path: string; value: string; onChange: (v: string) => void; readOnly?: boolean; markLine?: number | null }) {
  const host = useRef<HTMLDivElement>(null);
  const handle = useRef<EditorHandle | null>(null);
  const change = useRef(onChange);
  change.current = onChange;
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading");
  const first = useRef({ path, value, readOnly });
  const lastPath = useRef(path);

  useEffect(() => {
    let dead = false;
    import("./codemirror")
      .then((m) => {
        if (dead || !host.current) return;
        const init = first.current;
        handle.current = m.createEditor(host.current, {
          doc: init.value,
          lang: langForPath(init.path),
          readOnly: init.readOnly,
          label: `Code editor: ${init.path}`,
          onChange: (v) => change.current(v),
        });
        lastPath.current = init.path;
        setStatus("ready");
      })
      .catch(() => !dead && setStatus("fallback"));
    return () => {
      dead = true;
      handle.current?.destroy();
      handle.current = null;
    };
  }, []);

  // Switching files gets a fresh editor state; external edits (loading an example, assembling) replace the text.
  useEffect(() => {
    const h = handle.current;
    if (!h) {
      first.current = { path, value, readOnly };
      return;
    }
    if (lastPath.current !== path) {
      lastPath.current = path;
      h.setDoc(value, langForPath(path), readOnly, `Code editor: ${path}`);
    } else h.replaceIfDifferent(value);
  }, [path, value, readOnly, status]);

  useEffect(() => {
    handle.current?.markLine(markLine);
  }, [markLine, path, status]);

  if (status === "fallback")
    return (
      <textarea
        aria-label={`Code editor: ${path}`}
        value={value}
        readOnly={readOnly}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        className="h-full w-full resize-none border-0 bg-[#03060c] p-3 font-[family-name:var(--font-mono)] text-[13px] leading-[1.6] text-[var(--fg)] outline-none"
      />
    );
  return (
    <div className="relative h-full min-h-0">
      <div ref={host} className="h-full min-h-0 overflow-hidden" />
      {status === "loading" && (
        <pre aria-busy="true" className="absolute inset-0 m-0 overflow-hidden bg-[#03060c] p-3 pl-[46px] font-[family-name:var(--font-mono)] text-[13px] leading-[1.6] text-[var(--muted)]">
          {value.slice(0, 4000)}
        </pre>
      )}
    </div>
  );
}
