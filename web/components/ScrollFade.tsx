"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";

/** Marks which end of a list still hides rows (`more-t`, `more-b`), so the stylesheet can fade that edge. */
export function markScrollEdges(box: HTMLElement) {
  const max = box.scrollHeight - box.clientHeight;
  box.classList.toggle("more-t", max > 4 && box.scrollTop > 4);
  box.classList.toggle("more-b", max > 4 && box.scrollTop < max - 4);
}

/**
 * Keeps the edge marks of a list that scrolls inside a card up to date: on scroll, when the box
 * changes size (a hidden tab shown, the window resized) and after every render (rows filtered).
 */
export function useScrollEdges(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    const update = () => markScrollEdges(box);
    update();
    box.addEventListener("scroll", update, { passive: true });
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    sized?.observe(box);
    return () => {
      box.removeEventListener("scroll", update);
      sized?.disconnect();
    };
  }, [ref]);
  useEffect(() => {
    if (ref.current) markScrollEdges(ref.current);
  });
}

/** A list box that scrolls inside a card, its ends faded while rows hide past them (site.css `.scroll.more-t`). */
export default function ScrollFade({ className, children }: { className: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useScrollEdges(box);
  return (
    <div className={className} ref={box}>
      {children}
    </div>
  );
}
