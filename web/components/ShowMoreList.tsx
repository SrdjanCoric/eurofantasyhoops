"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useScrollEdges } from "@/components/ScrollFade";
import { nextShown, type ShowMore } from "@/lib/show-more";
import { t } from "@/lib/text";

/**
 * A list box that scrolls inside a card and opens short: its first rows, then a button as the last
 * thing in the box ("Show all", or "Show 10 more"). A press shows the next rows where the button
 * was and moves focus to the first of them, so nothing jumps and focus is never lost. Once every row
 * is shown, a quiet line takes the button's place. Nothing is kept between visits; remount the list
 * (a new `key`) to start it again at its first rows.
 */
export default function ShowMoreList({
  className,
  rows,
  more,
  describedBy,
}: {
  className: string;
  /** Every row, each with its key. */
  rows: ReactNode[];
  more: ShowMore;
  /** The id of the heading the button belongs to, so two buttons with the same words read apart. */
  describedBy: string;
}) {
  const [shown, setShown] = useState(more.first);
  const box = useRef<HTMLDivElement>(null);
  const focusRow = useRef<number | null>(null);
  useScrollEdges(box);
  useEffect(() => {
    const at = focusRow.current;
    focusRow.current = null;
    if (at !== null) (box.current?.children[at] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }, [shown]);
  const next = nextShown(shown, rows.length, more);
  return (
    <div className={className} ref={box}>
      {rows.slice(0, shown)}
      {shown < rows.length ? (
        <button
          type="button"
          className="morebtn list-more"
          aria-describedby={describedBy}
          onClick={() => {
            focusRow.current = shown;
            setShown(next);
          }}
        >
          {more.step === null ? t("list.showAll") : t("list.showMore", { count: next - shown })}
        </button>
      ) : more.end ? (
        <p className="cs list-end">{more.end}</p>
      ) : null}
    </div>
  );
}
