import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PlayerCareer from "@/components/PlayerCareer";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import { careerCardProps, type CareerBlock, type CareerRowEntry } from "@/lib/player-career";
import { playerPageProps, readPlayerFile } from "@/lib/player-page";
import { fakeMedia } from "./fold-helpers";
import { CLUBS, card, image } from "./player-career-helpers";
import { SAMPLE, sampleData } from "./standings-helpers";
import { playerLocks } from "./member-helpers";

vi.mock("next/navigation", async (actual) => ({
  ...(await actual<typeof import("next/navigation")>()),
  usePathname: () => "/player/moses-wright/",
}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});


const row = (season: string, club: string, games: number, numbers: Partial<CareerRowEntry> = {}): CareerRowEntry => {
  const start = Number(season.slice(1));
  return {
    season,
    season_label: `${start}-${String((start + 1) % 100).padStart(2, "0")}`,
    current: season === "E2026",
    club,
    club_name: CLUBS.some((c) => c.code === club) ? null : `${club} name`,
    games,
    minutes: 20,
    pir: 10,
    points: 8,
    rebounds: 4,
    assists: 1,
    ...numbers,
  };
};

const CAREER: CareerBlock = {
  first_season: "E2023",
  first_season_label: "2023-24",
  seasons: 4,
  clubs: 4,
  totals: { games: 91, points: 985, rebounds: 449, assists: 69 },
  average: { minutes: 19.74, pir: 13.62, points: 10.82, rebounds: 4.93, assists: 0.758 },
  rows: [
    row("E2026", "MIL", 14, { minutes: 23.54, pir: 16.64, points: 13.43, rebounds: 5.93, assists: 1.14 }),
    row("E2025", "ZAL", 42, { minutes: 23.6, pir: 17.1, points: 13.2, rebounds: 6.5, assists: 0.8 }),
    row("E2024", "MCO", 8, { minutes: 12.8, pir: 6.3, points: 5.8, rebounds: 2.6, assists: 0.6 }),
    row("E2024", "OLY", 10, { minutes: 14.0, pir: 8.0, points: 6.0, rebounds: 2.0, assists: 0.5 }),
    row("E2023", "OLY", 17, { minutes: 13.9, pir: 10.2, points: 8.1, rebounds: 2.9, assists: 0.5 }),
  ],
};
const EMPTY: CareerBlock = {
  first_season: "E2023",
  first_season_label: "2023-24",
  seasons: 0,
  clubs: 0,
  totals: { games: 0, points: 0, rebounds: 0, assists: 0 },
  average: { minutes: null, pir: null, points: null, rebounds: null, assists: null },
  rows: [],
};

const DESKTOP = ["Season", "Club", "GP", "Min", "PIR", "PTS", "REB", "AST"];
const PHONE = ["Season", "Club", "GP", "PIR", "PTS", "Min", "REB", "AST"];

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));


const headers = (section: Element) => [...section.querySelectorAll("thead th")].map((th) => th.textContent);
const cells = (tr: Element) => [...tr.querySelectorAll("td")].map((td) => td.textContent);
const body = (section: Element) => [...section.querySelectorAll("tbody tr")].map(cells);
const header = (section: Element, label: string) => [...section.querySelectorAll("thead th")].find((th) => th.textContent === label)!;

describe("the Career card", () => {
  it("is headed as the mock-up with the seasons-and-clubs chip and the five boxed numbers", () => {
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    expect(section.querySelector("h2")!.textContent).toBe("Career season by season");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("4 seasons · 4 clubs");
    const boxes = [...section.querySelectorAll(".kpis.boxed > div")].map((d) => `${d.querySelector("span")!.textContent}=${d.querySelector("b")!.textContent}`);
    expect(boxes).toEqual(["Games=91", "Points=985", "Rebounds=449", "Assists=69", "Career PIR=13.6"]);
    expect(section.querySelector(".kpis span.acc")!.textContent).toBe("Career PIR");
  });

  it("lists one row per season and club newest first, with one-decimal averages and PIR in the chip", () => {
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    expect(headers(section)).toEqual(DESKTOP);
    // A club with no crest file shows the initials placeholder before its abbreviation.
    expect(body(section)).toEqual([
      ["2026-27", "MIL", "14", "23.5", "16.6", "13.4", "5.9", "1.1"],
      ["2025-26", "ZAZAL", "42", "23.6", "17.1", "13.2", "6.5", "0.8"],
      ["2024-25", "MCMCO", "8", "12.8", "6.3", "5.8", "2.6", "0.6"],
      ["2024-25", "OLY", "10", "14.0", "8.0", "6.0", "2.0", "0.5"],
      ["2023-24", "OLY", "17", "13.9", "10.2", "8.1", "2.9", "0.5"],
    ]);
    expect(section.querySelectorAll("tbody td .pirchip")).toHaveLength(5);
  });

  it("marks only the season in progress with a dot whose hover text says so", () => {
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    const dots = [...section.querySelectorAll("tbody i.live")];
    expect(dots).toHaveLength(1);
    expect(dots[0].getAttribute("title")).toBe("Season in progress");
    expect(dots[0].closest("tr")!.querySelector("td")!.textContent).toBe("2026-27");
  });

  it("shows a current club's crest and abbreviation, and a club outside this season with the placeholder and its code", () => {
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    const club = (i: number) => section.querySelectorAll("tbody tr")[i].querySelectorAll("td")[1];
    expect(club(0).querySelector("img.crest.sm")!.getAttribute("src")).toBe("/images/clubs/mil.png");
    expect(club(1).querySelector(".crest.ph")!.textContent).toBe("ZA");
    expect(club(2).querySelector("img")).toBeNull();
    expect(club(2).querySelector(".crest.ph")!.textContent).toBe("MC");
    expect(club(2).querySelector(".who")!.lastChild!.textContent).toBe("MCO");
  });

  it("ends with the Career row of total games and career averages, and the note naming the first loaded season", () => {
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    const total = section.querySelector("tfoot tr.total")!;
    expect(cells(total)).toEqual(["Career", "average", "91", "19.7", "13.6", "10.8", "4.9", "0.8"]);
    expect(section.querySelector("p.note")!.textContent).toBe(
      "Averages per game played. A season with two clubs gets one row per club. The season with a dot is still being played, " +
        "so its row will change. Covers EuroLeague seasons from 2023-24.",
    );
  });

  it("uses the singular in the chip and the summary for one season, one club or one game", () => {
    const one = { ...CAREER, seasons: 1, clubs: 1, totals: { ...CAREER.totals, games: 1 }, rows: CAREER.rows.slice(0, 1) };
    expect(careerCardProps(one, CLUBS, image).chip).toBe("1 season · 1 club");
    expect(careerCardProps({ ...one, clubs: 2 }, CLUBS, image).chip).toBe("1 season · 2 clubs");
    expect(careerCardProps(one, CLUBS, image).summary).toBe("1 season · 1 game · 13.6 career PIR");
    expect(careerCardProps(CAREER, CLUBS, image).summary).toBe("4 seasons · 91 games · 13.6 career PIR");
  });

  it("shows only the empty text for a player with no game since the first loaded season", () => {
    const props = careerCardProps(EMPTY, CLUBS, image);
    const section = card(<PlayerCareer {...props} />);
    expect(section.querySelector(".empty-line")!.textContent).toBe("No EuroLeague games since 2023-24.");
    expect(section.querySelector("table, .kpis, .ch .cs, p.note")).toBeNull();
    expect(props.summary).toBe("No EuroLeague games since 2023-24");
  });
});

describe("sorting the Career table", () => {
  it("sorts the rows above the Career row by a column, highest first and then reversed, and marks the column", async () => {
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    const user = userEvent.setup();
    const seasons = () => body(section).map((r) => `${r[0]} ${r[1].slice(-3)}`);
    await user.click(header(section, "PIR"));
    expect(seasons()).toEqual(["2025-26 ZAL", "2026-27 MIL", "2023-24 OLY", "2024-25 OLY", "2024-25 MCO"]);
    expect(header(section, "PIR").getAttribute("aria-sort")).toBe("descending");
    await user.click(header(section, "PIR"));
    expect(seasons()[0]).toBe("2024-25 MCO");
    expect(header(section, "PIR").getAttribute("aria-sort")).toBe("ascending");
    expect(section.querySelectorAll("th[aria-sort]")).toHaveLength(1);
    expect(section.querySelector("table")!.lastElementChild!.tagName).toBe("TFOOT");
    expect(cells(section.querySelector("tfoot tr")!)[0]).toBe("Career");
  });

  it("sorts Club A to Z on the first click and Season by time", async () => {
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    const user = userEvent.setup();
    await user.click(header(section, "Club"));
    expect(body(section).map((r) => r[1].slice(-3))).toEqual(["MCO", "MIL", "OLY", "OLY", "ZAL"]);
    expect(header(section, "Club").getAttribute("aria-sort")).toBe("ascending");
    await user.click(header(section, "Season"));
    expect(body(section).map((r) => r[0])).toEqual(["2026-27", "2025-26", "2024-25", "2024-25", "2023-24"]);
    await user.click(header(section, "Season"));
    expect(body(section).map((r) => r[0])).toEqual(["2023-24", "2024-25", "2024-25", "2025-26", "2026-27"]);
  });
});

describe("the Career table on a phone", () => {
  it("puts the columns in the phone order, with every row's cells and the Career row in the same order", () => {
    fakeMedia({ width: 390 });
    const section = card(<PlayerCareer {...careerCardProps(CAREER, CLUBS, image)} />);
    expect(headers(section)).toEqual(PHONE);
    expect(body(section)[0]).toEqual(["2026-27", "MIL", "14", "16.6", "13.4", "23.5", "5.9", "1.1"]);
    expect(cells(section.querySelector("tfoot tr")!)).toEqual(["Career", "average", "91", "13.6", "10.8", "19.7", "4.9", "0.8"]);
  });
});

describe("the Career and opponents cards on the player page", () => {
  it.each([
    // Real Madrid's league is covered, so its players have the domestic card.
    ["walter-tavares", true],
    // Moses Wright's club has no covered league: no domestic card, and the opponents card fills its row.
    ["moses-wright", false],
  ])("sit in their rows for %s: Career alone at full width in row 8, the opponents card beside the domestic card when there is one", async (slug, domestic) => {
    const doc = await route(slug);
    const grids = [...doc.querySelectorAll("main .grid")];
    const rowOf = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)!.closest(".grid")!;
    const career = rowOf("pl-career");
    expect([...career.children].map((s) => s.className)).toEqual(["slot s12"]);
    expect(grids.indexOf(career)).toBe(grids.indexOf(rowOf("pl-averages")) + 1);
    const opponents = rowOf("pl-opponents");
    if (domestic) {
      expect([...opponents.children].map((s) => s.className)).toEqual(["slot s6", "slot s6"]);
      expect(opponents.children[1].querySelector('[data-fold-id="pl-domestic"]')).not.toBeNull();
    } else {
      expect([...opponents.children].map((s) => s.className)).toEqual(["slot"]);
      expect(doc.querySelector('[data-fold-id="pl-domestic"]')).toBeNull();
    }
    expect(grids.indexOf(opponents)).toBeGreaterThan(grids.indexOf(career));
  });

  it("carry the collapsible-section marking, closed, in the built HTML", async () => {
    const doc = await route("moses-wright");
    const marks = ["pl-career", "pl-opponents"].map((id) => doc.querySelector(`[data-fold-id="${id}"]`)!.getAttribute("data-fold"));
    expect(marks).toEqual(["closed", "closed"]);
  });

  it("show the career labels and at least two seasons in the built HTML of a player with earlier seasons", async () => {
    const file = readPlayerFile("moses-wright", SAMPLE);
    expect(new Set(file.career.rows.map((r) => r.season)).size).toBeGreaterThan(1);
    const doc = await route("moses-wright");
    const text = doc.body.textContent!;
    for (const label of ["Career PIR", "Covers EuroLeague seasons from 2023-24", "Against each opponent"]) expect(text).toContain(label);
    expect(doc.querySelector('#career-table i.live[title="Season in progress"]')).not.toBeNull();
    const labels = new Set([...doc.querySelectorAll("#career-table tbody tr td:first-child")].map((td) => td.textContent));
    expect(labels.size).toBeGreaterThan(1);
  });

  it("show the empty text in both cards for a player with no game in any loaded season", async () => {
    const data = sampleData();
    const idle = data.players.find((p) => readPlayerFile(p.slug, SAMPLE).career.rows.length === 0)!;
    const doc = await route(idle.slug);
    for (const id of ["pl-career", "pl-opponents"]) {
      const section = doc.querySelector(`[data-fold-id="${id}"]`)!;
      expect(section.querySelector(".empty-line")!.textContent).toBe("No EuroLeague games since 2023-24.");
      expect(section.querySelector("table")).toBeNull();
    }
  });

  it("start closed on a phone, each with its summary line from the live data, and remember the visitor's choice", () => {
    fakeMedia({ width: 390 });
    const props = playerPageProps(sampleData(), "moses-wright", image, SAMPLE)!;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const toggle = (c: HTMLElement, id: string) => c.querySelector(`[data-fold-id="${id}"] .fold-tg`) as HTMLButtonElement;
    expect(["pl-career", "pl-opponents"].map((id) => toggle(first.container, id).getAttribute("aria-expanded"))).toEqual(["false", "false"]);
    const sum = (id: string) => toggle(first.container, id).querySelector(".fold-sum")!.textContent;
    expect(sum("pl-career")).toBe(props.career.summary);
    expect(sum("pl-career")).toMatch(/^\d+ seasons? · \d+ games? · -?\d+\.\d career PIR$/);
    expect(sum("pl-opponents")).toBe(props.opponents.summary);
    expect(sum("pl-opponents")).toMatch(/^\d+ opponents? · next: .+, \d+\.\d PTS a game$/);
    toggle(first.container, "pl-career").click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container, "pl-career").getAttribute("aria-expanded")).toBe("true");
  });
});
