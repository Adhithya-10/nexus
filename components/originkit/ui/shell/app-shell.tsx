"use client";

// The NEXUS workspace shell: top bar (brand, Learn/Build/Simulate switch, breadcrumbs, search, settings), a
// collapsible sidebar, the main workspace and a context-sensitive properties panel. Every app route renders inside it.
// Layout state persists (lib/nexus/storage PREFS). Phones: the sidebar is a drawer, the properties panel a bottom sheet.

import Link from "next/link";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

import Mark from "@/components/originkit/ui/nav/mark";
import type { Mode } from "@/lib/nexus/registry";
import {
  IconBuild,
  IconChip,
  IconClose,
  IconFolder,
  IconGauge,
  IconGrid,
  IconHome,
  IconLearn,
  IconPanel,
  IconSearch,
  IconSettings,
  IconSidebar,
  IconSimulate,
  IconEmbedded,
} from "./icons";
import SearchPalette from "./search-palette";
import SettingsDialog from "./settings-dialog";
import { usePrefs, useReducedMotion } from "./store";

export type Crumb = { label: string; href?: string };
export type ShellSection = "workspace" | "learn" | "build" | "embedded" | "simulate" | "components" | "toolkit" | "projects";

const MODES: { id: Mode; label: string; href: string; Icon: typeof IconLearn }[] = [
  { id: "learn", label: "Learn", href: "/learn", Icon: IconLearn },
  { id: "build", label: "Build", href: "/build", Icon: IconBuild },
  { id: "simulate", label: "Simulate", href: "/simulate", Icon: IconSimulate },
];

const NAV: { id: ShellSection; label: string; href: string; Icon: typeof IconLearn; group: "Workspace" | "Modes" | "Services" }[] = [
  { id: "workspace", label: "Overview", href: "/workspace", Icon: IconGrid, group: "Workspace" },
  { id: "learn", label: "Learn", href: "/learn", Icon: IconLearn, group: "Modes" },
  { id: "build", label: "Build", href: "/build", Icon: IconBuild, group: "Modes" },
  { id: "embedded", label: "Embedded", href: "/embedded", Icon: IconEmbedded, group: "Modes" },
  { id: "simulate", label: "Simulate", href: "/simulate", Icon: IconSimulate, group: "Modes" },
  { id: "components", label: "Components", href: "/components", Icon: IconChip, group: "Services" },
  { id: "toolkit", label: "Toolkit", href: "/toolkit", Icon: IconGauge, group: "Services" },
  { id: "projects", label: "Projects", href: "/projects", Icon: IconFolder, group: "Services" },
];

const MODE_OF: Record<ShellSection, Mode | null> = {
  workspace: null,
  learn: "learn",
  components: "learn",
  build: "build",
  embedded: "build",
  projects: "build",
  simulate: "simulate",
  toolkit: null,
};

// ---------- Properties panel (inspector) via portal ----------

const InspectorCtx = createContext<{ target: HTMLElement | null; mobileTarget: HTMLElement | null }>({ target: null, mobileTarget: null });

/** Renders its children in the shell's properties panel (and the phone bottom sheet). */
export function Inspector({ children }: { children: ReactNode }) {
  const { target, mobileTarget } = useContext(InspectorCtx);
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1180px)");
    setWide(mq.matches);
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const el = wide ? target : mobileTarget;
  return el ? createPortal(children, el) : null;
}

/** A titled group inside the properties panel. */
export function InspectorSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-[var(--space-3)] border-b border-[var(--border)] px-[var(--space-4)] py-[var(--space-4)] last:border-b-0">
      <h3 className="m-0 font-[family-name:var(--font-mono)] text-[11px] font-normal uppercase tracking-[0.14em] text-[var(--muted)]">{title}</h3>
      {children}
    </section>
  );
}

/** A label/value row for the properties panel. */
export function PropRow({ label, value, accent = false }: { label: ReactNode; value: ReactNode; accent?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-[var(--space-3)] text-[14px]">
      <span className="text-[var(--muted)]">{label}</span>
      <span className={`text-right font-[family-name:var(--font-mono)] tabular-nums ${accent ? "text-[var(--accent)]" : "text-[var(--fg)]"}`}>{value}</span>
    </div>
  );
}

// ---------- Shell ----------

export type AppShellProps = {
  section: ShellSection;
  crumbs: Crumb[];
  /** Contextual navigation shown under the main nav (lesson list, calculator list…). */
  sidebar?: ReactNode;
  sidebarTitle?: string;
  /** What the properties panel shows when the page puts nothing in it. */
  inspectorFallback?: ReactNode;
  /** Pages that need the full width (editors) leave out the properties panel. */
  noInspector?: boolean;
  /** Editors start with the workspace nav collapsed to icons (expandable for this visit, global pref untouched). */
  collapseNav?: boolean;
  /** Routes outside the site's pages (lesson and component detail pages) have no page-level <main>: the shell's content
   *  area is the page's main landmark there. On the site's pages it is a labelled region inside the page's <main>. */
  standalone?: boolean;
  children: ReactNode;
};

export default function AppShell({ section, crumbs, sidebar, sidebarTitle, inspectorFallback, noInspector = false, collapseNav = false, standalone = false, children }: AppShellProps) {
  const [navOpen, setNavOpen] = useState(false);
  const [prefs, setPrefs] = usePrefs();
  const reduced = useReducedMotion();
  const [drawer, setDrawer] = useState(false);
  // The phone drawer is a modal: focus its Close button on open and return focus to the menu button on close.
  const drawerOpener = useRef<HTMLButtonElement>(null);
  const drawerClose = useRef<HTMLButtonElement>(null);
  const drawerWasOpen = useRef(false);
  useEffect(() => {
    if (drawer) {
      drawerWasOpen.current = true;
      window.setTimeout(() => drawerClose.current?.focus(), 0);
    } else if (drawerWasOpen.current) {
      drawerWasOpen.current = false;
      drawerOpener.current?.focus();
    }
  }, [drawer]);
  const [sheet, setSheet] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const [mobileTarget, setMobileTarget] = useState<HTMLElement | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const mainRef = useRef<HTMLElement>(null);
  const mode = MODE_OF[section];

  useEffect(() => setHydrated(true), []);

  // ⌘K / Ctrl+K search, "/" search, "[" sidebar, "]" properties panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      } else if (!typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "/") {
          e.preventDefault();
          setSearchOpen(true);
        } else if (e.key === "[") {
          if (collapseNav) setNavOpen((v) => !v);
          else setPrefs((p) => ({ ...p, sidebarCollapsed: !p.sidebarCollapsed }));
        }
        else if (e.key === "]") setPrefs((p) => ({ ...p, inspectorOpen: !p.inspectorOpen }));
      }
      if (e.key === "Escape") {
        setDrawer(false);
        setSheet(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setPrefs, collapseNav]);

  const collapsed = collapseNav ? !navOpen : hydrated && prefs.sidebarCollapsed;
  const inspectorOpen = !noInspector && (!hydrated || prefs.inspectorOpen);

  const navList = (compact: boolean, onNavigate?: () => void) => (
    <nav aria-label="Workspace" className="flex flex-col gap-[var(--space-4)]">
      {(["Workspace", "Modes", "Services"] as const).map((group) => (
        <div key={group} className="flex flex-col gap-0.5">
          {!compact && (
            <span className="px-[var(--space-3)] pb-1 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">
              {group}
            </span>
          )}
          {NAV.filter((n) => n.group === group).map(({ id, label, href, Icon }) => {
            const active = id === section;
            return (
              <Link
                key={id}
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={compact ? label : undefined}
                className={`group relative flex h-9 items-center gap-[var(--space-3)] rounded-[var(--radius-sm)] px-[var(--space-3)] text-[14px] transition-colors ${
                  active ? "bg-[rgba(34,211,238,0.08)] text-[var(--fg)]" : "text-[var(--muted)] hover:bg-[rgba(242,245,250,0.04)] hover:text-[var(--fg)]"
                } ${compact ? "justify-center px-0" : ""}`}
              >
                {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-px bg-[var(--accent)]" />}
                <Icon className={active ? "text-[var(--accent)]" : ""} />
                {!compact && <span>{label}</span>}
                {compact && <span className="sr-only">{label}</span>}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const iconBtn =
    "size-9 shrink-0 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] border border-transparent bg-transparent text-[var(--muted)] transition-colors hover:border-[var(--border)] hover:text-[var(--fg)]";

  return (
    <InspectorCtx.Provider value={{ target, mobileTarget }}>
      <div
        className="nx-app relative flex h-dvh flex-col overflow-hidden bg-[var(--bg)] text-[var(--fg)]"
        data-density={prefs.density}
        data-grid={prefs.showGrid ? "on" : "off"}
        data-reduced-motion={reduced ? "on" : "off"}
      >
        {/* ---------- Top bar ---------- */}
        <header className="relative z-30 flex h-[52px] shrink-0 items-center gap-[var(--space-2)] border-b border-[var(--border)] bg-[rgba(5,8,15,0.86)] px-[var(--space-2)] backdrop-blur-[12px] md:px-[var(--space-3)]">
          <button
            type="button"
            className={`${iconBtn} inline-flex lg:hidden`}
            ref={drawerOpener}
            aria-label="Open navigation"
            aria-expanded={drawer}
            aria-controls="nx-drawer"
            onClick={() => setDrawer(true)}
          >
            <IconSidebar />
          </button>
          <button
            type="button"
            className={`${iconBtn} hidden lg:inline-flex`}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-pressed={!collapsed}
            title="Toggle sidebar  ["
            onClick={() => (collapseNav ? setNavOpen((v) => !v) : setPrefs((p) => ({ ...p, sidebarCollapsed: !p.sidebarCollapsed })))}
          >
            <IconSidebar />
          </button>
          <Link href="/" aria-label="NEXUS home" className="flex items-center gap-[var(--space-2)] pr-[var(--space-2)] text-[var(--fg)] hover:text-[var(--fg)]">
            <Mark />
            <span className="hidden font-[family-name:var(--font-display)] text-[14px] font-semibold tracking-[0.3em] sm:inline">NEXUS</span>
          </Link>

          <nav aria-label="Mode" className="nx-modes ml-[var(--space-1)] flex items-center gap-0.5 rounded-[var(--radius-pill)] border border-[var(--border)] bg-[#03060c] p-[3px]">
            {MODES.map(({ id, label, href, Icon }) => {
              const active = id === mode;
              return (
                <Link
                  key={id}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-8 items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.1em] transition-colors sm:px-3 ${
                    active ? "bg-[rgba(242,245,250,0.08)] text-[var(--fg)] shadow-[inset_0_0_0_1px_rgba(242,245,250,0.1)]" : "text-[var(--muted)] hover:text-[var(--fg)]"
                  }`}
                >
                  <Icon width={15} height={15} className={active ? "text-[var(--accent)]" : ""} />
                  <span className="hidden sm:inline">{label}</span>
                  <span className="sr-only sm:hidden">{label}</span>
                </Link>
              );
            })}
          </nav>

          <nav aria-label="Breadcrumb" className="ml-[var(--space-3)] hidden min-w-0 flex-1 md:block">
            <ol className="m-0 flex min-w-0 list-none items-center gap-1.5 p-0 text-[13px]">
              {crumbs.map((c, i) => {
                const last = i === crumbs.length - 1;
                return (
                  <li key={`${c.label}-${i}`} className={`flex items-center gap-1.5 ${last ? "min-w-0" : "shrink-0"}`}>
                    {i > 0 && <span aria-hidden="true" className="text-[var(--border)]">/</span>}
                    {c.href && !last ? (
                      <Link href={c.href} className="inline-flex min-h-6 items-center whitespace-nowrap text-[var(--muted)] hover:text-[var(--fg)]">{c.label}</Link>
                    ) : (
                      <span aria-current={last ? "page" : undefined} className={`truncate ${last ? "text-[var(--fg)]" : "text-[var(--muted)]"}`}>{c.label}</span>
                    )}
                  </li>
                );
              })}
            </ol>
          </nav>
          <div className="flex-1 md:hidden" />

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 cursor-pointer items-center gap-[var(--space-2)] rounded-[var(--radius-sm)] border border-[var(--border)] bg-[#03060c] px-[var(--space-3)] text-[13px] text-[var(--muted)] transition-colors hover:border-[#2a3550] hover:text-[var(--fg)] max-sm:w-9 max-sm:justify-center max-sm:px-0"
          >
            <IconSearch width={16} height={16} />
            <span className="hidden lg:inline">Search</span>
            <span className="sr-only lg:hidden">Search</span>
            <span className="sr-only"> lessons, components and tools</span>
            <kbd aria-hidden="true" className="hidden rounded border border-[var(--border)] px-1.5 font-[family-name:var(--font-mono)] text-[10px] text-[var(--muted)] lg:inline">⌘K</kbd>
          </button>
          <button type="button" className={`${iconBtn} inline-flex`} aria-label="Workspace settings" onClick={() => setSettingsOpen(true)}>
            <IconSettings />
          </button>
          {!noInspector && (<>
          <button
            type="button"
            className={`${iconBtn} hidden min-[1180px]:inline-flex`}
            aria-label={inspectorOpen ? "Hide properties panel" : "Show properties panel"}
            aria-pressed={inspectorOpen}
            title="Toggle properties  ]"
            onClick={() => setPrefs((p) => ({ ...p, inspectorOpen: !p.inspectorOpen }))}
          >
            <IconPanel />
          </button>
          <button
            type="button"
            className={`${iconBtn} inline-flex min-[1180px]:hidden`}
            aria-label="Show properties"
            aria-expanded={sheet}
            aria-controls="nx-sheet"
            onClick={() => setSheet((v) => !v)}
          >
            <IconPanel />
          </button>
          </>)}
        </header>

        <div className="relative flex min-h-0 flex-1">
          {/* ---------- Sidebar (desktop) ---------- */}
          <aside
            aria-label="Sidebar"
            className={`hidden shrink-0 flex-col border-r border-[var(--border)] bg-[rgba(12,18,32,0.55)] transition-[width] duration-[var(--dur-med)] ease-[var(--ease-out)] lg:flex ${
              collapsed ? "w-[60px]" : "w-[248px]"
            }`}
          >
            <div className="flex min-h-0 flex-1 flex-col gap-[var(--space-5)] overflow-y-auto overscroll-contain px-[var(--space-2)] py-[var(--space-4)]">
              {navList(collapsed)}
              {!collapsed && sidebar && (
                <div className="flex flex-col gap-1 border-t border-[var(--border)] pt-[var(--space-4)]">
                  {sidebarTitle && (
                    <span className="px-[var(--space-3)] pb-1 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">{sidebarTitle}</span>
                  )}
                  {sidebar}
                </div>
              )}
            </div>
            <Link
              href="/"
              className={`flex h-11 items-center gap-[var(--space-3)] border-t border-[var(--border)] px-[var(--space-4)] text-[13px] text-[var(--muted)] hover:text-[var(--fg)] ${collapsed ? "justify-center px-0" : ""}`}
              title="Back to the NEXUS homepage"
            >
              <IconHome width={16} height={16} />
              {!collapsed && "Homepage"}
              {collapsed && <span className="sr-only">Homepage</span>}
            </Link>
          </aside>

          {/* ---------- Main workspace ---------- */}
          {standalone ? (
            <main ref={mainRef} id="nx-main" className="nx-main relative min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain" tabIndex={-1}>
              {children}
            </main>
          ) : (
            <div ref={mainRef as React.RefObject<HTMLDivElement>} id="nx-main" role="region" aria-label="Workspace content" className="nx-main relative min-w-0 flex-1 overflow-y-auto overflow-x-hidden overscroll-contain" tabIndex={-1}>
              {children}
            </div>
          )}

          {/* ---------- Properties panel (desktop) ---------- */}
          <aside
            aria-label="Properties"
            className={`hidden shrink-0 flex-col border-l border-[var(--border)] bg-[rgba(12,18,32,0.55)] ${noInspector ? "" : "min-[1180px]:flex"} ${inspectorOpen ? "w-[300px]" : "w-0 overflow-hidden border-l-0"}`}
          >
            <div className="flex h-10 shrink-0 items-center justify-between border-b border-[var(--border)] px-[var(--space-4)]">
              <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Properties</span>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              <div ref={setTarget} className="nx-inspector empty:hidden" />
              <div className="nx-inspector-fallback">{inspectorFallback}</div>
            </div>
          </aside>
        </div>

        {/* ---------- Phone/tablet drawer ---------- */}
        <div className={`fixed inset-0 z-40 lg:hidden ${drawer ? "" : "pointer-events-none"}`} aria-hidden={!drawer}>
          <div className={`absolute inset-0 bg-black/60 transition-opacity ${drawer ? "opacity-100" : "opacity-0"}`} onClick={() => setDrawer(false)} />
          <div
            id="nx-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation"
            inert={!drawer}
            className={`absolute inset-y-0 left-0 flex w-[min(300px,86vw)] flex-col gap-[var(--space-5)] overflow-y-auto border-r border-[var(--border)] bg-[var(--surface)] p-[var(--space-3)] transition-transform duration-[var(--dur-med)] ease-[var(--ease-out)] ${
              drawer ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="px-[var(--space-2)] font-[family-name:var(--font-display)] text-[14px] font-semibold tracking-[0.3em]">NEXUS</span>
              <button ref={drawerClose} type="button" className={`${iconBtn} inline-flex`} aria-label="Close navigation" onClick={() => setDrawer(false)}>
                <IconClose />
              </button>
            </div>
            {navList(false, () => setDrawer(false))}
            {sidebar && (
              <div className="flex flex-col gap-1 border-t border-[var(--border)] pt-[var(--space-4)]" onClick={(e) => (e.target as HTMLElement).closest("a") && setDrawer(false)}>
                {sidebarTitle && <span className="px-[var(--space-3)] pb-1 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.16em] text-[var(--muted)]">{sidebarTitle}</span>}
                {sidebar}
              </div>
            )}
            <Link href="/" className="mt-auto flex h-10 items-center gap-[var(--space-3)] px-[var(--space-3)] text-[14px] text-[var(--muted)]">
              <IconHome width={16} height={16} /> Homepage
            </Link>
          </div>
        </div>

        {/* ---------- Phone/tablet properties sheet ---------- */}
        <div className={`fixed inset-0 z-40 min-[1180px]:hidden ${sheet ? "" : "pointer-events-none"}`} aria-hidden={!sheet}>
          <div className={`absolute inset-0 bg-black/50 transition-opacity ${sheet ? "opacity-100" : "opacity-0"}`} onClick={() => setSheet(false)} />
          <div
            id="nx-sheet"
            role="dialog"
            aria-modal="true"
            aria-label="Properties"
            inert={!sheet}
            className={`absolute inset-x-0 bottom-0 flex max-h-[72dvh] flex-col rounded-t-[var(--radius-lg)] border-t border-[var(--border)] bg-[var(--surface)] transition-transform duration-[var(--dur-med)] ease-[var(--ease-out)] ${
              sheet ? "translate-y-0" : "translate-y-full"
            }`}
          >
            <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border)] pl-[var(--space-4)] pr-[var(--space-2)]">
              <span className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.14em] text-[var(--muted)]">Properties</span>
              <button type="button" className={`${iconBtn} inline-flex`} aria-label="Close properties" onClick={() => setSheet(false)}>
                <IconClose />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto pb-[env(safe-area-inset-bottom)]">
              <div ref={setMobileTarget} className="nx-inspector empty:hidden" />
              <div className="nx-inspector-fallback">{inspectorFallback}</div>
            </div>
          </div>
        </div>

        <SearchPalette open={searchOpen} onClose={() => setSearchOpen(false)} />
        <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      </div>
    </InspectorCtx.Provider>
  );
}
