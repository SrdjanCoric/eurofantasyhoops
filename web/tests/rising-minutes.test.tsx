import { render, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import FoldPage from "@/components/FoldPage";
import RisingMinutes from "@/components/RisingMinutes";
import RisingMinutesCard from "@/components/RisingMinutesCard";
import { risingMinutesProps, type RisingMinutesProps } from "@/lib/rising-minutes";
import type { SiteData } from "@/lib/site-data";
import { fakeMedia } from "./fold-helpers";
import { sampleData } from "./standings-helpers";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

type Up = SiteData["risingMinutes"]["rising"][number];
type Starter = SiteData["risingMinutes"]["new_starters"][number];

/** The first `n` sample players by players.json order, as league codes. */
const codes = (d: SiteData, n: number) => d.players.slice(0, n).map((p) => p.code);
const nameOf = (d: SiteData, code: string) => d.players.find((p) => p.code === code)!.name;

const up = (player_code: string, minutes_last3 = 24.1, change = 6.3): Up => ({
  player_code,
  minutes_last3,
  minutes_season: minutes_last3 - change,
  change,
  games: 12,
});
const starter = (player_code: string, starts_last3 = 3, starts_before = 1, games_before = 9): Starter => ({
  player_code,
  starts_last3,
  starts_before,
  games_before,
});

/** The sample with nobody on the injury list, then `edit`; a photo_file is served at "/<file>". */
function props(edit?: (data: SiteData) => void): RisingMinutesProps {
  return risingMinutesProps(
    sampleData((d) => {
      d.injuries.entries = [];
      edit?.(d);
    }),
    (file) => (file === null ? null : `/${file}`),
  );
}

const outFor = (d: SiteData, code: string) => {
  const p = d.players.find((x) => x.code === code)!;
  d.injuries.entries.push({
    player_code: code,
    club: p.club,
    status: "out",
    note: "Out",
    rounds: [15],
    source: { name: "Test", url: null, kind: "report" },
  });
};

function renderCard(p: RisingMinutesProps = props(), width = 1280) {
  fakeMedia({ width, reduce: true });
  const view = render(
    <FoldPage kind="dashboard">
      <RisingMinutesCard {...p} />
    </FoldPage>,
  );
  const card = () => view.container.querySelector('[data-fold-id="dash-rising"]') as HTMLElement;
  const list = (heading: string) =>
    [...card().querySelectorAll<HTMLElement>(".rm-list")].find((l) => l.querySelector("h3")?.textContent === heading)!;
  const rows = (heading: string) => [...list(heading).querySelectorAll<HTMLAnchorElement>("a.lr")];
  const rowText = (a: HTMLElement) => [".nm", ".mt"].map((sel) => a.querySelector(sel)?.textContent).join(" | ");
  return { ...view, card, list, rows, rowText };
}

describe("the Rising minutes card", () => {
  it("is headed Rising minutes and states its rule in one line", () => {
    const { card } = renderCard();
    expect(within(card()).getByRole("heading", { level: 2 })).toHaveTextContent(/^Rising minutes$/);
    expect(card().querySelector(".foot")).toHaveTextContent(/^Last 3 games against the season, at least 6 games played$/);
  });

  it("holds two lists side by side, Minutes up then New starters", () => {
    const { card } = renderCard();
    const lists = [...card().querySelectorAll(".rm-lists > .rm-list")];
    expect(lists.map((l) => l.querySelector("h3")!.textContent)).toEqual(["Minutes up", "New starters"]);
  });

  it("writes a Minutes up row as the player, his club and his minutes last 3 against the season", () => {
    let d!: SiteData;
    const p = props((data) => {
      d = data;
      data.risingMinutes.rising = [up(codes(data, 1)[0], 24.06, 6.25)];
    });
    const { rows, rowText } = renderCard(p);
    const [row] = rows("Minutes up");
    const player = d.players[0];
    const club = d.clubs.find((c) => c.code === player.club)!;
    expect(rowText(row)).toBe(`${player.name} | ${club.fantasy_code} · 24.1 min last 3 · +6.3 vs season`);
    expect(row).toHaveAttribute("href", `/player/${player.slug}/`);
  });

  it("writes a New starters row as his starts in his last 3 and before", () => {
    let d!: SiteData;
    const p = props((data) => {
      d = data;
      data.risingMinutes.new_starters = [starter(codes(data, 1)[0], 3, 1, 9), starter(codes(data, 2)[1], 2, 0, 4)];
    });
    const { rows, rowText } = renderCard(p);
    const abbr = (code: string) => d.clubs.find((c) => c.code === d.players.find((x) => x.code === code)!.club)!.fantasy_code;
    const [a, b] = codes(d, 2);
    expect(rows("New starters").map(rowText)).toEqual([
      `${nameOf(d, a)} | ${abbr(a)} · Started 3 of last 3 · 1 of 9 before`,
      `${nameOf(d, b)} | ${abbr(b)} · Started 2 of last 3 · 0 of 4 before`,
    ]);
  });

  it("shows at most 5 rows per list, in the data's order", () => {
    let d!: SiteData;
    const p = props((data) => {
      d = data;
      data.risingMinutes.rising = codes(data, 8).map((c) => up(c));
      data.risingMinutes.new_starters = codes(data, 8).reverse().map((c) => starter(c));
    });
    const { rows } = renderCard(p);
    const names = (heading: string) => rows(heading).map((r) => r.querySelector(".nm")!.textContent);
    expect(names("Minutes up")).toEqual(codes(d, 5).map((c) => nameOf(d, c)));
    expect(names("New starters")).toEqual(codes(d, 8).reverse().slice(0, 5).map((c) => nameOf(d, c)));
  });

  it("leaves out players who are Out and fills the list from the rows after them", () => {
    let d!: SiteData;
    const p = props((data) => {
      d = data;
      data.risingMinutes.rising = codes(data, 7).map((c) => up(c));
      data.risingMinutes.new_starters = codes(data, 2).map((c) => starter(c));
      outFor(data, codes(data, 1)[0]);
      // Doubtful is not Out: he stays.
      data.injuries.entries.push({ ...data.injuries.entries[0], player_code: codes(data, 2)[1], status: "doubtful" });
    });
    const { rows } = renderCard(p);
    const names = (heading: string) => rows(heading).map((r) => r.querySelector(".nm")!.textContent);
    expect(names("Minutes up")).toEqual(codes(d, 6).slice(1).map((c) => nameOf(d, c)));
    expect(names("New starters")).toEqual([nameOf(d, codes(d, 2)[1])]);
  });

  it("says No player this round. in place of an empty list", () => {
    const p = props((data) => {
      data.risingMinutes.rising = [];
      data.risingMinutes.new_starters = [starter(codes(data, 1)[0])];
      outFor(data, codes(data, 1)[0]);
    });
    const { list, rows } = renderCard(p);
    for (const heading of ["Minutes up", "New starters"]) {
      expect(rows(heading)).toHaveLength(0);
      expect(list(heading).querySelector(".empty-line")).toHaveTextContent(/^No player this round\.$/);
    }
  });

  it("refuses a row for a player who is not in players.json", () => {
    expect(() => props((d) => (d.risingMinutes.rising = [up("999999")]))).toThrow(/999999/);
  });
});

describe("the Rising minutes card on a phone", () => {
  it("is a collapsible section that starts closed, its summary naming the first Minutes up rows", () => {
    let d!: SiteData;
    const p = props((data) => {
      d = data;
      data.risingMinutes.rising = codes(data, 4).map((c, i) => up(c, 24, 6 - i));
    });
    const { card } = renderCard(p, 390);
    expect(card()).toHaveAttribute("data-fold", "closed");
    expect(card().querySelector(".fold-body")).not.toBeVisible();
    const surname = (i: number) => d.players[i].surname;
    expect(card().querySelector(".fold-sum")).toHaveTextContent(
      new RegExp(`^${surname(0)} \\+6\\.0 · ${surname(1)} \\+5\\.0 · ${surname(2)} \\+4\\.0$`),
    );
  });

  it("names the new starters when no player's minutes went up, and says so when both lists are empty", () => {
    let d!: SiteData;
    const starters = props((data) => {
      d = data;
      data.risingMinutes.rising = [];
      data.risingMinutes.new_starters = codes(data, 2).map((c) => starter(c));
    });
    expect(starters.summary).toBe(`Starters: ${d.players[0].surname} · ${d.players[1].surname}`);
    const none = props((data) => {
      data.risingMinutes.rising = [];
      data.risingMinutes.new_starters = [];
    });
    expect(none.summary).toBe("No player this round.");
  });

  it("opens when its title is pressed and remembers the choice", async () => {
    const user = userEvent.setup();
    const { card } = renderCard(props(), 390);
    await user.click(within(card()).getByRole("button", { name: /Rising minutes/ }));
    expect(card()).not.toHaveClass("is-shut");
    expect(localStorage.getItem("efh-fold:dashboard:dash-rising")).toBe("1");
  });
});

describe("the Rising minutes card in the built page", () => {
  const html = renderToStaticMarkup(
    <FoldPage kind="dashboard">
      <RisingMinutes />
    </FoldPage>,
  );
  const doc = new DOMParser().parseFromString(html, "text/html");

  it("contains the sample's rows whose player is not Out, five per list at most", () => {
    const sample = sampleData();
    const out = new Set(sample.injuries.entries.filter((e) => e.status === "out").map((e) => e.player_code));
    const card = doc.querySelector('[data-fold-id="dash-rising"]')!;
    const [ups, starters] = [...card.querySelectorAll(".rm-list")].map((l) =>
      [...l.querySelectorAll("a.lr .nm")].map((n) => n.textContent),
    );
    const kept = (rows: { player_code: string }[]) =>
      rows.filter((r) => !out.has(r.player_code)).slice(0, 5).map((r) => nameOf(sample, r.player_code));
    expect(ups).toEqual(kept(sample.risingMinutes.rising));
    expect(starters).toEqual(kept(sample.risingMinutes.new_starters));
    expect(ups).toHaveLength(5);
  });

  it("marks the card as a collapsible section that starts closed", () => {
    expect(html).toMatch(/<section[^>]*data-fold="closed"[^>]*data-fold-id="dash-rising"/);
  });
});
