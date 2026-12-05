import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SiteData } from "@/lib/site-data";
import { builtMatch, FINAL, matchProps, renderMatch, SCHEDULED, text } from "./match-helpers";

// Olympiacos v ASVEL tips off at 19:15 UTC on 4 December 2026 in the sample, its hour confirmed.
const TIPOFF = "2026-12-04T19:15:00Z";
const BEFORE_TEXT = "This game has not been played yet. The score and box scores appear here after it ends and the data arrives.";
const PROGRESS_TEXT =
  "This game has started or has just ended. There are no live scores here. The final score and box scores appear after the next data update.";

const at = (iso: string, offsetMs = 0) => vi.setSystemTime(new Date(Date.parse(iso) + offsetMs));
const cards = (root: Document | HTMLElement) => [...root.querySelectorAll("#tab-overview > section")].map((s) => s.getAttribute("data-fold-id"));
const first = (root: Document | HTMLElement) => root.querySelector('[data-fold-id="mt-before"]') as HTMLElement;
const scheduled = (edit: (d: SiteData) => void) => matchProps(SCHEDULED, edit);

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ toFake: ["Date"] });
});
afterEach(() => vi.useRealTimers());

describe("which view the Overview shows", () => {
  it("shows the before view of a scheduled game before its tip-off", () => {
    at(TIPOFF, -1000);
    const { container } = renderMatch();
    expect(text(first(container).querySelector("h2"))).toBe("Before the game");
    expect(text(first(container).querySelector("p"))).toBe(BEFORE_TEXT);
  });

  it("shows the in-progress note from the tip-off on, keeping VS, the other cards and the Fantasy tab", () => {
    for (const offset of [0, 3 * 3600 * 1000, 30 * 24 * 3600 * 1000]) {
      at(TIPOFF, offset);
      const { container, head, unmount } = renderMatch();
      // "Difficulty and win chance" is hidden with the predictions.
      expect(cards(container)).toEqual(["mt-before", "mt-absences"]);
      expect(text(first(container).querySelector("h2"))).toBe("Game in progress");
      expect(text(first(container).querySelector("p"))).toBe(PROGRESS_TEXT);
      expect(container.textContent).not.toContain("has not been played yet");
      expect(head().querySelector(".vs")!.textContent).toBe("VS");
      expect(head().querySelector(".score")).toBeNull();
      expect(head().querySelector(".fin")).toBeNull();
      expect(container.querySelector("#tab-fantasy")).not.toBeNull();
      unmount();
    }
  });

  it("keeps the before view after the date when the tip-off hour is not confirmed, or there is no date", () => {
    at(TIPOFF, 24 * 3600 * 1000);
    const unconfirmed = renderMatch(scheduled((d) => (d.matches.matches[SCHEDULED].hour_confirmed = false)));
    expect(text(first(unconfirmed.container).querySelector("h2"))).toBe("Before the game");
    unconfirmed.unmount();
    const undated = renderMatch(scheduled((d) => (d.games.find((g) => g.id === SCHEDULED)!.date = null)));
    expect(text(first(undated.container).querySelector("h2"))).toBe("Before the game");
  });

  it("builds the before view into the page whatever the clock, since only the visitor's clock can tell", () => {
    at(TIPOFF, 3600 * 1000);
    const doc = builtMatch();
    expect(text(first(doc).querySelector("h2"))).toBe("Before the game");
    expect(text(first(doc).querySelector("p"))).toBe(BEFORE_TEXT);
  });

  it("shows the after view of a final game whatever the clock, built and loaded", () => {
    at("2026-12-01T00:00:00Z");
    const after = ["mt-final", "mt-box-vir", "mt-box-par"];
    const doc = builtMatch(matchProps(FINAL));
    expect(cards(doc)).toEqual(after);
    expect(doc.body.textContent).not.toContain("has not been played yet");
    expect(doc.body.textContent).not.toContain("Game in progress");
    const { container } = renderMatch(matchProps(FINAL));
    expect(cards(container)).toEqual(after);
  });
});

describe("the in-progress card on a phone", () => {
  it("takes the place, id and start state of Before the game, with its own summary line", () => {
    at(TIPOFF, 60 * 1000);
    const { section } = renderMatch(matchProps(), 400);
    const card = section("mt-before")!;
    expect(card.getAttribute("data-fold")).toBe("open");
    expect(card.classList.contains("is-shut")).toBe(false);
    expect(card.querySelector(".fold-tt")!.textContent).toBe("Game in progress");
    expect(card.querySelector(".fold-sum")!.textContent).toBe("Game in progress");
  });
});
