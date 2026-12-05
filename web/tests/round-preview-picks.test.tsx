import { fireEvent, within } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import RoundPreviewPage from "@/components/RoundPreviewPage";
import { foldKey } from "@/lib/fold";
import { PICKS_LOCK, props, renderPage } from "./round-preview-helpers";
import type { SampleData } from "./standings-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const LISTS = ["pv-pick-difficulty", "pv-pick-defence", "pv-pick-value"];

function forPlayers(container: HTMLElement): HTMLElement {
  const heading = [...container.querySelectorAll("h2")].find((h) => h.textContent === "For players")!;
  return heading.closest("section") as HTMLElement;
}

const list = (container: HTMLElement, id: string) => container.querySelector(`[data-fold-id="${id}"]`) as HTMLElement;

/** Each row as [href, crest class, name, meta line, value texts]. */
function rows(section: HTMLElement) {
  return [...section.querySelectorAll<HTMLAnchorElement>("a.lr.pk")].map((a) => [
    a.getAttribute("href"),
    a.querySelector(".crest")!.textContent,
    a.querySelector(".who2 .nm")!.textContent,
    a.querySelector(".who2 .mt")!.textContent,
    [...a.querySelectorAll(".fdr, .pv > *")].map((el) => el.textContent),
  ]);
}

describe("the card 'For players'", () => {
  it("has its heading, the Login tag beside it, and the three lists with their headings and explanations", () => {
    const { container } = renderPage();
    const card = forPlayers(container);
    expect(card).toHaveClass("card");
    expect([...card.querySelector(".ch")!.children].map((el) => [el.tagName, el.textContent])).toEqual([
      ["H2", "For players"],
      ["SPAN", "Login"],
    ]);
    expect(card.hasAttribute("data-fold-id")).toBe(false);
    expect([...card.querySelectorAll(".picks > *")].map((el) => [el.getAttribute("data-fold-id"), el.querySelector("h3")!.textContent, el.querySelector("p")!.textContent])).toEqual([
      ["pv-pick-difficulty", "Best player difficulty", "How hard the game is for this player: the opponent by stat category, plus home or away (1 is easiest)."],
      ["pv-pick-defence", "Softest defence vs position", "Fantasy points the opponent allows to the position. Rank 1 is the weakest defence."],
      ["pv-pick-value", "Value for credits", "Fantasy points over the last 5 games per credit, only in games no harder than average."],
    ]);
  });

  it("lists best player difficulty with the level as a circle and the gap to his average in green", () => {
    const { container } = renderPage();
    const section = list(container, "pv-pick-difficulty");
    expect(rows(section)).toEqual([
      ["/player/elijah-bryant/", "HT", "Elijah Bryant", "G · vs ASVEL", ["1", "+12%", "vs average"]],
      ["/player/dan-oturu/", "HT", "Dan Oturu", "C · vs ASVEL", ["1", "+12%", "vs average"]],
      ["/player/vasilije-micic/", "HT", "Vasilije Micic", "G · vs ASVEL", ["1", "+12%", "vs average"]],
    ]);
    const first = section.querySelector("a.pk")!;
    expect(first.querySelector(".fdr.round.f1")).toHaveTextContent("1");
    expect(first.querySelector(".pv b")).toHaveClass("up-t");
    expect(first.querySelector(".pv small")).toHaveTextContent("vs average");
  });

  it("shows a gap below 0 in red with its minus sign, an away game with '@', and the crest picture when there is one", () => {
    const { container } = renderPage(
      props((d) => {
        Object.assign(d.roundPicks.difficulty[0], { pct: -4, level: 4, home: false, opponent: "BAR" });
        d.clubs.find((c) => c.code === "HTA")!.crest_file = "images/clubs/hta.png";
      }),
    );
    const first = list(container, "pv-pick-difficulty").querySelector("a.pk")!;
    expect(first.querySelector(".pv b")).toHaveTextContent(/^-4%$/);
    expect(first.querySelector(".pv b")).toHaveClass("dn-t");
    expect(first.querySelector(".fdr.round.f4")).toHaveTextContent("4");
    expect(first.querySelector(".who2 .mt")).toHaveTextContent(/^G · @ Barcelona$/);
    expect(first.querySelector("img.crest")).toHaveAttribute("src", "/images/clubs/hta.png");
  });

  it("lists the softest defence with the points allowed to his position and the opponent's rank of 20", () => {
    const { container } = renderPage();
    expect(rows(list(container, "pv-pick-defence"))).toEqual([
      ["/player/moses-wright/", "MI", "Moses Wright", "C · vs Bayern", ["28.1", "#1 of 20"]],
      ["/player/zach-leday/", "HT", "Zach Leday", "F · vs ASVEL", ["43.3", "#1 of 20"]],
      ["/player/devon-hall/", "MI", "Devon Hall", "G · vs Bayern", ["53.4", "#1 of 20"]],
    ]);
  });

  it("lists value for credits with two decimals and the price as '<price> cr' with one decimal", () => {
    const { container } = renderPage();
    expect(rows(list(container, "pv-pick-value"))).toEqual([
      ["/player/marius-grigonis/", "ZA", "Marius Grigonis", "F · vs Baskonia", ["1.82", "8.0 cr"]],
      ["/player/aliou-diarra/", "VI", "Aliou Diarra", "C · vs Maccabi", ["1.77", "12.9 cr"]],
      ["/player/ousmane-diop/", "MI", "Ousmane Diop", "C · vs Bayern", ["1.69", "5.2 cr"]],
    ]);
  });

  it("shows the players a list has, and 'No picks for this round yet.' for a list with none", () => {
    const { container } = renderPage(
      props((d) => {
        d.roundPicks.difficulty = d.roundPicks.difficulty.slice(0, 1);
        d.roundPicks.value = [];
      }),
    );
    expect(list(container, "pv-pick-difficulty").querySelectorAll("a.pk")).toHaveLength(1);
    const empty = list(container, "pv-pick-value");
    expect(empty.querySelector("a.pk")).toBeNull();
    expect(empty.querySelector(".fold-body")).toHaveTextContent(/^Fantasy points over .*No picks for this round yet\.$/);
  });
});

describe("the pick lists on a phone", () => {
  it("are collapsible sections that start closed before any script runs, with summary lines", () => {
    const doc = parse(
      renderToStaticMarkup(
        <FoldPage kind="round" foldAll>
          <RoundPreviewPage {...props()} picksLock={PICKS_LOCK} />
        </FoldPage>,
      ),
    );
    expect(LISTS.map((id) => doc.querySelector(`[data-fold-id="${id}"]`)?.getAttribute("data-fold"))).toEqual(["closed", "closed", "closed"]);
    expect(LISTS.map((id) => doc.querySelector(`[data-fold-id="${id}"] .fold-sum`)?.textContent)).toEqual(["Bryant 1", "Wright 28.1", "Grigonis 1.82"]);
    expect(doc.querySelectorAll(".picks a.pk")).toHaveLength(9);
  });

  it("start closed with the first pick's surname and value, or 'No picks yet'", () => {
    const { container } = renderPage(props((d: SampleData) => (d.roundPicks.defence = [])), 390);
    for (const id of LISTS) {
      expect(within(list(container, id)).getByRole("button")).toHaveAttribute("aria-expanded", "false");
    }
    expect(LISTS.map((id) => list(container, id).querySelector(".fold-sum")!.textContent)).toEqual(["Bryant 1", "No picks yet", "Grigonis 1.82"]);
  });

  it("remember the visitor's choice and answer to 'Expand all'", () => {
    const first = renderPage(props(), 390);
    fireEvent.click(within(list(first.container, "pv-pick-value")).getByRole("button", { name: /Value for credits/ }));
    expect(localStorage.getItem(foldKey("round", "pv-pick-value"))).toBe("1");
    first.unmount();
    const again = renderPage(props(), 390);
    expect(within(list(again.container, "pv-pick-value")).getByRole("button")).toHaveAttribute("aria-expanded", "true");
    expect(within(list(again.container, "pv-pick-defence")).getByRole("button")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(within(again.container).getByRole("button", { name: /^Expand all$/ }));
    for (const id of LISTS) expect(list(again.container, id)).not.toHaveClass("is-shut");
  });
});
