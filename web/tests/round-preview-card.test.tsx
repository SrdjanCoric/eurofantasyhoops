import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import RoundPreview from "@/components/RoundPreview";
import RoundPreviewCard from "@/components/RoundPreviewCard";
import { foldKey } from "@/lib/fold";
import { roundPreviewProps, roundPreviewSummary, type RoundPreviewCardProps } from "@/lib/round-preview";
import type { SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData, text } from "./standings-helpers";
import { roundInProgress } from "./status-fixtures";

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

/** The card's props from the sample data; a crest_file is served at "/<file>". */
function props(edit?: (data: SiteData) => void): RoundPreviewCardProps {
  return roundPreviewProps(sampleData(edit), (file) => (file === null ? null : `/${file}`));
}

/** The season's last round has started: nothing is left to preview. */
const noNextRound = (d: SiteData) => {
  d.status.next_round = null;
  d.status.next_round_games = [];
  d.status.next_round_first_tipoff = null;
};

/** The next round cut to its first `n` games. */
const firstGames = (n: number) => (d: SiteData) => {
  d.status.next_round_games = d.status.next_round_games.slice(0, n);
};

function renderCard(p: RoundPreviewCardProps = props(), width = 1280) {
  const media = fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <RoundPreviewCard {...p} />
    </FoldPage>,
  );
  const card = () => view.container.querySelector('[data-fold-id="dash-preview"]') as HTMLElement;
  const rows = () => [...card().querySelectorAll<HTMLAnchorElement>(".list a.lr")];
  const more = () => within(card()).queryByRole("button", { name: /^Show all/ });
  return { ...view, media, card, rows, more };
}

const time = (row: HTMLElement) => row.querySelector(".mt")?.textContent;

describe("the Round preview card", () => {
  it("is headed Round preview with the next round's chip, and says what the preview holds", () => {
    const { card } = renderCard();
    const heading = within(card()).getByRole("heading", { level: 2 });
    expect(text(heading)).toBe("Round preview R16");
    expect(heading.querySelector(".r")).toHaveTextContent(/^R16$/);
    expect(card()).toHaveTextContent("Tip-off times for every game of the round");
  });

  it("has one row per game of the next round, in the exported order, each linking to its match page", () => {
    const { rows } = renderCard();
    const ids = sampleData().status.next_round_games;
    expect(rows().map((r) => r.getAttribute("href"))).toEqual(ids.map((id) => `/match/${id}/`));
    expect(rows()[0]).toHaveAttribute("href", "/match/E2026-155/");
  });

  it("shows home crest, home abbreviation, tip-off, away abbreviation and away crest, with the fantasy game's abbreviations", () => {
    const { rows } = renderCard(
      props((d) => {
        d.clubs.find((c) => c.code === "ULK")!.crest_file = "images/clubs/ULK.png";
      }),
    );
    const first = rows()[0];
    const parts = [...first.children];
    expect(parts).toHaveLength(5);
    expect(parts[0]).toHaveClass("crest");
    expect(parts[0]).toHaveAttribute("src", "/images/clubs/ULK.png");
    expect(parts[1]).toHaveTextContent(/^FBT$/);
    expect(parts[2]).toHaveClass("mt");
    expect(parts[3]).toHaveTextContent(/^EFS$/);
    expect(parts[4]).toHaveClass("crest", "ph");
    expect(parts[4]).toHaveTextContent("EF");
    expect(rows().map((r) => r.querySelectorAll(".nm")[0].textContent)).toEqual(["FBT", "ZAL", "HTA", "MIL", "VBC", "PBB", "DUB", "PAO", "VIR", "PAR"]);
    expect(rows().map((r) => r.querySelectorAll(".nm")[1].textContent)).toEqual(["EFS", "KBA", "ASV", "BAY", "CZV", "RMB", "BJK", "OLY", "MTA", "BAR"]);
  });

  it("shows each tip-off as the short weekday and 24-hour time in the visitor's own zone once loaded", () => {
    const { rows } = renderCard();
    // 2026-12-10T17:45Z is Fri 02:45 in Tokyo; 2026-12-11T19:45Z is Sat 04:45.
    expect(time(rows()[0])).toBe("Fri 02:45");
    expect(time(rows()[9])).toBe("Sat 04:45");
  });

  it("shows TBC for a game with no known tip-off", () => {
    const { rows } = renderCard(
      props((d) => {
        const last = d.status.next_round_games.at(-1)!;
        d.games.find((g) => g.id === last)!.date = null;
      }),
    );
    expect(time(rows()[9])).toBe("TBC");
  });

  it("links to the round preview page at the bottom", () => {
    const { card } = renderCard();
    const link = within(card()).getByRole("link", { name: "Open round preview →" });
    expect(link).toHaveAttribute("href", "/round-preview/");
    expect(card().querySelector(".fold-body > :last-child")).toContainElement(link);
  });
});

describe("the Round preview card while a round is in progress", () => {
  it("stays on the current round, headed with its chip, and says it holds scores and tip-offs", () => {
    const { card } = renderCard(props(roundInProgress));
    const heading = within(card()).getByRole("heading", { level: 2 });
    expect(text(heading)).toBe("Round preview R15");
    expect(card()).toHaveTextContent("Scores so far and tip-off times for the rest");
    expect(card()).not.toHaveTextContent("Tip-off times for every game of the round");
  });

  it("summarises only the games still to play, not the ones already over", () => {
    expect(roundPreviewSummary(props(roundInProgress), "Europe/Berlin")).toBe("3 games · first tip-off Fri 18:00");
  });

  it("lists every game of the round in the exported order, the score where the tip-off sits for a played game", () => {
    const { rows } = renderCard(props(roundInProgress));
    expect(rows().map((r) => r.getAttribute("href"))).toEqual(sampleData().status.latest_round_games.map((id) => `/match/${id}/`));
    // IST 78 : 79 PAM is the first game; BES–PAN on Friday 17:00Z is Sat 02:00 in Tokyo.
    expect(time(rows()[0])).toBe("78 : 79");
    expect(rows().map(time).slice(0, 7)).toEqual(["78 : 79", "95 : 85", "74 : 83", "77 : 87", "89 : 77", "89 : 64", "83 : 89"]);
    expect(rows().map(time).slice(7)).toEqual(["Sat 02:00", "Sat 03:00", "Sat 04:15"]);
  });

  it("shows a game's tip-off, not its score, until its stats are in", () => {
    const { rows } = renderCard(
      props((d) => {
        roundInProgress(d);
        d.status.games_with_stats = d.status.games_with_stats.filter((id) => id !== "E2026-142");
      }),
    );
    expect(time(rows()[0])).toBe("Fri 02:30");
  });

  it("marks a postponed game Postponed instead of a time", () => {
    const { rows } = renderCard(
      props((d) => {
        roundInProgress(d);
        d.status.current_round_postponed = ["E2026-150"];
      }),
    );
    expect(time(rows()[9])).toBe("Postponed");
  });

  it("still links to the round preview page", () => {
    const { card } = renderCard(props(roundInProgress));
    expect(within(card()).getByRole("link", { name: "Open round preview →" })).toHaveAttribute("href", "/round-preview/");
  });
});

describe("the Round preview card with no next round", () => {
  it("leaves the chip out, says no games are scheduled and keeps the bottom link", () => {
    const { card, rows, more } = renderCard(props(noNextRound));
    const heading = within(card()).getByRole("heading", { level: 2 });
    expect(text(heading)).toBe("Round preview");
    expect(heading.querySelector(".r")).toBeNull();
    expect(rows()).toHaveLength(0);
    expect(card()).toHaveTextContent("No games scheduled");
    expect(more()).toBeNull();
    expect(within(card()).getByRole("link", { name: "Open round preview →" })).toHaveAttribute("href", "/round-preview/");
  });
});

describe("the Round preview list on a phone", () => {
  // The card starts closed on a phone; these look at the list a visitor sees once it is open.
  beforeEach(() => localStorage.setItem(foldKey("dashboard", "dash-preview"), "1"));

  it("shows the first four games and a full-width button naming how many games the round has", () => {
    const { rows, more } = renderCard(props(), 390);
    expect(rows().map((r) => r.getAttribute("href"))).toEqual(
      sampleData().status.next_round_games.slice(0, 4).map((id) => `/match/${id}/`),
    );
    expect(more()).toHaveTextContent(/^Show all 10 games$/);
    expect(more()).toHaveClass("morebtn");
  });

  it("shows every game and removes the button when it is tapped, with no way back", async () => {
    const { rows, more, card } = renderCard(props(), 390);
    await userEvent.setup().click(more()!);
    expect(rows()).toHaveLength(10);
    expect(more()).toBeNull();
    expect(within(card()).queryByRole("button", { name: /fewer|less/i })).toBeNull();
  });

  it("has no button with four games or fewer", () => {
    for (const n of [4, 3]) {
      const view = renderCard(props(firstGames(n)), 390);
      expect(view.rows()).toHaveLength(n);
      expect(view.more()).toBeNull();
      view.unmount();
    }
  });

  it("has no button and shows every game on a wide screen", () => {
    const { rows, more } = renderCard(props(), 721);
    expect(rows()).toHaveLength(10);
    expect(more()).toBeNull();
  });

  it("caps the list when a wide screen narrows to a phone", () => {
    const { rows, more, media } = renderCard(props(), 1280);
    media.setWidth(390);
    expect(rows()).toHaveLength(4);
    expect(more()).not.toBeNull();
  });
});

describe("the Round preview card on a phone", () => {
  it("is a collapsible section that starts closed", () => {
    const { card } = renderCard(props(), 390);
    expect(card()).toHaveAttribute("data-fold", "closed");
    expect(card()).toHaveClass("is-shut");
    expect(within(card()).getByRole("button", { name: /Round preview/ })).toHaveAttribute("aria-expanded", "false");
  });

  it("shows the number of games and the first tip-off, in the visitor's own zone, while closed", () => {
    const { card } = renderCard(props(), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^10 games · first tip-off Fri 02:45$/);
  });

  it("takes the earliest known tip-off, whatever the order and with a game still TBC", () => {
    const p = props((d) => {
      d.games.find((g) => g.id === d.status.next_round_games[0])!.date = null;
    });
    expect(roundPreviewSummary(p, "Europe/Berlin")).toBe("10 games · first tip-off Thu 19:00");
    expect(roundPreviewSummary({ ...p, games: [...p.games].reverse() }, "Europe/Berlin")).toBe("10 games · first tip-off Thu 19:00");
  });

  it("gives only the number of games when no tip-off is known", () => {
    const p = props((d) => {
      for (const g of d.games) g.date = null;
    });
    expect(roundPreviewSummary(p, "Europe/Berlin")).toBe("10 games");
  });

  it("says no games are scheduled when there is no next round", () => {
    const { card } = renderCard(props(noNextRound), 390);
    expect(card().querySelector(".fold-sum")).toHaveTextContent(/^No games scheduled$/);
  });
});

describe("the Round preview card in the built page", () => {
  it("shows tip-offs in Central European time before any script runs", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <RoundPreviewCard {...props()} />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");
    const times = [...doc.querySelectorAll(".list a.lr .mt")].map((t) => t.textContent);
    expect(times[0]).toBe("Thu 18:45");
    expect(times[9]).toBe("Fri 20:45");
  });
});

describe("the dashboard's Round preview card as built from the sample data", () => {
  const html = renderToStaticMarkup(
    <FoldPage kind="dashboard">
      <RoundPreview />
    </FoldPage>,
  );
  const doc = new DOMParser().parseFromString(html, "text/html");
  const card = doc.querySelector('[data-fold-id="dash-preview"]')!;

  it("has the heading, chip, subtitle and one match link per game of the next round", () => {
    const { status } = sampleData();
    expect(card.querySelector("h2")?.textContent).toBe(`Round preview R${status.next_round}`);
    expect(card.textContent).toContain("Tip-off times for every game of the round");
    const links = [...card.querySelectorAll('a[href^="/match/"]')].map((a) => a.getAttribute("href"));
    expect(links).toEqual(status.next_round_games.map((id) => `/match/${id}/`));
    expect(card.querySelector('a[href="/round-preview/"]')?.textContent).toBe("Open round preview →");
  });

  it("shows every game and no Show all button", () => {
    expect(card.querySelectorAll(".list a.lr")).toHaveLength(10);
    expect(card.querySelector("button.morebtn")).toBeNull();
  });

  it("marks the card as a collapsible section that starts closed", () => {
    expect(html).toMatch(/<section[^>]*data-fold="closed"[^>]*data-fold-id="dash-preview"/);
  });

  it("builds the summary line from the sample data, in Central European time", () => {
    expect(roundPreviewSummary(props(), "Europe/Berlin")).toBe("10 games · first tip-off Thu 18:45");
  });
});
