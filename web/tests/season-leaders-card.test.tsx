import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import SeasonLeaders from "@/components/SeasonLeaders";
import SeasonLeadersCard from "@/components/SeasonLeadersCard";
import { leadersProps, type LeadersProps } from "@/lib/leaders";
import type { SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

const LABELS = [
  "PIR",
  "Points",
  "Rebounds",
  "Offensive rebounds",
  "Defensive rebounds",
  "Assists",
  "Steals",
  "Blocks",
  "Minutes",
  "Fantasy points",
  "Best game",
  "Threes made",
  "Fouls drawn",
  "Double-doubles",
  "Plus-minus",
];
const KEYS = ["pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "min", "fpt", "best_game", "tpm", "fd", "dd", "pm"];
/** Where Full list goes for each statistic: the table sorted by its column, or the table as it loads. */
const FULL_LIST: Record<string, string> = {
  ...Object.fromEntries(KEYS.slice(0, 10).map((k) => [k, `/?sort=${k}#all-players`])),
  best_game: "/#all-players",
  tpm: "/?sort=m3#all-players",
  fd: "/?sort=fd#all-players",
  dd: "/#all-players",
  pm: "/#all-players",
};

/** The card's props from the sample data; a player's photo_file is served at "/<file>". */
function props(edit?: (data: SiteData) => void): LeadersProps {
  return leadersProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

const nobodyAtFive = (d: SiteData) => {
  for (const key of Object.keys(d.leaders.stats)) d.leaders.stats[key as keyof typeof d.leaders.stats] = [];
};

function renderCard(p: LeadersProps = props(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <SeasonLeadersCard {...p} />
    </FoldPage>,
  );
  const card = () => view.container.querySelector('[data-fold-id="dash-leaders"]') as HTMLElement;
  const picker = () => within(card()).getByRole("combobox", { name: "Statistic" }) as HTMLSelectElement;
  const rows = () => [...card().querySelectorAll<HTMLAnchorElement>(".list a.lr")];
  /** Every row, linked whole or not. */
  const allRows = () => [...card().querySelectorAll<HTMLElement>(".list .lr")];
  const fullList = () => within(card()).getByRole("link", { name: "Full list →" });
  return { ...view, card, picker, rows, allRows, fullList };
}

const rowText = (a: HTMLElement) =>
  [".rk", ".nm", ".mt", ".val"].map((sel) => a.querySelector(sel)?.textContent).join(" | ");

describe("the Season leaders card", () => {
  it("has a picker with the fifteen statistics in order, with Rebounds chosen", () => {
    const { card, picker } = renderCard();
    expect(within(card()).getByRole("heading", { level: 2 })).toHaveTextContent(/^Season leaders$/);
    expect([...picker().options].map((o) => o.textContent)).toEqual(LABELS);
    expect([...picker().options].map((o) => o.value)).toEqual(KEYS);
    expect(picker().value).toBe("reb");
  });

  it("shows five rows of rank, photo, name, club abbreviation and the figure with one decimal, each linked to his page", () => {
    const { rows } = renderCard(props((d) => (d.players.find((p) => p.code === "012796")!.photo_file = "images/players/012796.png")));
    expect(rows()).toHaveLength(5);
    // Valanciunas and Kabengele average exactly the same, so both are first and the next is third.
    expect(rows().map(rowText)).toEqual([
      "1 | Jonas Valanciunas | ZAL | 8.6",
      "1 | Mfiondu Kabengele | DUB | 8.6",
      "3 | Josh Nebo | BAR | 7.7",
      "4 | Aliou Diarra | VIR | 7.3",
      "5 | Walter Tavares | RMB | 6.9",
    ]);
    expect(rows()[1]).toHaveAttribute("href", "/player/mfiondu-kabengele/");
    expect(rows()[1].querySelector("img.av")).toHaveAttribute("src", "/images/players/012796.png");
    expect(rows()[0].querySelector(".av.ph")).toHaveTextContent("JV");
  });

  it("states the games a player needs to be listed, which leaders.json gives", () => {
    expect(renderCard().card().querySelector(".leaders-min")).toHaveTextContent(/^min 5 games$/);
    expect(renderCard(props((d) => (d.leaders.min_games = 1))).card().querySelector(".leaders-min")).toHaveTextContent(/^min 1 game$/);
  });

  it("shows every player level with the fifth, with the shared rank", () => {
    const { rows } = renderCard(props((d) => d.leaders.stats.reb.push({ ...d.leaders.stats.reb[4], player_code: d.leaders.stats.pir[0].player_code })));
    expect(rows().map((a) => a.querySelector(".rk")?.textContent)).toEqual(["1", "1", "3", "4", "5", "5"]);
  });

  it("writes a whole figure with one decimal", () => {
    const { rows } = renderCard(props((d) => (d.leaders.stats.reb[0].value = 9)));
    expect(rows()[0].querySelector(".val")).toHaveTextContent(/^9\.0$/);
  });

  it("swaps the rows when another statistic is chosen, without leaving the page", async () => {
    const user = userEvent.setup();
    const { picker, rows } = renderCard();
    await user.selectOptions(picker(), "Points");
    expect(picker().value).toBe("pts");
    expect(rows().map(rowText)).toEqual([
      "1 | Nadir Hifi | PBB | 20.2",
      "2 | Sasha Vezenkov | OLY | 19.8",
      "3 | Kendrick Nunn | PAO | 18.9",
      "4 | Theo Maledon | RMB | 16.8",
      "5 | TJ Shorts | VBC | 16.7",
    ]);
    await user.selectOptions(picker(), "Fantasy points");
    expect(rows()[0].querySelector(".nm")).toHaveTextContent("Sasha Vezenkov");
    expect(rows()[0].querySelector(".val")).toHaveTextContent("25.1");
  });

  it("links Full list to the all-players table sorted by the chosen statistic", async () => {
    const user = userEvent.setup();
    const { picker, fullList } = renderCard();
    expect(fullList()).toHaveAttribute("href", "/?sort=reb#all-players");
    for (const [label, key] of LABELS.map((l, i) => [l, KEYS[i]])) {
      await user.selectOptions(picker(), label);
      expect(fullList()).toHaveAttribute("href", FULL_LIST[key]);
    }
  });

  it("says nobody has 5 games yet in place of the rows, and keeps the picker and the button", () => {
    const { card, picker, rows, fullList } = renderCard(props(nobodyAtFive));
    expect(rows()).toHaveLength(0);
    expect(card()).toHaveTextContent("No player has played 5 games yet.");
    expect(picker().value).toBe("reb");
    expect(fullList()).toHaveAttribute("href", "/?sort=reb#all-players");
  });

  it("says so for one statistic with nobody listed while the others keep their rows", async () => {
    const user = userEvent.setup();
    const { card, picker, rows } = renderCard(props((d) => (d.leaders.stats.blk = [])));
    await user.selectOptions(picker(), "Blocks");
    expect(rows()).toHaveLength(0);
    expect(card()).toHaveTextContent("No player has played 5 games yet.");
    await user.selectOptions(picker(), "Steals");
    expect(rows()).toHaveLength(5);
  });

  it("shows Best game as his fantasy points with the round and opponent, linked to the match page", async () => {
    const user = userEvent.setup();
    const { picker, allRows, rows } = renderCard();
    await user.selectOptions(picker(), "Best game");
    expect(rows()).toHaveLength(0);
    expect(allRows()).toHaveLength(5);
    expect(allRows().map((r) => [rowText(r), r.querySelector("a.best-at")?.textContent])).toEqual([
      ["1 | Sasha Vezenkov | OLY | 45.1", "R12 @ MTA"],
      ["2 | Elijah Bryant | HTA | 44.0", "R3 vs RMB"],
      ["3 | Nadir Hifi | PBB | 42.9", "R10 @ EFS"],
      ["4 | Theo Maledon | RMB | 40.0", "R3 @ HTA"],
      ["5 | Jonas Valanciunas | ZAL | 39.6", "R11 @ MIL"],
    ]);
    const first = allRows()[0];
    expect(first.querySelector("a.best-at")).toHaveAttribute("href", "/match/E2026-113/");
    expect(within(first).getByRole("link", { name: /Sasha Vezenkov/ })).toHaveAttribute("href", "/player/sasha-vezenkov/");
    expect(first.querySelector("a a")).toBeNull();
  });

  it("refuses a best game against a club that clubs.json does not hold", () => {
    expect(() => props((d) => (d.leaders.stats.best_game[0].opponent = "XXX"))).toThrow(/XXX/);
  });

  it("shows threes made and fouls drawn with one decimal, double-doubles whole and plus-minus with its sign", async () => {
    const user = userEvent.setup();
    const { picker, rows } = renderCard(props((d) => (d.leaders.stats.pm[4].value = -3)));
    await user.selectOptions(picker(), "Threes made");
    // Walker's 3.13 is above Etienne's 3.08, though both show 3.1.
    expect(rows().map(rowText).slice(0, 2)).toEqual(["1 | Lonnie Walker IV | BJK | 3.1", "2 | Tyson Etienne | PBB | 3.1"]);
    await user.selectOptions(picker(), "Fouls drawn");
    expect(rows().map(rowText)[0]).toBe("1 | Nadir Hifi | PBB | 7.7");
    await user.selectOptions(picker(), "Double-doubles");
    expect(rows().map((r) => [r.querySelector(".rk")?.textContent, r.querySelector(".val")?.textContent])).toEqual([
      ["1", "4"], ["2", "3"], ["2", "3"], ["2", "3"], ["2", "3"],
    ]);
    await user.selectOptions(picker(), "Plus-minus");
    expect(rows().map((r) => r.querySelector(".val")?.textContent)).toEqual(["+12.8", "+12.1", "+9.2", "+8.8", "\u22123.0"]);
    expect(rows()[0]).toHaveAttribute("href", "/player/dwight-powell/");
  });

  it.each(["Best game", "Threes made", "Fouls drawn", "Double-doubles", "Plus-minus"])(
    "says no player qualifies yet when %s lists nobody, in the card and in the phone summary",
    async (label) => {
      const key = KEYS[LABELS.indexOf(label)] as keyof SiteData["leaders"]["stats"];
      const p = props((d) => (d.leaders.stats[key] = []));
      expect(p.stats.find((s) => s.key === key)!.summary).toBe(`${label} · no player qualifies yet`);
      const user = userEvent.setup();
      const { card, picker, allRows } = renderCard(p);
      await user.selectOptions(picker(), label);
      expect(allRows()).toHaveLength(0);
      expect(card()).toHaveTextContent("No player qualifies yet.");
      expect(card()).not.toHaveTextContent("No player has played 5 games yet.");
    },
  );

  it("refuses a leader who is not in players.json", () => {
    expect(() => props((d) => (d.leaders.stats.reb[0].player_code = "999999"))).toThrow(/999999/);
  });
});

describe("the Season leaders card on a phone", () => {
  it("is a collapsible section that starts closed with the statistic, the first surname and his figure as its summary", () => {
    const { card } = renderCard(props(), 390);
    expect(card()).toHaveAttribute("data-fold", "closed");
    expect(card()).toHaveClass("is-shut");
    expect(card().querySelector(".fold-body")).not.toBeVisible();
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Rebounds · Valanciunas 8\.6$/);
  });

  it("follows the picker in its summary", async () => {
    const user = userEvent.setup();
    const { card, picker } = renderCard(props(), 390);
    await user.click(within(card()).getByRole("button", { name: /Season leaders/ }));
    await user.selectOptions(picker(), "Assists");
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Assists · Shorts 5\.9$/);
  });

  it("says nobody has 5 games yet in the summary when nobody is listed", () => {
    const { card } = renderCard(props(nobodyAtFive), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^Rebounds · no player has 5 games yet$/);
  });

  it("opens when its title is pressed and remembers the choice", async () => {
    const user = userEvent.setup();
    const { card } = renderCard(props(), 390);
    await user.click(within(card()).getByRole("button", { name: /Season leaders/ }));
    expect(card()).not.toHaveClass("is-shut");
    expect(localStorage.getItem("efh-fold:dashboard:dash-leaders")).toBe("1");
  });
});

describe("the Season leaders card in the built page", () => {
  const html = renderToStaticMarkup(
    <FoldPage kind="dashboard">
      <SeasonLeaders />
    </FoldPage>,
  );
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("contains five rows for Rebounds and a Full list link ending in #all-players", () => {
    const card = doc.querySelector('[data-fold-id="dash-leaders"]')!;
    expect(card.querySelectorAll(".list a.lr")).toHaveLength(5);
    expect(card.querySelector(".list a.lr .nm")?.textContent).toBe("Jonas Valanciunas");
    expect(card.querySelector(".leaders-more a.backlink")?.getAttribute("href")).toMatch(/#all-players$/);
  });

  it("marks the card as a collapsible section that starts closed", () => {
    expect(html).toMatch(/<section[^>]*data-fold="closed"[^>]*data-fold-id="dash-leaders"/);
  });

  it("builds the summary line from the sample data", () => {
    expect(props().stats.find((s) => s.key === "reb")!.summary).toBe("Rebounds · Valanciunas 8.6");
  });
});
