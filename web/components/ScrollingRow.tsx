"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const CALM_QUERY = "(prefers-reduced-motion: reduce)";

function subscribeCalm(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(CALM_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/**
 * A row that scrolls slowly by itself in an endless loop (site.css `.marq`). The loop needs the
 * items twice; `renderItems(true)` draws the repeated copy, whose items must carry the `dup` class,
 * aria-hidden and tabIndex -1. With reduced motion the copy is left out. The built page carries it
 * and the stylesheet hides it, because the page cannot know the visitor's setting before scripts.
 */
export default function ScrollingRow({ renderItems }: { renderItems: (dup: boolean) => ReactNode }) {
  const calm = useSyncExternalStore(
    subscribeCalm,
    () => typeof window.matchMedia === "function" && window.matchMedia(CALM_QUERY).matches,
    () => false,
  );
  return (
    <div className="marq">
      {renderItems(false)}
      {!calm && renderItems(true)}
    </div>
  );
}

/** The attributes an item of the repeated copy carries. */
export function dupProps(dup: boolean, className: string) {
  return dup
    ? { className: `${className} dup`, "aria-hidden": true as const, tabIndex: -1 }
    : { className };
}
