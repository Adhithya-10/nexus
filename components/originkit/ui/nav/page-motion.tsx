"use client";

import { useEffect } from "react";

/**
 * Page-wide motion: reveals [data-reveal] blocks as they scroll into view, and marks the nav link
 * of the section in view with aria-current. Content is never hidden until this script has run.
 */
export default function PageMotion() {
  useEffect(() => {
    const root = document.documentElement;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const cleanups: (() => void)[] = [];

    if (!reduce && "IntersectionObserver" in window) {
      const items = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
      // anything already on screen stays visible: only blocks below the fold get the entrance
      const vh = window.innerHeight;
      items.forEach((el) => {
        if (el.getBoundingClientRect().top > vh * 0.9) el.classList.add("reveal-pending");
      });
      root.classList.add("js-reveal");
      const io = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (e.isIntersecting) {
              e.target.classList.add("revealed");
              io.unobserve(e.target);
            }
          });
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
      );
      items.forEach((el) => io.observe(el));
      cleanups.push(() => io.disconnect());
    }

    const links = Array.from(document.querySelectorAll<HTMLAnchorElement>("[data-navlink]"));
    const sections = links
      .map((a) => {
        // Nav links point at app routes (/learn) as well as in-page anchors (#build);
        // only same-page anchors take part in the scroll spy.
        const href = a.getAttribute("href") || "";
        return /^#[A-Za-z][\w-]*$/.test(href) ? document.getElementById(href.slice(1)) : null;
      })
      .filter(Boolean) as HTMLElement[];
    if (sections.length) {
      const spy = new IntersectionObserver(
        (entries) => {
          entries.forEach((e) => {
            if (!e.isIntersecting) return;
            const id = `#${e.target.id}`;
            links.forEach((a) => {
              if (a.getAttribute("href") === id) a.setAttribute("aria-current", "true");
              else a.removeAttribute("aria-current");
            });
          });
        },
        { rootMargin: "-45% 0px -50% 0px" }
      );
      sections.forEach((s) => spy.observe(s));
      cleanups.push(() => spy.disconnect());
    }

    return () => cleanups.forEach((c) => c());
  }, []);

  return null;
}
