"use client";

import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { DRAG_START } from "@/components/DragScroll";

/** How near (px) the box's left or right edge a dragged header scrolls the box. */
export const DRAG_EDGE = 40;
/** How far (px) the box scrolls each tick while a dragged header is held near an edge. */
const EDGE_STEP = 12;
const EDGE_TICK_MS = 16;

/** Where a dragged header will land: before the header `before`, or after the last one (null). */
type Drop = { th: HTMLTableCellElement; side: "before" | "after"; before: string | null };

/**
 * Lets a mouse move a column of the table in `ref`'s box by dragging its header sideways. Only the
 * headers carrying `data-move` (their column's key in `data-col`) move or take a drop; a press on
 * any header that moves DRAG_START or more never sorts (the click its release makes is dropped),
 * and one on a header without `data-move` (the Player column) does nothing else. While dragging,
 * the box carries `col-dragging`, the header `data-moving`, and the header the column will land
 * next to `data-drop` ("before" it, or "after" the last one); holding the pointer within
 * DRAG_EDGE of the box's right edge, or of the pinned first column's right edge, scrolls the box.
 * Releasing calls `onDrop(key, before)`; a lost window focus, a context menu or a cancelled pointer
 * drops nothing. Touch and pen are left to the browser. Off when `on` is false.
 */
export function useHeaderDrag(ref: RefObject<HTMLElement | null>, on: boolean, onDrop: (key: string, before: string | null) => void) {
  const drop = useRef(onDrop);
  useLayoutEffect(() => {
    drop.current = onDrop;
  });

  useEffect(() => {
    const box = ref.current;
    if (!box || !on) return;
    let press: { x: number; y: number; th: HTMLTableCellElement; key: string | null } | null = null;
    let dragged = false;
    let aimed: Drop | null = null;
    let lastX = 0;
    let ticker: ReturnType<typeof setInterval> | undefined;
    // Set after a drag until the click its release makes has been dropped.
    let swallow = false;
    let unswallow: ReturnType<typeof setTimeout> | undefined;

    const mark = (next: Drop | null) => {
      if (aimed?.th !== next?.th || aimed?.side !== next?.side) aimed?.th.removeAttribute("data-drop");
      aimed = next;
      next?.th.setAttribute("data-drop", next.side);
    };
    // The first shown movable header whose middle is right of the pointer takes the drop before it.
    const aim = () => {
      const targets = [...box.querySelectorAll<HTMLTableCellElement>("thead th[data-move]")].filter((th) => !th.hidden);
      if (targets.length === 0) return mark(null);
      const th = targets.find((t) => {
        const r = t.getBoundingClientRect();
        return lastX < r.left + r.width / 2;
      });
      mark(th ? { th, side: "before", before: th.dataset.col ?? null } : { th: targets[targets.length - 1], side: "after", before: null });
    };
    const nearEdge = () => {
      const frame = box.getBoundingClientRect();
      const pinned = box.querySelector("thead th:first-child")?.getBoundingClientRect().right ?? frame.left;
      const end = frame.left + box.clientLeft + box.clientWidth;
      if (lastX > end - DRAG_EDGE) box.scrollLeft += EDGE_STEP;
      else if (lastX < pinned + DRAG_EDGE) box.scrollLeft = Math.max(0, box.scrollLeft - EDGE_STEP);
      else return;
      aim();
    };

    const move = (e: PointerEvent) => {
      if (!press || e.pointerType !== "mouse") return;
      // The button came up where no release reached the page (another window, a menu).
      if ((e.buttons & 1) === 0) return finish(false);
      lastX = e.clientX;
      if (!dragged && Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START) return;
      if (!dragged) {
        dragged = true;
        window.getSelection()?.removeAllRanges();
        if (press.key !== null) {
          box.classList.add("col-dragging");
          press.th.setAttribute("data-moving", "");
          ticker = setInterval(nearEdge, EDGE_TICK_MS);
        }
      }
      if (press.key === null) return;
      nearEdge();
      aim();
    };
    const finish = (dropIt: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      box.removeEventListener("contextmenu", cancel);
      clearInterval(ticker);
      const was = press;
      const target = aimed;
      press = null;
      mark(null);
      if (!was || !dragged) return;
      dragged = false;
      box.classList.remove("col-dragging");
      was.th.removeAttribute("data-moving");
      // The click this release makes comes before any timer; one released elsewhere makes none.
      swallow = true;
      unswallow = setTimeout(() => (swallow = false));
      if (dropIt && was.key !== null && target) drop.current(was.key, target.before);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    const down = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || e.button !== 0 || !(e.target instanceof Element)) return;
      const th = e.target.closest("th");
      if (!th || !th.closest("thead") || !box.contains(th)) return;
      finish(false);
      clearTimeout(unswallow);
      swallow = false;
      press = { x: e.clientX, y: e.clientY, th, key: th.hasAttribute("data-move") ? (th.dataset.col ?? null) : null };
      lastX = e.clientX;
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("blur", cancel);
      box.addEventListener("contextmenu", cancel);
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
      finish(false);
      clearTimeout(unswallow);
      box.removeEventListener("pointerdown", down);
      box.removeEventListener("click", click, true);
      box.removeEventListener("selectstart", hold);
      box.removeEventListener("dragstart", hold);
    };
  }, [ref, on]);
}
