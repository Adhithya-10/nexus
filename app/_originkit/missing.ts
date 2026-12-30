// The page's missing pictures, for the builder's issue count (instrumentation-client.ts here, apps/server/bridge/issues.ts
// for an imported codebase): each file once, as the page's code names it. A picture that doesn't load throws no error, so
// Next's overlay never counts it. The builder manages this file.

const MOST = 50;
const OURS = "[data-originkit-overlay],[data-originkit-kept]";

/** A picture's address as the site's code has it: a path of the site, next/image's own source, or the web's in full. */
const fileOf = (raw: string): string | undefined => {
  try {
    let url = new URL(raw, window.location.href);
    if (url.pathname === "/_next/image") url = new URL(url.searchParams.get("url") ?? "", window.location.href);
    if (!/^https?:$/.test(url.protocol)) return undefined;
    return url.origin === window.location.origin ? decodeURI(url.pathname) : url.href;
  } catch {
    return undefined;
  }
};

/** Starts watching; the function returned lists the files missing now. */
export const watchMissing = (): (() => ReadonlyArray<string>) => {
  // A background's file has no element to ask: its last answer says (0: another site's, which the browser won't tell).
  const refused = new Set<string>();
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<PerformanceResourceTiming>) {
        if (entry.initiatorType !== "css") continue;
        if (entry.responseStatus >= 400) refused.add(entry.name);
        else if (entry.responseStatus > 0) refused.delete(entry.name);
      }
    }).observe({ type: "resource", buffered: true });
  } catch {
    // A browser without it: the page's <img>s alone.
  }
  /** The refused files some element still draws: asked only while there are any, since it reads every element's style. */
  const backgrounds = (): ReadonlyArray<string> => {
    if (refused.size === 0) return [];
    const drawn = [...(document.body?.querySelectorAll("*") ?? [])].map((element) => getComputedStyle(element).backgroundImage).filter((image) => image.includes("url(")).join(" ");
    return [...refused].filter((file) => drawn.includes(file));
  };
  return () => {
    const files = new Set<string>();
    const add = (raw: string) => {
      const file = raw === "" ? undefined : fileOf(raw);
      if (file !== undefined && files.size < MOST) files.add(file);
    };
    // Done loading with nothing to draw; one still on its way, or lazy and out of sight, isn't done.
    for (const image of document.images) if (image.complete && image.naturalWidth === 0 && image.closest(OURS) === null) add(image.currentSrc || image.src);
    for (const file of backgrounds()) add(file);
    return [...files];
  };
};
