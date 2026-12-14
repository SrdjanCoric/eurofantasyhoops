import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import FoldPage from "@/components/FoldPage";
import PlayerMinutes from "@/components/PlayerMinutes";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import { minutesCardProps, type MinutesTrendBlock } from "@/lib/player-cards";
import { playerPageProps, readPlayerFile } from "@/lib/player-page";
import type { GameRow } from "@/lib/player-season";
import { fakeMedia } from "./fold-helpers";
import { playerLocks } from "./member-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

const MINUTES: MinutesTrendBlock = { last5: 26.07, season: 24, started_pct: 80, plus_minus: 1, trend: 2.07 };
const NO_MINUTES: MinutesTrendBlock = { last5: null, season: null, started_pct: null, plus_minus: null, trend: null };

type Row = Pick<GameRow, "round" | "home" | "abbreviation" | "started"> & { minutes: number | null };
const game = (round: number, abbreviation: string, home: boolean, minutes: number | null, started = true): Row => ({ round, abbreviation, home, minutes, started });

/** Six games, newest first: the first five are the ones behind "Min · last 5". */
const GAMES: Row[] = [
  game(15, "HTA", false, 24.7),
  game(14, "ASV", false, 30.73),
  game(13, "ULK", true, 28.77, false),
  game(12, "RED", true, 25.87),
  game(11, "ZAL", true, 20.27),
  game(10, "PAM", true, 19.07),
];

const rows = (panel: Element) =>
  [...panel.querySelectorAll("tbody tr")].map((r) => [r.querySelector("th")!.textContent, ...[...r.querySelectorAll("td")].map((td) => td.textContent)]);

function card(props: Parameters<typeof PlayerMinutes>[0]) {
  const view = render(
    <FoldPage kind="player">
      <PlayerMinutes {...props} />
    </FoldPage>,
  );
  const section = view.container.querySelector("section")!;
  return { section, button: () => section.querySelector<HTMLButtonElement>("button.tile"), panel: () => section.querySelector<HTMLElement>(".behind") };
}

describe("the games behind Min · last 5", () => {
  it("are his five newest games: round, vs or at the club's short name, minutes to one decimal, a bar out of 40 and a bench tag", () => {
    const last = minutesCardProps(MINUTES, GAMES).last!;
    expect(last.games).toEqual([
      { round: "R15", opponent: "at HTA", minutes: "24.7", bar: (100 * 24.7) / 40, bench: false },
      { round: "R14", opponent: "at ASV", minutes: "30.7", bar: (100 * 30.73) / 40, bench: false },
      { round: "R13", opponent: "vs ULK", minutes: "28.8", bar: (100 * 28.77) / 40, bench: true },
      { round: "R12", opponent: "vs RED", minutes: "25.9", bar: (100 * 25.87) / 40, bench: false },
      { round: "R11", opponent: "vs ZAL", minutes: "20.3", bar: (100 * 20.27) / 40, bench: false },
    ]);
    expect(last.caption).toBe("Minutes in his last 5 games");
    expect(last.average).toEqual({ text: "season average 24.0", at: 60 });
  });

  it("list both games of a double-round week, cap the bar at a full game and show a dash with no bar for a game without minutes", () => {
    const last = minutesCardProps(MINUTES, [game(8, "OLY", true, 45.2), game(8, "PAN", false, null), game(7, "BAR", true, 10)]).last!;
    expect(last.games.map((g) => [g.round, g.opponent, g.minutes, g.bar])).toEqual([
      ["R8", "vs OLY", "45.2", 100],
      ["R8", "at PAN", "—", null],
      ["R7", "vs BAR", "10.0", 25],
    ]);
  });

  it("show the games there are for a player with fewer than 5, under the same Min · last 5 tile", () => {
    const props = minutesCardProps(MINUTES, GAMES.slice(0, 2));
    expect(props.tiles[0].label).toBe("Min · last 5");
    expect(props.last!.games.map((g) => g.round)).toEqual(["R15", "R14"]);
    expect(props.last!.caption).toBe("Minutes in his last 2 games");
    expect(minutesCardProps(MINUTES, GAMES.slice(0, 1)).last!.caption).toBe("Minutes in his last 1 game");
  });

  it("leave out the season-average mark when there is no season average", () => {
    const { section, button } = card(minutesCardProps({ ...MINUTES, season: null }, GAMES));
    button()!.click();
    expect(section.querySelector(".gb-avg")).toBeNull();
    expect(section.querySelector(".gb-foot")!.textContent).toBe("All games ↓");
  });

  it("are not there for a player with no game played: the tile is not a button", () => {
    expect(minutesCardProps(NO_MINUTES, []).last).toBeNull();
    expect(minutesCardProps(MINUTES).last).toBeNull();
    const { section, button, panel } = card(minutesCardProps(NO_MINUTES, []));
    expect(button()).toBeNull();
    expect(section.querySelector("button")).toBeNull();
    expect(panel()).toBeNull();
    expect(section.querySelectorAll(".tiles > div.tile")).toHaveLength(4);
  });
});

describe("the Min · last 5 button", () => {
  it("is a real button that opens and closes the list under the tiles, saying so with aria-expanded", async () => {
    const { section, button, panel } = card(minutesCardProps(MINUTES, GAMES));
    const b = button()!;
    expect(b.getAttribute("type")).toBe("button");
    expect(b.textContent).toBe("26.1 Min · last 5");
    expect(b.getAttribute("aria-expanded")).toBe("false");
    expect(b.getAttribute("aria-controls")).toBe(panel()!.id);
    expect(panel()!.hidden).toBe(true);
    // Only the first tile opens anything; the season minutes stay a plain tile.
    expect(section.querySelectorAll("button.tile")).toHaveLength(1);
    expect(section.querySelectorAll(".tiles > div.tile")).toHaveLength(3);

    await userEvent.click(b);
    expect(b.getAttribute("aria-expanded")).toBe("true");
    expect(panel()!.hidden).toBe(false);
    expect(rows(panel()!)).toEqual([
      ["R15", "at HTA", "", "24.7"],
      ["R14", "at ASV", "", "30.7"],
      ["R13", "vs ULK bench", "", "28.8"],
      ["R12", "vs RED", "", "25.9"],
      ["R11", "vs ZAL", "", "20.3"],
    ]);
    expect(panel()!.querySelector("caption")!.textContent).toBe("Minutes in his last 5 games");
    expect(panel()!.querySelector("caption")!.className).toBe("sr-only");
    expect([...panel()!.querySelectorAll(".gb-bar")].every((td) => td.getAttribute("aria-hidden") === "true")).toBe(true);
    expect((panel()!.querySelector(".gb-bar i") as HTMLElement).style.width).toBe(`${(100 * 24.7) / 40}%`);
    expect((panel()!.querySelector(".gb-avg") as HTMLElement).style.left).toBe("60%");
    expect(panel()!.querySelector(".gb-foot span")!.textContent).toBe("season average 24.0");

    await userEvent.click(b);
    expect(b.getAttribute("aria-expanded")).toBe("false");
    expect(panel()!.hidden).toBe(true);
  });

  it("works from the keyboard with Enter and Space", async () => {
    const { button, panel } = card(minutesCardProps(MINUTES, GAMES));
    button()!.focus();
    await userEvent.keyboard("{Enter}");
    expect(panel()!.hidden).toBe(false);
    await userEvent.keyboard(" ");
    expect(panel()!.hidden).toBe(true);
  });

  it("is shut in the built HTML, the list there but hidden, from the same games as the Min · last 5 number", async () => {
    const file = readPlayerFile("moses-wright", SAMPLE);
    const first5 = file.games.slice(0, 5).map((g) => g.minutes);
    // The tile's number is the mean of the export's first five games, newest first.
    expect(first5.reduce((a, b) => a + b, 0) / first5.length).toBeCloseTo(file.minutes_trend.last5!, 6);

    const doc = new DOMParser().parseFromString(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug: "moses-wright" }) })), "text/html");
    const section = doc.querySelector('[data-fold-id="pl-minutes"]')!;
    const b = section.querySelector("button.tile")!;
    expect(b.getAttribute("aria-expanded")).toBe("false");
    const panel = doc.getElementById(b.getAttribute("aria-controls")!)!;
    expect(panel.hasAttribute("hidden")).toBe(true);
    expect(rows(panel).map((r) => r[3])).toEqual(first5.map((m) => m.toFixed(1)));
    expect(panel.querySelector("a")!.getAttribute("href")).toBe("#games-table");
    expect(doc.getElementById("games-table")).not.toBeNull();
  });

  it("has an All games link that opens the Game by game card on a phone and goes to its table", async () => {
    fakeMedia({ width: 390 });
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const props = playerPageProps(sampleData(), "moses-wright", (f) => (f === null ? null : `/${f}`), SAMPLE)!;
    const { container } = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const fold = (id: string) => container.querySelector<HTMLButtonElement>(`[data-fold-id="${id}"] .fold-tg`)!;
    await userEvent.click(fold("pl-minutes"));
    await userEvent.click(container.querySelector<HTMLButtonElement>('[data-fold-id="pl-minutes"] button.tile')!);
    expect(fold("pl-games").getAttribute("aria-expanded")).toBe("false");

    await userEvent.click(container.querySelector<HTMLAnchorElement>("#pl-minutes-last a")!);
    expect(fold("pl-games").getAttribute("aria-expanded")).toBe("true");
    await vi.waitFor(() => expect(scroll).toHaveBeenCalled());
    expect(scroll.mock.contexts[0]).toBe(container.ownerDocument.getElementById("games-table"));
  });
});
