import { fireEvent, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import RoundPreviewRoute from "@/app/(site)/round-preview/page";
import { foldKey } from "@/lib/fold";
import { noRound, props, renderPage } from "./round-preview-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

// The visitor's own time zone for this file: far from Central Europe, so the two cannot agree.
const before = process.env.TZ;
beforeAll(() => {
  process.env.TZ = "Asia/Tokyo";
});
afterAll(() => {
  process.env.TZ = before;
});

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const key = (container: ParentNode) => container.querySelector('[data-fold-id="pv-key"]') as HTMLElement | null;
/** Each key-game row as [href, home, away, tip-off, second line]. */
const rows = (section: HTMLElement) =>
  [...section.querySelectorAll<HTMLAnchorElement>("a.gm")].map((a) => [
    a.getAttribute("href"),
    ...[...a.querySelectorAll(".side .nm")].map((el) => el.textContent),
    ...[...a.querySelectorAll(".mid > *")].map((el) => el.textContent),
  ]);

describe("the card 'Key games'", () => {
  it("has its heading, its line, and one row per key game with the reason and the margin's size", () => {
    const { container } = renderPage();
    const section = key(container)!;
    expect(section.querySelector("h2")).toHaveTextContent(/^Key games$/);
    expect(section.querySelector("p")).toHaveTextContent(
      /^First the games where both teams are in the top eight, then the closest games by expected margin\. Three at most\.$/,
    );
    expect(rows(section)).toEqual([
      ["/match/E2026-154/", "Paris", "Real Madrid", "Fri 11 Dec 2026, 04:45", "Both teams in the top eight · expected margin 0.0 points"],
      ["/match/E2026-160/", "Panathinaikos", "Olympiacos", "Sat 12 Dec 2026, 04:15", "Both teams in the top eight · expected margin 1.5 points"],
      ["/match/E2026-159/", "Partizan", "Barcelona", "Sat 12 Dec 2026, 04:45", "Expected margin 4.4 points"],
    ]);
  });

  it("shows tip-offs in Central European time in the built page", () => {
    const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    expect([...doc.querySelectorAll('[data-fold-id="pv-key"] a.gm .mid > span')].map((el) => el.textContent)).toEqual([
      "Thu 10 Dec 2026, 20:45",
      "Fri 11 Dec 2026, 20:15",
      "Fri 11 Dec 2026, 20:45",
    ]);
  });

  it("is not shown when no game qualifies", () => {
    const { container } = renderPage(props((d) => (d.roundPreview.key_games = [])));
    expect(key(container)).toBeNull();
    expect(container).not.toHaveTextContent(/Key games/);
  });
});

describe("the page order", () => {
  it("is title, games, difficulty, For players, Absences, Key games", () => {
    const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    const main = doc.querySelector("main")!;
    expect([...main.querySelectorAll(":scope > .card")].map((c) => c.querySelector("h1, h2")!.textContent)).toEqual([
      "Round preview: Round 16",
      "Games of the round",
      "Opponent difficulty by team",
      "For players",
      "Absences",
      "Key games",
    ]);
  });

  it("shows none of the three cards with no preview round", () => {
    const { container } = renderPage(props(noRound));
    expect(container.querySelectorAll(".card")).toHaveLength(1);
    expect(container).not.toHaveTextContent(/For players|Absences|Key games/);
  });
});

describe("Key games on a phone", () => {
  it("starts closed in the built page with the games as '<home>–<away>' joined by ' · '", () => {
    const doc = parse(renderToStaticMarkup(<RoundPreviewRoute />));
    const section = doc.querySelector('[data-fold-id="pv-key"]')!;
    expect(section.getAttribute("data-fold")).toBe("closed");
    expect(section.querySelector(".fold-sum")!.textContent).toBe("Paris–Real Madrid · Panathinaikos–Olympiacos · Partizan–Barcelona");
  });

  it("is closed with its summary line and remembers the visitor's choice", () => {
    const first = renderPage(props(), 390);
    const button = within(key(first.container)!).getByRole("button", { name: /Key games/ });
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(key(first.container)!.querySelector(".fold-sum")).toHaveTextContent(/^Paris–Real Madrid · Panathinaikos–Olympiacos · Partizan–Barcelona$/);
    fireEvent.click(button);
    expect(localStorage.getItem(foldKey("round", "pv-key"))).toBe("1");
    first.unmount();
    const again = renderPage(props(), 390);
    expect(within(key(again.container)!).getByRole("button", { name: /Key games/ })).toHaveAttribute("aria-expanded", "true");
  });
});
