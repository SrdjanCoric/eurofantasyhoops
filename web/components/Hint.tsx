"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { HINT_DELAY_MS, placeHint } from "@/lib/hint";
import { t } from "@/lib/text";

const FOCUS_SCROLL_GRACE_MS = 500;

type HintProps = {
  /** The explanation, word for word as the label's hover text had it; without one the label shows plain. */
  text: string | undefined;
  /** The label the hint explains. */
  children: string;
  /**
   * The label sits in a header that sorts its column on a tap: a tap on the label still sorts, and on
   * a phone the hint opens from a small "i" button beside the label instead.
   */
  sortable?: boolean;
};

/**
 * A label with a site-styled explanation: after a short rest of the mouse, on keyboard focus, or on
 * a tap. The explanation is the label's screen-reader description, and sits in a layer of its own
 * at the end of the page (or of the modal dialog holding the label), so table scrolling never clips
 * it and the label's own text stays as it was.
 * That layer exists only in the browser, so the built page carries the text on the label as data-hint.
 */
export default function Hint({ text, children, sortable = false }: HintProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [host, setHost] = useState<Element | null>(null);
  const label = useRef<HTMLSpanElement>(null);
  const info = useRef<HTMLButtonElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The kind of pointer that last pressed the label: a press focuses it, and only keyboard focus opens the hint.
  const pressedWith = useRef<string | null>(null);
  // When keyboard focus last opened the hint: the browser's scroll-into-view for that focus must not close it.
  const focusOpenedAt = useRef(0);

  const stopTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  const close = () => {
    stopTimer();
    setOpen(false);
  };

  // A modal dialog sits above the whole page, so a hint inside one opens inside it.
  useEffect(() => setHost(label.current?.closest("dialog") ?? document.body), []);
  useEffect(() => stopTimer, []);

  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) =>
      target instanceof Node && [label.current, info.current, tip.current].some((el) => el?.contains(target));
    const onPointerDown = (e: globalThis.PointerEvent) => {
      if (!inside(e.target)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    const onScroll = () => {
      if (Date.now() - focusOpenedAt.current < FOCUS_SCROLL_GRACE_MS) place();
      else close();
    };
    // Capturing on the window also hears the scrolling of a table box, which does not bubble.
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [open]);

  const place = () => {
    if (label.current === null || tip.current === null) return;
    const at = placeHint(label.current.getBoundingClientRect(), tip.current.getBoundingClientRect(), document.documentElement.clientWidth || window.innerWidth);
    tip.current.style.top = `${at.top}px`;
    tip.current.style.left = `${at.left}px`;
  };
  useLayoutEffect(() => {
    if (open) place();
  }, [open]);

  // A column being moved by dragging its header (components/HeaderDrag) opens no hint on the way.
  const dragging = () => label.current?.closest(".col-dragging") != null;
  const onPointerEnter = (e: PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    stopTimer();
    if (dragging()) return;
    timer.current = setTimeout(() => {
      if (!dragging()) setOpen(true);
    }, HINT_DELAY_MS);
  };
  const onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType === "mouse") close();
  };
  const onFocus = () => {
    if (pressedWith.current !== null) return;
    focusOpenedAt.current = Date.now();
    setOpen(true);
  };
  const onBlur = () => {
    pressedWith.current = null;
    if (label.current) delete label.current.dataset.pointer;
    close();
  };
  const onLabelClick = () => {
    const by = pressedWith.current;
    pressedWith.current = null;
    if (!sortable && by !== null && by !== "mouse") setOpen((was) => !was);
  };
  const onInfoClick = (e: MouseEvent) => {
    e.stopPropagation();
    setOpen((was) => !was);
  };

  if (text === undefined) return children;
  return (
    <>
      <span
        ref={label}
        className="hint"
        data-hint={text}
        tabIndex={0}
        aria-describedby={id}
        onPointerEnter={onPointerEnter}
        onPointerLeave={onPointerLeave}
        onPointerDown={(e) => {
          pressedWith.current = e.pointerType || "mouse";
          // Focus that came from a click or a tap draws no ring (some browsers, Safari among them,
          // treat it as keyboard focus); the ring stays for the keyboard.
          e.currentTarget.dataset.pointer = "";
        }}
        onFocus={onFocus}
        onBlur={onBlur}
        onClick={onLabelClick}
      >
        {children}
      </span>
      {sortable && (
        <button
          ref={info}
          type="button"
          className="hint-i"
          aria-label={t("hint.whatMeans", { label: `${children}` })}
          aria-describedby={id}
          aria-expanded={open}
          onClick={onInfoClick}
        />
      )}
      {host !== null &&
        createPortal(
          <span ref={tip} id={id} role="tooltip" className="hint-tip" hidden={!open}>
            {text}
          </span>,
          host,
        )}
    </>
  );
}
