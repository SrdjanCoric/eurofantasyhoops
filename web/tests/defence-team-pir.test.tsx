import { act, fireEvent, render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import DefenceCard from "@/components/DefenceCard";
import DefenceCardView from "@/components/DefenceCardView";
import FoldPage from "@/components/FoldPage";
import { defenceCardProps } from "@/lib/defence-vs-position";
import type { DefencePirKey, SiteData } from "@/lib/site-data";
import { props as tableProps, renderTable } from "./all-players-helpers";
import { builtClub, clubProps, image, text } from "./club-helpers";
import { fakeMedia } from "./fold-helpers";
import { builtMatch, matchProps, SCHEDULED } from "./match-helpers";
import { sampleData } from "./standings-helpers";

beforeEach(() => {
  localStorage.clear();
  // jsdom lays nothing out, so it has no scrolling to do.
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => window.history.replaceState(null, "", "/"));

const KEYS: DefencePirKey[] = ["scored", "allowed", "guards", "forwards", "centers"];
/** The clubs table's number columns, in order: the defence numbers first, PIR scored last. */
const TABLE_KEYS: DefencePirKey[] = ["allowed", "guards", "forwards", "centers", "scored"];
const HEADERS = ["Club", "PIR allowed", "Rank", "vs Guards", "Rank", "vs Forwards", "Rank", "vs Centers", "Rank", "PIR scored", "Rank"];

/** Club `code` has played no game: every number and rank of the export is null. */
const unplayed = (code: string) => (d: SiteData) => {
  const club = d.defenceVsPosition.clubs.find((c) => c.club === code)!;
  club.games = 0;
  for (const k of KEYS) club.pir[k] = { value: null, rank: null };
  club.last5 = { games: 0, ...Object.fromEntries(KEYS.map((k) => [k, { value: null, rank: null }])) } as typeof club.last5;
  club.last3 = { ...club.last5 };
  for (const p of ["guards", "forwards", "centers"] as const) club[p] = { value: null, rank: null };
  club.all = null;
};

const SAMPLE = sampleData();
/** The sample's clubs, by code, with their PIR block. */
const sample = () => new Map(SAMPLE.defenceVsPosition.clubs.map((c) => [c.club, c]));
const shortName = (code: string) => SAMPLE.clubs.find((c) => c.code === code)!.short_name;
const one = (v: number) => v.toFixed(1);

describe("the dashboard card", () => {
  function renderCard(edit?: (d: SiteData) => void, width = 1280) {
    fakeMedia({ width, reduce: true });
    const view = render(
      <FoldPage kind="dashboard">
        <DefenceCardView {...defenceCardProps(sampleData(edit), image)} />
      </FoldPage>,
    );
    const card = () => view.container.querySelector('[data-fold-id="dash-dvp"]') as HTMLElement;
    const lists = () => [...card().querySelectorAll(".dvp-top")];
    const rows = (i: number) => [...lists()[i].querySelectorAll("a.lr")];
    return { ...view, card, lists, rows };
  }

  it("shows the five clubs that allow the most PIR to guards, forwards and centers, side by side, rank 1 first", () => {
    const v = renderCard();
    const clubs = sample();

    expect(v.lists().map((l) => text(l.querySelector("h3")))).toEqual(["vs Guards", "vs Forwards", "vs Centers"]);
    (["guards", "forwards", "centers"] as const).forEach((position, i) => {
      const top = [...clubs.values()].sort((a, b) => a.pir[position].rank! - b.pir[position].rank!).slice(0, 5);
      expect(v.rows(i).map((a) => text(a.querySelector(".nm")))).toEqual(top.map((c) => shortName(c.club)));
      expect(v.rows(i).map((a) => text(a.querySelector(".rk")))).toEqual(["1", "2", "3", "4", "5"]);
      expect(v.rows(i).map((a) => text(a.querySelector(".val")))).toEqual(top.map((c) => one(c.pir[position].value!)));
      expect(v.rows(i).map((a) => a.getAttribute("href"))).toEqual(top.map((c) => `/club/${c.club.toLowerCase()}/`));
    });
  });

  it("names its unit and has a Full table link to the clubs table", () => {
    const v = renderCard();

    expect(text(v.card().querySelector(".ct"))).toBe("Defence vs position PIR allowed per game");
    const link = v.card().querySelector("a.dvp-full")!;
    expect(text(link)).toBe("Full table");
    expect(link.getAttribute("href")).toBe("#p-dvp");
  });

  it("leaves out a club that has played no game", () => {
    const top = [...sample().values()].find((c) => c.pir.guards.rank === 1)!.club;
    const v = renderCard(unplayed(top));

    expect(v.rows(0).map((a) => text(a.querySelector(".nm")))).not.toContain(shortName(top));
    expect(v.rows(0)).toHaveLength(5);
  });

  it("says so when no club has played", () => {
    const v = renderCard((d) => d.defenceVsPosition.clubs.forEach((c) => unplayed(c.club)(d)));

    expect(text(v.card().querySelector(".empty-line"))).toBe("No games played yet.");
  });

  it("is on the built dashboard, stacked one list under another on a phone by its own class", () => {
    const html = renderToStaticMarkup(
      <FoldPage kind="dashboard">
        <DefenceCard />
      </FoldPage>,
    );
    const doc = new DOMParser().parseFromString(html, "text/html");

    expect(doc.querySelector('[data-fold-id="dash-dvp"] .dvp-tops')).not.toBeNull();
    expect(doc.querySelectorAll(".dvp-top")).toHaveLength(3);
    expect(doc.querySelectorAll(".dvp-top a.lr")).toHaveLength(15);
  });
});

describe("the full table", () => {
  function renderFull(edit?: (d: SiteData) => void) {
    const view = renderTable(tableProps(edit));
    const section = view.section;
    const toggle = () => section().querySelector(".players-head button") as HTMLButtonElement;
    const table = () => section().querySelector("#dvp-table") as HTMLTableElement;
    const headers = () => [...table().tHead!.rows[0].cells];
    const rows = () => [...table().tBodies[0].rows];
    const names = () => rows().map((r) => text(r.cells[0]));
    const press = (i: number) => fireEvent.click(headers()[i]);
    const window = () => [...section().querySelectorAll('#p-dvp [role="group"] button')] as HTMLButtonElement[];
    const choose = (label: string) => fireEvent.click(window().find((b) => text(b) === label)!);
    const clubs = () => rows().map((r) => text(r.querySelector("a.who")));
    return { ...view, toggle, table, headers, rows, names, press, window, choose, clubs };
  }
  const order = (key: DefencePirKey, sign: 1 | -1, block: "pir" | "last5" | "last3" = "pir") =>
    [...sample().values()].sort((a, b) => sign * (a[block][key].value! - b[block][key].value!)).map((c) => shortName(c.club));

  it("has PIR scored, PIR allowed and allowed to G, F and C, each with its rank", () => {
    const v = renderFull();

    expect(v.headers().map(text)).toEqual(HEADERS);
    expect(v.rows()).toHaveLength(20);
    const first = v.rows()[0];
    expect([...first.cells].slice(1).every((c, i) => (i % 2 === 0 ? /^\d+\.\d$/ : /^\d+$/).test(text(c)))).toBe(true);
    expect(first.querySelector("a.who")!.getAttribute("href")).toMatch(/^\/club\/[a-z]{3}\/$/);
  });

  it("first lists PIR allowed highest first, with rank 1 at the top", () => {
    const v = renderFull();

    expect(v.names()).toEqual(order("allowed", -1));
    expect(v.headers()[1].getAttribute("aria-sort")).toBe("descending");
    expect(text(v.rows()[0].cells[2])).toBe("1");
  });

  it("sorts by every column", () => {
    const v = renderFull();

    // The table opens sorted on PIR allowed; sort by club first so every column starts fresh.
    v.press(0);
    for (const [i, key] of TABLE_KEYS.map((k, n) => [1 + 2 * n, k] as const)) {
      v.press(i);
      expect(v.names()).toEqual(order(key, -1));
      v.press(i);
      expect(v.names()).toEqual(order(key, 1));
      v.press(i + 1);
      expect(v.names()).toEqual(order(key, -1));
    }
    v.press(0);
    expect(v.names()[0]).toBe([...sample().keys()].map(shortName).sort((a, b) => a.localeCompare(b))[0]);
  });

  it("shows dashes for a club that has played no game and keeps it last whatever the sort", () => {
    const v = renderFull(unplayed("OLY"));

    const last = v.rows().at(-1)!;
    expect(text(last.cells[0])).toBe("Olympiacos");
    expect([...last.cells].slice(1).map(text)).toEqual(Array(10).fill("–"));
    for (const i of [1, 1, 4, 4, 9, 9]) {
      v.press(i);
      expect(v.names().at(-1)).toBe("Olympiacos");
    }
  });

  describe("the Season / Last 5 / Last 3 switch", () => {
    /** Each row's ten numbers in column order, as the export gives them for `block`. */
    const cells = (block: "pir" | "last5" | "last3") =>
      [...sample().values()]
        .sort((a, b) => b[block].allowed.value! - a[block].allowed.value!)
        .map((c) => TABLE_KEYS.flatMap((k) => [one(c[block][k].value!), String(c[block][k].rank)]));

    const foot = (v: ReturnType<typeof renderFull>) => text(v.section().querySelector("#p-dvp .foot"));

    it("offers Season, Last 5 and Last 3 in the All players switch's pill, with Season chosen first", () => {
      const v = renderFull();

      expect(v.window().map(text)).toEqual(["Season", "Last 5", "Last 3"]);
      expect(v.window().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
      expect(v.section().querySelector('#p-dvp [role="group"]')).toHaveClass("seg", "games-seg", "dvp-window");
      expect(v.rows().map((r) => [...r.cells].slice(1).map(text))).toEqual(cells("pir"));
      expect(foot(v)).toBe("PIR allowed per game · all games this season");
    });

    it("Last 3 swaps every number and rank for the last-3 ones, keeping the columns and the sort", () => {
      const v = renderFull();
      v.choose("Last 3");

      expect(v.window().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "false", "true"]);
      expect(v.headers().map(text)).toEqual(HEADERS);
      expect(v.headers()[1].getAttribute("aria-sort")).toBe("descending");
      expect(v.clubs()).toEqual(order("allowed", -1, "last3"));
      expect(v.rows().map((r) => [...r.cells].slice(1).map(text))).toEqual(cells("last3"));
      expect(cells("last3")).not.toEqual(cells("last5"));
      expect(foot(v)).toBe("PIR allowed per game · each club's last 3 games");

      v.press(3);
      expect(v.clubs()).toEqual(order("guards", -1, "last3"));
      v.choose("Last 5");
      expect(v.headers()[3].getAttribute("aria-sort")).toBe("descending");
      expect(v.clubs()).toEqual(order("guards", -1, "last5"));
      expect(foot(v)).toBe("PIR allowed per game · each club's last 5 games");
    });

    it("is its own choice: the All players switch does not move it, and it does not move that one", async () => {
      const v = renderFull();
      const user = userEvent.setup();
      const players = () => [...v.section().querySelectorAll(".players-filters .games-seg button")] as HTMLButtonElement[];
      await user.click(players().find((b) => text(b) === "Last 5")!);
      await user.click(v.toggle());

      expect(v.window().map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
      v.choose("Last 3");
      expect(players().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
      expect(window.location.search).not.toMatch(/last3/);
    });

    it("Last 5 swaps every number and rank for the last-5 ones, keeping the columns and the first sort", () => {
      const v = renderFull();
      v.choose("Last 5");

      expect(v.window().map((b) => b.getAttribute("aria-pressed"))).toEqual(["false", "true", "false"]);
      expect(v.headers().map(text)).toEqual(HEADERS);
      expect(v.headers()[1].getAttribute("aria-sort")).toBe("descending");
      expect(v.clubs()).toEqual(order("allowed", -1, "last5"));
      expect(v.rows().map((r) => [...r.cells].slice(1).map(text))).toEqual(cells("last5"));
      // The sample differs between the two views, so the swap is visible.
      expect(cells("last5")).not.toEqual(cells("pir"));

      v.choose("Season");
      expect(v.rows().map((r) => [...r.cells].slice(1).map(text))).toEqual(cells("pir"));
    });

    it("sorts every column by the last-5 numbers, and keeps the sort when the view changes", () => {
      const v = renderFull();
      v.choose("Last 5");

      v.press(0);
      for (const [i, key] of TABLE_KEYS.map((k, n) => [1 + 2 * n, k] as const)) {
        v.press(i);
        expect(v.clubs()).toEqual(order(key, -1, "last5"));
        v.press(i);
        expect(v.clubs()).toEqual(order(key, 1, "last5"));
        v.press(i + 1);
        expect(v.clubs()).toEqual(order(key, -1, "last5"));
      }
      v.press(7);
      v.choose("Season");
      expect(v.headers()[7].getAttribute("aria-sort")).toBe("descending");
      expect(v.clubs()).toEqual(order("centers", -1));
    });

    it("says how many games a club with fewer than five counts, only in Last 5", () => {
      const v = renderFull((d) => {
        const club = d.defenceVsPosition.clubs.find((c) => c.club === "MAD")!;
        club.last5.games = 3;
        d.defenceVsPosition.clubs.find((c) => c.club === "BAR")!.last5.games = 1;
      });
      const row = (name: string) => v.rows().find((r) => text(r.querySelector("a.who")) === name)!;

      expect(text(row(shortName("MAD")).cells[0])).toBe(shortName("MAD"));
      v.choose("Last 5");
      expect(text(row(shortName("MAD")).cells[0])).toBe(`${shortName("MAD")} 3 games`);
      expect(text(row(shortName("BAR")).cells[0])).toBe(`${shortName("BAR")} 1 game`);
      expect(text(row(shortName("OLY")).cells[0])).toBe(shortName("OLY"));
    });

    it("says how many games a club with fewer than three counts, only in Last 3", () => {
      const v = renderFull((d) => {
        const club = d.defenceVsPosition.clubs.find((c) => c.club === "MAD")!;
        club.last5.games = club.last3.games = 2;
      });
      const row = (name: string) => v.rows().find((r) => text(r.querySelector("a.who")) === name)!;

      v.choose("Last 3");
      expect(text(row(shortName("MAD")).cells[0])).toBe(`${shortName("MAD")} 2 games`);
      expect(text(row(shortName("OLY")).cells[0])).toBe(shortName("OLY"));
      v.choose("Season");
      expect(text(row(shortName("MAD")).cells[0])).toBe(shortName("MAD"));
    });

    it.each(["Last 5", "Last 3"])("shows dashes in %s for a club that has played no game and keeps it last whatever the sort", (label) => {
      const v = renderFull(unplayed("OLY"));
      v.choose(label);

      const last = v.rows().at(-1)!;
      expect(text(last.querySelector("a.who"))).toBe("Olympiacos");
      expect([...last.cells].slice(1).map(text)).toEqual(Array(10).fill("–"));
      for (const i of [1, 1, 4, 4, 9, 9]) {
        v.press(i);
        expect(v.clubs().at(-1)).toBe("Olympiacos");
      }
    });
  });

  it("opens from the card's Full table link, and from the address on load", async () => {
    const v = renderFull();
    const view = () => v.container.querySelector("#p-dvp")!;
    expect(view().hasAttribute("hidden")).toBe(true);

    await act(async () => {
      window.location.hash = "#p-dvp";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(view().hasAttribute("hidden")).toBe(false);
    expect(v.toggle().getAttribute("aria-pressed")).toBe("true");

    await userEvent.click(v.toggle());
    expect(view().hasAttribute("hidden")).toBe(true);
    expect(window.location.hash).toBe("");

    v.unmount();
    window.history.replaceState(null, "", "/#p-dvp");
    const again = renderFull();
    expect(again.container.querySelector("#p-dvp")!.hasAttribute("hidden")).toBe(false);
  });

  it("drops the address's #p-dvp when Fantasy analysis leaves the clubs table, so the link opens it again", async () => {
    const v = renderFull();
    await act(async () => {
      window.location.hash = "#p-dvp";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(v.toggle().getAttribute("aria-pressed")).toBe("true");

    await userEvent.click([...v.container.querySelectorAll("button")].find((b) => text(b) === "Fantasy analysis")!);
    expect(v.container.querySelector("#p-dvp")!.hasAttribute("hidden")).toBe(true);
    expect(window.location.hash).toBe("");
  });
});

describe("the club page", () => {
  const tiles = (doc: Document) =>
    [...doc.querySelectorAll('[data-fold-id="cl-pir"] .tile')].map((t) => [text(t.querySelector("b")), text(t.querySelector("span"))]);
  const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"}`;

  it("shows the club's PIR scored, PIR allowed and allowed to G, F and C with their ranks among the clubs", () => {
    const bas = sample().get("BAS")!.pir;
    const labels = ["PIR scored", "PIR allowed", "vs Guards", "vs Forwards", "vs Centers"];

    expect(tiles(builtClub(clubProps("BAS")))).toEqual(
      KEYS.map((k, i) => [one(bas[k].value!), `${labels[i]} · ${ordinal(bas[k].rank!)} of 20`]),
    );
  });

  it("shows dashes and no rank for a club that has played no game, and ranks the others among those played", () => {
    expect(tiles(builtClub(clubProps("BAS", unplayed("BAS"))))).toEqual([
      ["–", "PIR scored"],
      ["–", "PIR allowed"],
      ["–", "vs Guards"],
      ["–", "vs Forwards"],
      ["–", "vs Centers"],
    ]);
    expect(tiles(builtClub(clubProps("MAD", unplayed("BAS"))))[0][1]).toMatch(/ of 19$/);
  });

  it("sits on the Overview tab, full width under the other cards", () => {
    const doc = builtClub(clubProps("BAS"));
    const card = doc.querySelector('#tab-overview [data-fold-id="cl-pir"]')!;

    expect(card.className).toBe("card full");
    expect(text(card.querySelector(".ct"))).toBe("Team PIR per game");
  });
});

describe("the match page", () => {
  // The scheduled page is Olympiacos (OLY, home) v ASVEL (ASV, away).
  it("compares the club totals of defence-vs-position.json, with #1 the weakest defence", () => {
    const doc = builtMatch(matchProps(SCHEDULED));
    const clubs = sample();
    const card = doc.querySelector('[data-fold-id="mt-dvp"]')!;
    const rows = [...card.querySelectorAll(".cmp")].map((row) =>
      [".l", ".r"].map((s) => [text(row.querySelector(`${s} > span`)), row.querySelector(`${s} small`)?.textContent]),
    );

    expect(rows).toEqual(
      (["guards", "forwards", "centers"] as const).map((p) =>
        ["OLY", "ASV"].map((c) => [one(clubs.get(c)![p].value!), `#${clubs.get(c)![p].rank}`]),
      ),
    );
    expect(text(card.querySelector("p"))).toBe("Fantasy points allowed per game. Rank 1 = weakest defence.");
  });

  it("shows each player the opponent's club total for his position and its rank in the Fantasy tab", () => {
    const doc = builtMatch(matchProps(SCHEDULED));
    const asv = sample().get("ASV")!;
    const data = sampleData();
    const listed = new Set(data.matchClubs.clubs.OLY.players.map((r) => r.player));
    const guard = data.players.find((p) => listed.has(p.code) && p.position === "Guard")!;
    const row = doc.querySelector(`[data-fold-id="mt-fan-oly"] a[href="/player/${guard.slug}/"]`)!.closest("tr")!;

    expect(text(row.querySelectorAll("td")[row.querySelectorAll("td").length - 1])).toBe(
      `${one(asv.guards.value!)} #${asv.guards.rank} of 20`,
    );
  });

  it("shows a dash for an opponent that has played no game", () => {
    const doc = builtMatch(matchProps(SCHEDULED, unplayed("ASV")));
    const cells = [...doc.querySelectorAll('[data-fold-id="mt-fan-oly"] tbody tr')].map((tr) => text(tr.querySelector("td:last-child")));

    expect(cells.every((c) => c === "–")).toBe(true);
  });
});
