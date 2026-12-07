"use client";

import { useEffect, type RefObject } from "react";

/**
 * The room to add after the last column so the swipe's end is a column start. The swipe stops
 * where a column's start (`starts`, from the table's left) meets the pinned column's right edge
 * (`pin`); `overflow` is how far the table, without that room, is wider than its box. The end
 * moves out to the first such stop at or past it; none when the table fits or no stop lies past it.
 */
export function snapTail(pin: number, starts: number[], overflow: number): number {
  if (overflow <= 0) return 0;
  const stop = starts.map((start) => start - pin).find((at) => at >= overflow);
  return stop === undefined ? 0 : stop - overflow;
}

/** Writes `--pin` (the pinned column's width) and `--tail` (the room after the last column) on the box, for site.css's phone snap rules. */
function measure(box: HTMLElement) {
  const table = box.querySelector("table");
  const cells = table?.tHead ? [...table.tHead.rows[0].cells].filter((c) => !c.hidden) : [];
  if (!table || cells.length === 0) return;
  // Screen boxes, not offsetLeft: a pinned (sticky) header cell measures its offsets from the scroll box, not the table.
  const frame = table.getBoundingClientRect();
  const pin = cells[0].getBoundingClientRect().width;
  const tail = parseFloat(box.style.getPropertyValue("--tail")) || 0;
  const starts = cells.slice(1).map((c) => c.getBoundingClientRect().left - frame.left);
  const next = snapTail(pin, starts, frame.width - tail - box.clientWidth);
  box.style.setProperty("--pin", `${pin}px`);
  if (next !== tail) box.style.setProperty("--tail", `${next}px`);
}

/**
 * On a phone, keeps the measurements the swipe-to-whole-columns rules need up to date: after every
 * render (a view switched, columns picked, rows filtered) and when the table changes size. Off a
 * phone the measurements are removed, so nothing snaps.
 */
export function useColumnSnap(ref: RefObject<HTMLElement | null>, phone: boolean) {
  useEffect(() => {
    const box = ref.current;
    if (!box) return;
    if (!phone) {
      box.style.removeProperty("--pin");
      box.style.removeProperty("--tail");
      return;
    }
    const update = () => measure(box);
    const table = box.querySelector("table");
    const sized = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    if (table) sized?.observe(table);
    sized?.observe(box);
    return () => sized?.disconnect();
  }, [ref, phone]);
  useEffect(() => {
    if (phone && ref.current) measure(ref.current);
  });
}
