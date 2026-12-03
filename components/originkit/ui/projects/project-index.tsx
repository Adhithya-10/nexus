"use client";
import { useEffect, useState } from "react";

// The 01/02/03 index beside the projects: jump links that light up the project in view.
export default function ProjectIndex({ items }: { items: { id: string; num: string; title: string }[] }) {
  const [active, setActive] = useState(items[0]?.id ?? "");

  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) setActive(e.target.id);
      },
      { rootMargin: "-45% 0px -45% 0px" },
    );
    for (const it of items) {
      const el = document.getElementById(it.id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [items]);

  return (
    <nav aria-label="Projects in this batch">
      <ol className="m-0 flex list-none flex-col border-b border-[var(--border)] p-0">
        {items.map((p) => {
          const on = p.id === active;
          return (
            <li key={p.id} className="border-t border-[var(--border)]">
              <a
                href={`#${p.id}`}
                aria-current={on ? "true" : undefined}
                className="group flex min-h-[52px] items-center gap-[var(--space-4)] py-[var(--space-3)] text-[15px] leading-snug text-[var(--muted)] transition-colors duration-[var(--dur-fast)] hover:text-[var(--fg)] aria-[current=true]:text-[var(--fg)]"
              >
                <span className="w-[2ch] shrink-0 font-[family-name:var(--font-mono)] text-[12px] tracking-[0.08em] transition-colors duration-[var(--dur-fast)] group-aria-[current=true]:text-[var(--accent)]">
                  {p.num}
                </span>
                <span className="min-w-0 flex-1">{p.title}</span>
                <span
                  aria-hidden="true"
                  className="h-px w-4 shrink-0 origin-right scale-x-0 bg-[var(--accent)] opacity-0 transition-[scale,opacity] duration-[var(--dur-med)] ease-[var(--ease-out)] group-aria-[current=true]:scale-x-100 group-aria-[current=true]:opacity-100"
                />
              </a>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
