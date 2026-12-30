// OriginKit Builder manages this file: small parts a Canvas design (or a section) may import, never has to. Row and
// Stack lay things out, Icon draws one of a few common icons by name, Control is a button with its hover, keyboard
// focus and pressed states. They carry no look of their own: colour, font and size come from the site's CSS and the
// design's own classes (a design's Tailwind class wins over the parts' own styles, which sit in the base layer). Only
// React, so a design that uses them keeps working on a page, in an export and in a publish. The app's lab review, 21 Dec
// 2026: designs rewrote the same rows, icons and buttons each time, an icon named from mapped data crashed a design,
// and their buttons had no states.

import type { ComponentProps, CSSProperties, ReactNode } from "react";

type Gap = number | string;

type LayoutProps = ComponentProps<"div"> & {
  /** Space between the children: px as a number, or any CSS length. */
  readonly gap?: Gap;
  readonly align?: CSSProperties["alignItems"];
  readonly justify?: CSSProperties["justifyContent"];
  readonly wrap?: boolean;
};

const layout = (direction: "row" | "column", { gap, align, justify, wrap, style, ...rest }: LayoutProps, alignDefault: CSSProperties["alignItems"]) => (
  <div
    {...rest}
    // min-width 0: a row inside a row shrinks instead of pushing past its box.
    style={{ display: "flex", flexDirection: direction, gap, alignItems: align ?? alignDefault, justifyContent: justify, flexWrap: wrap === true ? "wrap" : undefined, minWidth: 0, ...style }}
  />
);

/** Children side by side, centred on one line by default. Any div attribute (role, aria-label, id, data-*) passes through. */
export function Row({ gap = 12, ...props }: LayoutProps) {
  return layout("row", { gap, ...props }, "center");
}

/** Children one under the other, full width by default. Any div attribute passes through. */
export function Stack({ gap = 12, ...props }: LayoutProps) {
  return layout("column", { gap, ...props }, "stretch");
}

// 24 × 24 strokes in currentColor: navigation and playback.
const ICONS = {
  "arrow-left": <path d="M19 12H5M11 6l-6 6 6 6" />,
  "arrow-right": <path d="M5 12h14M13 6l6 6-6 6" />,
  "chevron-left": <path d="M15 6l-6 6 6 6" />,
  "chevron-right": <path d="M9 6l6 6-6 6" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" />,
  "skip-forward": <path d="M6 5.5v13l9-6.5zM18 5v14" />,
} as const satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

/** The icons Icon draws, by name. */
export const ICON_NAMES = Object.keys(ICONS) as ReadonlyArray<IconName>;

/** Whether `name` is one of ICON_NAMES: for names that come from data. */
export const isIconName = (name: unknown): name is IconName => typeof name === "string" && Object.hasOwn(ICONS, name);

const reported = new Set<string>();

type IconProps = Omit<ComponentProps<"svg">, "children"> & {
  /** One of ICON_NAMES. A string from mapped data is checked as it renders: an unknown one draws nothing. */
  readonly name: string;
  readonly size?: number | string;
  /** What it means, for a screen reader, when nothing beside it says so; left out, the icon is hidden from them. */
  readonly label?: string;
};

/** One of ICON_NAMES in the text's colour. An unknown name draws nothing and is said once in the console, never a crash. */
export function Icon({ name, size = 20, label, strokeWidth = 1.75, ...rest }: IconProps) {
  if (!isIconName(name)) {
    if (process.env.NODE_ENV !== "production" && !reported.has(name)) {
      reported.add(name);
      console.error(`Icon: there's no icon named "${String(name)}" (app/_originkit/parts.tsx has ${ICON_NAMES.join(", ")}), so it draws nothing.`);
    }
    return null;
  }
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...(label === undefined ? { "aria-hidden": true } : { role: "img", "aria-label": label })}
      {...rest}
    >
      {ICONS[name]}
    </svg>
  );
}

// Control's states, in the base layer so the design's own classes win; one stylesheet however many Controls (React
// hoists it once by its href). The hover and press wash is the control's own text colour over whatever fill it has.
const CONTROL_CSS = `@layer base{.ok-control{display:inline-flex;align-items:center;justify-content:center;gap:.5em;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:box-shadow 150ms ease-out,transform 150ms ease-out,opacity 150ms ease-out}@media (hover:hover){.ok-control:hover:not(:disabled){box-shadow:inset 0 0 0 999px color-mix(in oklab,currentColor 10%,transparent)}}.ok-control:active:not(:disabled){transform:scale(.97);box-shadow:inset 0 0 0 999px color-mix(in oklab,currentColor 16%,transparent)}.ok-control:focus-visible{outline:2px solid currentColor;outline-offset:2px}.ok-control:disabled{cursor:default;opacity:.5}@media (prefers-reduced-motion:reduce){.ok-control{transition:none}.ok-control:active:not(:disabled){transform:none}}}`;

/** A button with hover, keyboard focus and pressed states (and disabled), styled by the classes it's given. */
export function Control({ className, type = "button", children, ...rest }: ComponentProps<"button">) {
  return (
    <>
      <style href="originkit-parts-control" precedence="default">
        {CONTROL_CSS}
      </style>
      <button type={type} className={className === undefined ? "ok-control" : `ok-control ${className}`} {...rest}>
        {children}
      </button>
    </>
  );
}
