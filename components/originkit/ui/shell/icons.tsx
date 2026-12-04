// Hairline icons for the workspace shell, 20×20, stroke = currentColor. Decorative unless given a label.
import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 18,
  height: 18,
  viewBox: "0 0 20 20",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...p,
});

export const IconLearn = (p: P) => (
  <svg {...base(p)}><path d="M2.5 6.5 10 3l7.5 3.5L10 10z" /><path d="M5.5 8v4.2c0 1.2 2 2.3 4.5 2.3s4.5-1.1 4.5-2.3V8" /><path d="M17.5 6.5v5" /></svg>
);
export const IconBuild = (p: P) => (
  <svg {...base(p)}><rect x="5" y="5" width="10" height="10" rx="1.5" /><path d="M8 2.5V5M12 2.5V5M8 15v2.5M12 15v2.5M2.5 8H5M2.5 12H5M15 8h2.5M15 12h2.5" /></svg>
);
export const IconSimulate = (p: P) => (
  <svg {...base(p)}><rect x="2.5" y="3.5" width="15" height="13" rx="2" /><path d="M4.5 10c1.2 0 1.6-3.5 2.8-3.5S9 13.5 10.3 13.5s1.6-7 2.8-7 1.5 3.5 2.4 3.5" /></svg>
);
export const IconChip = (p: P) => (
  <svg {...base(p)}><rect x="6" y="6" width="8" height="8" rx="1" /><path d="M8 3v3M12 3v3M8 14v3M12 14v3M3 8h3M3 12h3M14 8h3M14 12h3" /></svg>
);
export const IconGauge = (p: P) => (
  <svg {...base(p)}><path d="M3.5 13.5a6.5 6.5 0 1 1 13 0" /><path d="M10 13.5 13 8" /><circle cx="10" cy="13.5" r="1" /></svg>
);
export const IconFolder = (p: P) => (
  <svg {...base(p)}><path d="M2.5 5.5a1 1 0 0 1 1-1h4l1.5 1.5h7.5a1 1 0 0 1 1 1v8.5a1 1 0 0 1-1 1h-13a1 1 0 0 1-1-1z" /></svg>
);
export const IconHome = (p: P) => (
  <svg {...base(p)}><path d="M3 9 10 3.5 17 9" /><path d="M5 8v8.5h10V8" /></svg>
);
export const IconGrid = (p: P) => (
  <svg {...base(p)}><rect x="3" y="3" width="6" height="6" rx="1" /><rect x="11" y="3" width="6" height="6" rx="1" /><rect x="3" y="11" width="6" height="6" rx="1" /><rect x="11" y="11" width="6" height="6" rx="1" /></svg>
);
export const IconSearch = (p: P) => (
  <svg {...base(p)}><circle cx="9" cy="9" r="5.5" /><path d="m13 13 4 4" /></svg>
);
export const IconSettings = (p: P) => (
  <svg {...base(p)}><path d="M4 6h8M15 6h1M4 14h1M8 14h8" /><circle cx="13.5" cy="6" r="1.5" /><circle cx="6.5" cy="14" r="1.5" /></svg>
);
export const IconSidebar = (p: P) => (
  <svg {...base(p)}><rect x="2.5" y="3.5" width="15" height="13" rx="2" /><path d="M7.5 3.5v13" /></svg>
);
export const IconPanel = (p: P) => (
  <svg {...base(p)}><rect x="2.5" y="3.5" width="15" height="13" rx="2" /><path d="M12.5 3.5v13" /></svg>
);
export const IconClose = (p: P) => (
  <svg {...base(p)}><path d="m5 5 10 10M15 5 5 15" /></svg>
);
export const IconArrow = (p: P) => (
  <svg {...base(p)}><path d="M4 10h12M11 5l5 5-5 5" /></svg>
);
export const IconCopy = (p: P) => (
  <svg {...base(p)}><rect x="7" y="7" width="9.5" height="9.5" rx="1.5" /><path d="M13 7V4.5a1 1 0 0 0-1-1H4.5a1 1 0 0 0-1 1V12a1 1 0 0 0 1 1H7" /></svg>
);
export const IconReset = (p: P) => (
  <svg {...base(p)}><path d="M3.5 10a6.5 6.5 0 1 0 2-4.7" /><path d="M3.5 3.5v3.5H7" /></svg>
);
export const IconCheck = (p: P) => (
  <svg {...base(p)}><path d="m4 10.5 4 4 8-9" /></svg>
);
export const IconEmbedded = (p: P) => (
  <svg {...base(p)}><path d="M7 6 3 10l4 4M13 6l4 4-4 4M11 4.5 9 15.5" /></svg>
);
