import { readFileSync } from "node:fs";
import path from "node:path";
import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import { RoundInNumbers, RoundStack } from "@/components/RoundCards";
import { PlayerOfRoundCard, RoundInNumbersCard, SeasonBestCard } from "@/components/RoundCardViews";
import { roundCardsProps, type RoundCardsProps } from "@/lib/round-cards";
import type { SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData, text } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

/** The cards' props from the sample data; a player's photo_file is served at "/<file>". */
function props(edit?: (data: SiteData) => void): RoundCardsProps {
  return roundCardsProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

const noRound = (d: SiteData) => {
  d.roundCards = { round: null, player_of_round: null, top: [], surprise: null, season_best: null };
};

function renderCards(p: RoundCardsProps = props(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <div className="grid topgrid">
        <div className="stack s3">
          <PlayerOfRoundCard {...p} />
          <SeasonBestCard {...p} />
        </div>
        <RoundInNumbersCard {...p} />
      </div>
    </FoldPage>,
  );
  const { container } = view;
  const hero = () => container.querySelector(".hero") as HTMLElement;
  const best = () => container.querySelector(".season-best") as HTMLElement;
  const round = () => container.querySelector('[data-fold-id="dash-round"]') as HTMLElement;
  return { ...view, hero, best, round };
}

describe("the Player of the round card", () => {
  it("shows the round, photo, name, club short name and position letter, and the PIR, linked to his page", () => {
    const { hero } = renderCards();
    expect(hero().tagName).toBe("A");
    expect(hero()).toHaveAttribute("href", "/player/moses-wright/");
    expect(text(hero().querySelector("h2")!)).toBe("Player of the round R14");
    expect(hero().querySelector(".nm")).toHaveTextContent(/^Moses Wright$/);
    expect(hero().querySelector(".sub")).toHaveTextContent(/^Milan · C$/);
    expect(text(hero().querySelector(".big")!)).toBe("35PIR");
    expect(hero().querySelector(".big small")).toHaveTextContent(/^PIR$/);
    expect(hero().querySelector(".av.sq")).not.toBeNull();
  });

  it("shows the photo when the data names one", () => {
    const { hero } = renderCards(props((d) => (d.players.find((p) => p.code === "012878")!.photo_file = "images/players/012878.png")));
    expect(hero().querySelector("img.av.sq")).toHaveAttribute("src", "/images/players/012878.png");
  });

  it("leaves the position letter and its dot out when the position is unknown", () => {
    const { hero } = renderCards(props((d) => (d.players.find((p) => p.code === "012878")!.position = null)));
    expect(hero().querySelector(".sub")).toHaveTextContent(/^Milan$/);
  });

  it("keeps its heading without a round number and says no round has been played before the first", () => {
    const { hero } = renderCards(props(noRound));
    expect(hero().tagName).not.toBe("A");
    expect(text(hero().querySelector("h2")!)).toBe("Player of the round");
    expect(hero()).toHaveTextContent("No round has been played yet.");
    expect(hero().querySelector(".av")).toBeNull();
  });
});

describe("the Highest PIR this season card", () => {
  it("shows the per-game label, photo, name, club and position, and the PIR with one decimal, linked to his page", () => {
    const { best } = renderCards(props((d) => (d.roundCards.season_best!.pir_avg = 24)));
    expect(best().tagName).toBe("A");
    expect(best()).toHaveAttribute("href", "/player/sasha-vezenkov/");
    expect(best().querySelector("h2")).toHaveTextContent(/^Highest PIR this season$/);
    expect(best().querySelector(".cs")).toHaveTextContent(/^per game · min 8 games$/);
    expect(best().querySelector(".h2")).toHaveTextContent(/^Sasha Vezenkov$/);
    expect(best().querySelector(".small")).toHaveTextContent(/^Olympiacos · F$/);
    expect(text(best().querySelector(".bignum")!)).toBe("24.0PIR");
    expect(best().querySelector(".av.sq")).not.toBeNull();
  });

  it("says no player has played 8 games yet when nobody qualifies", () => {
    const { best } = renderCards(props((d) => (d.roundCards.season_best = null)));
    expect(best().tagName).not.toBe("A");
    expect(best().querySelector("h2")).toHaveTextContent(/^Highest PIR this season$/);
    expect(best()).toHaveTextContent("No player has played 8 games yet.");
    expect(best().querySelector(".bignum")).toBeNull();
  });
});

describe("the Round in numbers card", () => {
  it("shows the round and the top-five label in its heading", () => {
    const { round } = renderCards();
    expect(text(round().querySelector("h2")!)).toBe("Round in numbers R14");
    expect(round().querySelector(".cs")).toHaveTextContent(/^top five by PIR$/);
  });

  it("shows the surprise first: name, club abbreviation, margin above his average in the up colour, and his PIR", () => {
    const { round } = renderCards(props((d) => (d.roundCards.surprise!.delta = 24)));
    const surprise = round().querySelector(".surprise") as HTMLElement;
    expect(surprise.querySelector(".av.sq")).not.toBeNull();
    expect(surprise.querySelector(".h2")).toHaveTextContent(/^Cory Joseph$/);
    expect(surprise.querySelector(".muted")).toHaveTextContent(/^Surprise of the round · OLY$/);
    const margin = surprise.querySelector(".up-t")!;
    expect(margin).toHaveTextContent(/^\+24\.0 above his average$/);
    expect(surprise.querySelector(".surprise-min")).toHaveTextContent(/^min 5 games$/);
    expect(text(surprise.querySelector(".bignum")!)).toBe("31PIR");
    expect(round().querySelector(".fold-body")!.firstElementChild).toBe(surprise);
  });

  it("lists the five rows with rank, photo, name, points, rebounds and assists, and PIR, each linked to the player's page", () => {
    const { round } = renderCards();
    const rows = [...round().querySelectorAll<HTMLAnchorElement>(".list a.lr")];
    expect(rows).toHaveLength(5);
    expect(rows.map((r) => r.getAttribute("href"))).toEqual([
      "/player/moses-wright/",
      "/player/cory-joseph/",
      "/player/shavon-shields/",
      "/player/lonnie-walker-iv/",
      "/player/evan-fournier/",
    ]);
    // Shields and Walker both have 28 PIR, so they share 3rd and Fournier is 5th.
    expect(rows.map((r) => r.querySelector(".rk")!.textContent)).toEqual(["1", "2", "3", "3", "5"]);
    expect(rows.map((r) => r.querySelector(".nm")!.textContent)).toEqual([
      "Moses Wright", "Cory Joseph", "Shavon Shields", "Lonnie Walker IV", "Evan Fournier",
    ]);
    expect(rows[0].querySelector(".val.mt")).toHaveTextContent(/^29 PTS · 8 REB · 2 AST$/);
    expect(rows[4].querySelector(".val.mt")).toHaveTextContent(/^23 PTS · 1 REB · 11 AST$/);
    expect(rows.map((r) => r.querySelector(".val.big")!.textContent)).toEqual(["35", "31", "28", "28", "27"]);
    expect(rows.every((r) => r.querySelector(".av") !== null)).toBe(true);
  });

  it("shows fewer rows when fewer played", () => {
    const { round } = renderCards(props((d) => (d.roundCards.top = d.roundCards.top.slice(0, 2))));
    expect(round().querySelectorAll(".list a.lr")).toHaveLength(2);
  });

  it("leaves the surprise out when there is none", () => {
    const { round } = renderCards(props((d) => (d.roundCards.surprise = null)));
    expect(round().querySelector(".surprise")).toBeNull();
    expect(round()).not.toHaveTextContent("Surprise of the round");
    expect(round().querySelectorAll(".list a.lr")).toHaveLength(5);
  });

  it("keeps its heading without a round number and says no round has been played before the first", () => {
    const { round } = renderCards(props(noRound));
    expect(text(round().querySelector("h2")!)).toBe("Round in numbers");
    expect(round()).toHaveTextContent("No round has been played yet.");
    expect(round().querySelector(".list")).toBeNull();
    expect(round().querySelector(".surprise")).toBeNull();
  });

  it("cuts long names with an ellipsis rather than pushing the number off the card", () => {
    const { round, hero, best } = renderCards();
    for (const name of [hero().querySelector(".nm"), best().querySelector(".h2"), round().querySelector(".surprise .h2")]) {
      expect(name).toHaveClass("cut");
    }
    expect(round().querySelector(".list a.lr .nm")).not.toBeNull();
  });
});

describe("the Round in numbers card on a phone", () => {
  it("is a collapsible section that starts closed with the top player and the surprise as its summary", () => {
    const { round } = renderCards(props(), 390);
    expect(round()).toHaveAttribute("data-fold", "closed");
    expect(round()).toHaveClass("is-shut");
    expect(round().querySelector(".fold-body")).not.toBeVisible();
    expect(round().querySelector(".fold-sum")).toHaveTextContent(/^Wright 35 PIR · surprise: Joseph 31$/);
  });

  it("uses only the top player when there is no surprise", () => {
    const { round } = renderCards(props((d) => (d.roundCards.surprise = null)), 390);
    expect(round().querySelector(".fold-sum")).toHaveTextContent(/^Wright 35 PIR$/);
  });

  it("says no round has been played before the first", () => {
    const { round } = renderCards(props(noRound), 390);
    expect(round().querySelector(".fold-sum")).toHaveTextContent(/^No round has been played yet\.$/);
  });

  it("opens when its title is pressed and remembers the choice", async () => {
    const user = userEvent.setup();
    const { round } = renderCards(props(), 390);
    await user.click(within(round()).getByRole("button", { name: /Round in numbers/ }));
    expect(round()).not.toHaveClass("is-shut");
    expect(localStorage.getItem("efh-fold:dashboard:dash-round")).toBe("1");
  });

  it("leaves the other two cards as plain cards, not collapsible", () => {
    const { hero, best } = renderCards(props(), 390);
    expect(hero()).not.toHaveAttribute("data-fold");
    expect(best()).not.toHaveAttribute("data-fold");
  });
});

describe("the round cards in the built page", () => {
  const html = renderToStaticMarkup(
    <FoldPage kind="dashboard">
      <RoundStack />
      <RoundInNumbers />
    </FoldPage>,
  );
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("contains the three cards with the players named in the sample round-cards.json", () => {
    expect(doc.querySelector(".stack.s3 > a.hero")?.getAttribute("href")).toBe("/player/moses-wright/");
    expect(doc.querySelector(".stack.s3 > a.season-best")?.getAttribute("href")).toBe("/player/sasha-vezenkov/");
    const round = doc.querySelector('[data-fold-id="dash-round"]')!;
    expect(round.querySelectorAll(".list a.lr")).toHaveLength(5);
    expect(round.querySelector(".surprise .h2")?.textContent).toBe("Cory Joseph");
  });

  it("marks Round in numbers as a collapsible section that starts closed", () => {
    expect(html).toMatch(/<section[^>]*data-fold="closed"[^>]*data-fold-id="dash-round"/);
  });

  it("builds the summary line from the sample data", () => {
    expect(props().summary).toBe("Wright 35 PIR · surprise: Joseph 31");
  });
});

describe("the Round in numbers list on a narrow card", () => {
  it("wraps a player's name beside his stat line instead of cutting it", () => {
    const { container } = render(
      <FoldPage kind="dashboard">
        <RoundInNumbersCard {...props()} />
      </FoldPage>,
    );
    expect(container.querySelector('[data-fold-id="dash-round"] .lr .nm')).not.toBeNull();
    const css = readFileSync(path.resolve("app", "site.css"), "utf8");
    expect(css).toContain('[data-fold-id="dash-round"] .lr .nm{white-space:normal;overflow-wrap:anywhere;');
  });
});
