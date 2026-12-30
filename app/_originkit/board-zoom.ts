// OriginKit Builder's Canvas zoom, in a frame on the Canvas (`next dev` only). The builder manages this file.
//
// A selected frame's page takes the pointer, so a pinch (a trackpad's wheel with ctrlKey) or ⌘-scroll over it would
// zoom this page, not the board. Here it is the board's zoom, as it is over the board: passed on with where it was, in
// this page's viewport px, as { source: "originkit-site", type: "board-zoom", x, y, deltaY, deltaMode, pinch }, and never
// this page's own zoom. A plain scroll still scrolls the page.
//
// A page embedded in this one (a video, a map, a form) gets the wheel itself and this page never hears of it, so the app
// puts a script into each (contracts' PAGE_ZOOM_SCRIPT) that hands its pinches here, and they're passed on from where the
// embed is. One this page can't find (inside a web component) zooms about its middle.
//
// Started before any of the page's code (instrumentation-client.ts; an imported codebase's bridge, apps/server/bridge/
// page.ts, as it starts), so a page still loading or broken (Next's error page, where app/_originkit/bridge.tsx never
// runs) passes it on too: until 15 Dec 2026 the bridge did, and a pinch over such a page did nothing.

/** Whether this page is on the Canvas: a frame's page (its address's flag), or one a design is tried on (it plays, so it has none). */
const onCanvas = () =>
  window.parent !== window &&
  (new URLSearchParams(window.location.search).get("originkit-motion") === "paused" ||
    window.location.pathname.startsWith("/originkit-canvas/try/"));

/** What an embed's message is under: contracts' PAGE_ZOOM_MARK, said again since this file goes with the site. */
const EMBED_ZOOM = "originkit:board-zoom ";

let started = false;

const pass = (x: number, y: number, deltaY: number, deltaMode: number, pinch: boolean) =>
  // The builder's own origin is file:// (opaque) in the app, so no target origin can name it; nothing here is secret.
  window.parent.postMessage({ source: "originkit-site", type: "board-zoom", x, y, deltaY, deltaMode, pinch }, "*");

/** Passes this page's pinches and ⌘-scrolls to the Canvas, once a load, only in a frame on it. */
export const passBoardZoom = (): void => {
  if (started || !onCanvas()) return;
  started = true;
  window.addEventListener(
    "wheel",
    (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      pass(event.clientX, event.clientY, event.deltaY, event.deltaMode, event.ctrlKey);
    },
    { passive: false },
  );
  window.addEventListener(
    "message",
    (event) => {
      const zoom: unknown = event.data?.[EMBED_ZOOM];
      if (!Array.isArray(zoom) || zoom.length !== 5 || !zoom.every(Number.isFinite)) return;
      event.stopImmediatePropagation();
      const [x, y, deltaY, deltaMode, pinch] = zoom as [number, number, number, number, number];
      const embed = [...document.querySelectorAll("iframe")].find((each) => each.contentWindow === event.source);
      if (embed === undefined) return pass(window.innerWidth / 2, window.innerHeight / 2, deltaY, deltaMode, pinch === 1);
      const box = embed.getBoundingClientRect();
      const scale = box.width / embed.offsetWidth || 1;
      pass(box.left + (embed.clientLeft + x) * scale, box.top + (embed.clientTop + y) * scale, deltaY, deltaMode, pinch === 1);
    },
    { capture: true },
  );
};
