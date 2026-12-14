import { useSyncExternalStore } from "react";

/** The kind of page, not the single page: one choice covers every player's page, every club's, … */
export type PageKind =
  | "dashboard"
  | "player"
  | "club"
  | "match"
  | "round"
  | "injuries"
  | "compare"
  | "projections"
  | "prices";

export const PHONE_QUERY = "(max-width:720px)";
const CALM_QUERY = "(prefers-reduced-motion: reduce)";

export const foldKey = (kind: PageKind, id: string) => `efh-fold:${kind}:${id}`;

/** The visitor's stored choice for a section, or null when nothing is stored or storage is blocked. */
export function readFold(kind: PageKind, id: string): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const v = window.localStorage.getItem(foldKey(kind, id));
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
}

export function writeFold(kind: PageKind, id: string, open: boolean) {
  try {
    window.localStorage.setItem(foldKey(kind, id), open ? "1" : "0");
  } catch {
    // No storage: the choice holds for this visit only.
  }
}

export function reducedMotion(): boolean {
  return typeof window.matchMedia !== "function" || window.matchMedia(CALM_QUERY).matches;
}

function subscribePhone(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const mq = window.matchMedia(PHONE_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** True at 720px and narrower right now, for code that runs before usePhone has caught up with the screen. */
export function isPhoneNow(): boolean {
  return typeof window.matchMedia === "function" && window.matchMedia(PHONE_QUERY).matches;
}

/** True at 720px and narrower. Always false in the built HTML, so it carries the desktop markup. */
export function usePhone(): boolean {
  return useSyncExternalStore(
    subscribePhone,
    isPhoneNow,
    () => false,
  );
}

export type FoldAllLabel = "Expand all" | "Collapse all" | null;

type Entry = { open: boolean; apply: (open: boolean) => void };

/** The sections of one page, so the page button can read and set them all. */
export class FoldRegistry {
  private entries = new Map<string, Entry>();
  private listeners = new Set<() => void>();

  put(id: string, entry: Entry): () => void {
    this.entries.set(id, entry);
    this.notify();
    return () => {
      if (this.entries.get(id) === entry) this.entries.delete(id);
      this.notify();
    };
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  label = (): FoldAllLabel => {
    if (this.entries.size === 0) return null;
    return [...this.entries.values()].some((e) => !e.open) ? "Expand all" : "Collapse all";
  };

  /** Opens the section `id` when it is shut, as a link to something inside it does. */
  open(id: string) {
    const entry = this.entries.get(id);
    if (entry && !entry.open) entry.apply(true);
  }

  setAll(open: boolean) {
    for (const e of [...this.entries.values()]) e.apply(open);
  }

  private notify() {
    for (const l of [...this.listeners]) l();
  }
}
