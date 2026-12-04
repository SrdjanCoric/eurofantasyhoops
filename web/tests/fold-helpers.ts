import { act } from "@testing-library/react";
import { vi } from "vitest";

type Listener = (ev: { matches: boolean }) => void;

/**
 * jsdom has no matchMedia. This stands in for the two queries the fold uses: the 720px phone line
 * and reduced motion. setWidth() fires "change" the way a browser does on rotation or resize.
 */
export function fakeMedia(start: { width: number; reduce?: boolean }) {
  let width = start.width;
  let reduce = start.reduce ?? false;
  const listeners = new Map<string, Set<Listener>>();
  const matches = (q: string) => {
    const max = q.match(/max-width:\s*(\d+)px/);
    if (max) return width <= Number(max[1]);
    if (q.includes("prefers-reduced-motion")) return reduce;
    return false;
  };
  vi.stubGlobal("matchMedia", (query: string) => {
    const set = listeners.get(query) ?? new Set<Listener>();
    listeners.set(query, set);
    return {
      media: query,
      get matches() {
        return matches(query);
      },
      addEventListener: (_: string, l: Listener) => set.add(l),
      removeEventListener: (_: string, l: Listener) => set.delete(l),
      addListener: (l: Listener) => set.add(l),
      removeListener: (l: Listener) => set.delete(l),
    };
  });
  return {
    setWidth(w: number) {
      width = w;
      act(() => {
        for (const [q, set] of listeners) for (const l of [...set]) l({ matches: matches(q) });
      });
    },
    setReduce(r: boolean) {
      reduce = r;
    },
  };
}

/** A stand-in for Element.animate that records each call and lets a test finish the animation. */
export function fakeAnimate() {
  const calls: { el: Element; frames: Keyframe[]; options: KeyframeAnimationOptions; finish: () => void }[] = [];
  const spy = vi.fn(function (this: Element, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const anim = { onfinish: null as null | (() => void), cancel: vi.fn() };
    calls.push({ el: this, frames, options, finish: () => act(() => anim.onfinish?.()) });
    return anim as unknown as Animation;
  });
  Object.defineProperty(HTMLElement.prototype, "animate", { value: spy, configurable: true, writable: true });
  return {
    calls,
    restore() {
      delete (HTMLElement.prototype as { animate?: unknown }).animate;
    },
  };
}
