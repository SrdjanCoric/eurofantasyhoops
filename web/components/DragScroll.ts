"use client";

import { useEffect, type RefObject } from "react";

/** How far (px) a mouse press must move before it scrolls instead of clicking. */
export const DRAG_START = 5;

/**
 * Lets a mouse scroll a box by pressing anywhere in it and dragging, sideways and down. A press
 * that moves less than DRAG_START is a normal click; after a drag, the click the release would
 * make (a link, a header's sort, a star) is dropped. While the button is down the box selects no
 * text and drags no link; while dragging it carries `dragging` (grabbing hand, no column snap in
 * site.css). A drag also ends when the window loses focus, a context menu opens, or a move finds
 * the button already up, since the release may then never reach the page. Touch and pen are left to the browser's own swipe, and a press on the box's own
 * scrollbar to the scrollbar. A press inside an element matching `skip` (a CSS selector) is left
 * alone too, for another drag to handle.
 */
export function useDragScroll(ref: RefObject<HTMLElement | null>, skip?: string) {
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    let press: { x: number; y: number; left: number; top: number } | null = null;
    let dragged = false;
    // Set after a drag until the click its release makes has been dropped.
    let swallow = false;
    let unswallow: ReturnType<typeof setTimeout> | undefined;

    const move = (e: PointerEvent) => {
      if (!press || e.pointerType !== "mouse") return;
      // The button came up where no release reached the page (another window, a menu).
      if ((e.buttons & 1) === 0) return release();
      const dx = e.clientX - press.x;
      const dy = e.clientY - press.y;
      if (!dragged && Math.hypot(dx, dy) < DRAG_START) return;
      if (!dragged) {
        dragged = true;
        box.classList.add("dragging");
        window.getSelection()?.removeAllRanges();
      }
      box.scrollLeft = press.left - dx;
      box.scrollTop = press.top - dy;
    };
    const release = () => {
      press = null;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
      box.removeEventListener("contextmenu", release);
      if (!dragged) return;
      dragged = false;
      box.classList.remove("dragging");
      // The click this release makes comes before any timer; one released outside the box makes none.
      swallow = true;
      unswallow = setTimeout(() => (swallow = false));
    };
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || e.target === box) return;
      // A drag that never ended (no release reached the page) ends here.
      dragged = false;
      box.classList.remove("dragging");
      clearTimeout(unswallow);
      swallow = false;
      if (skip && e.target instanceof Element && e.target.closest(skip)) return release();
      press = { x: e.clientX, y: e.clientY, left: box.scrollLeft, top: box.scrollTop };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", release);
      window.addEventListener("pointercancel", release);
      window.addEventListener("blur", release);
      box.addEventListener("contextmenu", release);
    };
    const click = (e: MouseEvent) => {
      if (!swallow) return;
      swallow = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const hold = (e: Event) => {
      if (press) e.preventDefault();
    };

    box.addEventListener("pointerdown", down);
    box.addEventListener("click", click, true);
    box.addEventListener("selectstart", hold);
    box.addEventListener("dragstart", hold);
    return () => {
      release();
      clearTimeout(unswallow);
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("click", click, true);
      box.removeEventListener("selectstart", hold);
      box.removeEventListener("dragstart", hold);
    };
  }, [ref, skip]);
}
