"use client";

import { useEffect } from "react";

/**
 * The boxes a table or chart scrolls sideways in when it is wider than its card. A box that also
 * scrolls down (`.scroll`) gets the right fade together with its top and bottom fade.
 */
export const SIDE_BOXES = ".tw,.chartbox";

/** Marks a sideways box whose right end still hides columns (`more-r`), so the stylesheet can fade that edge. */
export function markSideEdges(box: HTMLElement) {
  const max = box.scrollWidth - box.clientWidth;
  box.classList.toggle("more-r", max > 4 && box.scrollLeft < max - 4);
}

/**
 * Keeps the `more-r` mark of every sideways box on the page up to date, whatever the width: on
 * scroll, when a box or its table changes size (a tab shown, the window resized, rows filtered),
 * and when new boxes appear. One listener for the whole page, so no table has to opt in.
 */
export default function SideScrollCues() {
  useEffect(() => {
    const watched = new WeakSet<Element>();
    const sized =
      typeof ResizeObserver === "function"
        ? new ResizeObserver((entries) => {
            for (const e of entries) {
              const box = e.target.closest<HTMLElement>(SIDE_BOXES);
              if (box) markSideEdges(box);
            }
          })
        : null;
    const scan = () => {
      for (const box of document.querySelectorAll<HTMLElement>(SIDE_BOXES)) {
        if (!watched.has(box)) {
          watched.add(box);
          sized?.observe(box);
          if (box.firstElementChild) sized?.observe(box.firstElementChild);
        }
        markSideEdges(box);
      }
    };
    const onScroll = (e: Event) => {
      if (e.target instanceof HTMLElement && e.target.matches(SIDE_BOXES)) markSideEdges(e.target);
    };
    let frame = 0;
    const added = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(scan);
    });
    scan();
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", scan);
    added.observe(document.body, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      added.disconnect();
      sized?.disconnect();
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", scan);
    };
  }, []);
  return null;
}
