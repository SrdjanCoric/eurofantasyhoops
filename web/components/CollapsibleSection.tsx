"use client";

import {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type { LockLevel } from "@/lib/access";
import { readFold, reducedMotion, usePhone, writeFold } from "@/lib/fold";
import { useFoldPage } from "./FoldPage";

const OPEN_TIMING = { duration: 220, easing: "cubic-bezier(.2,0,0,1)" };
const CLOSE_TIMING = { duration: 170, easing: "cubic-bezier(.4,0,1,1)" };

/** A link cannot sit inside a button: on a phone a title link keeps its text but stops being a link. */
function unlink(node: ReactNode): ReactNode {
  return Children.map(node, (child) => {
    if (!isValidElement(child)) return child;
    const { children } = (child as ReactElement<{ children?: ReactNode }>).props;
    if (child.type === "a") return <span className="fold-unlink">{unlink(children)}</span>;
    if (children === undefined) return child;
    return cloneElement(child as ReactElement<{ children?: ReactNode }>, undefined, unlink(children));
  });
}

function Chevron() {
  return (
    <svg className="fold-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/**
 * A card that folds down to its title and a one-line summary at 720px and narrower, as the
 * mock-up's [data-fold] sections do. The built HTML is always the open card; above 720px nothing
 * changes, except that the summary line is in the built HTML too (`.fold-sum-pre`, shown by the
 * stylesheet at 720px and narrower) so a phone has it from first paint. The body sits in a wrapper that is `display: contents` above 720px, so crossing the
 * line never remounts the content and its state survives.
 */
export default function CollapsibleSection({
  id,
  starts,
  summary,
  title,
  titleLevel = 2,
  titleClassName,
  headClassName,
  headExtra,
  as: Tag = "section",
  className,
  access,
  children,
}: {
  /** Stable and unique on the page; keys the stored choice. */
  id: string;
  /** How the section starts on a phone when the visitor has no stored choice. */
  starts: "open" | "closed";
  /** One line shown under the title while closed; empty means no line. */
  summary?: string;
  title: ReactNode;
  /** 3 with no header row gives the mock-up's sub-section look (.fold-sub). */
  titleLevel?: 2 | 3;
  titleClassName?: string;
  /** With a class or extra items the header is a row (`div`) holding the title heading first. */
  headClassName?: string;
  headExtra?: ReactNode;
  as?: "section" | "div";
  className?: string;
  /** A locked block's level, written as its access marker (`data-access`) on the outer element. */
  access?: LockLevel;
  children?: ReactNode;
}) {
  const { kind, registry } = useFoldPage();
  const phone = usePhone();
  const [open, setOpen] = useState(() => readFold(kind, id) ?? starts === "open");
  const [closing, setClosing] = useState(false);
  const sectionRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const anim = useRef<Animation | null>(null);
  const pending = useRef<"open" | "close" | null>(null);
  const openRef = useRef(open);

  const stopAnim = useCallback(() => {
    const a = anim.current;
    if (!a) return;
    anim.current = null;
    a.cancel();
    bodyRef.current?.classList.remove("fold-anim");
    setClosing(false);
  }, []);

  const change = useCallback(
    (next: boolean, animate: boolean) => {
      stopAnim();
      const smooth = animate && typeof bodyRef.current?.animate === "function" && !reducedMotion();
      pending.current = smooth ? (next ? "open" : "close") : null;
      setOpen(next);
      setClosing(smooth && !next);
    },
    [stopAnim],
  );

  // The animation needs the DOM after React has shown or shut the body, so it starts here.
  useLayoutEffect(() => {
    openRef.current = open;
    const dir = pending.current;
    pending.current = null;
    const body = bodyRef.current;
    if (!dir || !body) return;
    body.classList.add("fold-anim");
    const h = dir === "open" ? body.scrollHeight : body.offsetHeight;
    const frames = [
      { height: "0px", opacity: 0 },
      { height: `${h}px`, opacity: 1 },
    ];
    const a = body.animate(dir === "open" ? frames : frames.reverse(), dir === "open" ? OPEN_TIMING : CLOSE_TIMING);
    anim.current = a;
    a.onfinish = () => {
      if (anim.current !== a) return;
      anim.current = null;
      body.classList.remove("fold-anim");
      setClosing(false);
    };
  }, [open]);

  useEffect(() => {
    if (phone) return stopAnim;
  }, [phone, stopAnim]);

  // Charts and self-measuring tables listen for resize; an opened body now has its real width.
  useEffect(() => {
    if (phone && open) window.dispatchEvent(new Event("resize"));
  }, [phone, open]);

  const apply = useCallback(
    (next: boolean) => {
      change(next, false);
      writeFold(kind, id, next);
    },
    [change, kind, id],
  );
  useEffect(() => registry.put(id, { open, apply }), [registry, id, open, apply]);

  useEffect(() => {
    if (!phone) return;
    const reveal = () => {
      if (location.hash.length < 2 || openRef.current) return;
      let target: HTMLElement | null = null;
      try {
        target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      } catch {
        return;
      }
      if (target && sectionRef.current?.contains(target)) change(true, false);
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, [phone, change]);

  const Heading = titleLevel === 3 ? "h3" : "h2";
  const row = headClassName !== undefined || headExtra !== undefined;
  const sub = phone && titleLevel === 3 && !row;
  const bodyId = `${id}-body`;
  const cx = (...names: (string | false | undefined)[]) => names.filter(Boolean).join(" ") || undefined;

  const titleContent = phone ? (
    <button
      type="button"
      className="fold-tg"
      aria-expanded={open}
      aria-controls={bodyId}
      onClick={() => {
        change(!open, true);
        writeFold(kind, id, !open);
      }}
    >
      <span className="fold-tt">{unlink(title)}</span>
      <span className="fold-sum" hidden={!summary || (open && !sub)}>
        {summary}
      </span>
      <Chevron />
    </button>
  ) : (
    title
  );

  const head = row ? (
    <div className={cx(headClassName, phone && "fold-hd")}>
      <Heading className={titleClassName}>{titleContent}</Heading>
      {headExtra}
    </div>
  ) : (
    <Heading className={cx(titleClassName, phone && "fold-hd")}>{titleContent}</Heading>
  );

  return (
    <Tag
      ref={sectionRef}
      className={cx(className, phone && "foldsec", sub && "fold-sub", phone && !open && "is-shut")}
      data-fold={starts}
      data-fold-id={id}
      data-access={access}
    >
      {head}
      {!phone && summary && <span className="fold-sum fold-sum-pre">{summary}</span>}
      <div ref={bodyRef} className="fold-body" id={phone ? bodyId : undefined} hidden={phone && !open && !closing}>
        {children}
      </div>
    </Tag>
  );
}
