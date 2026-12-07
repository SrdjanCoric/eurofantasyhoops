import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { BoxScoreCounts, BoxScoreFile, BoxScoreRow } from "@/lib/site-data";
import { hintText } from "./hint-helpers";
import { builtMatch, FINAL, matchProps, renderMatch, text } from "./match-helpers";

beforeEach(() => localStorage.clear());

// Virtus 83 Partizan 89 in the sample; the rows are the sample's box-scores/E2026-149.json.
const HOME = "mt-box-vir";
const AWAY = "mt-box-par";
const COLUMNS = ["Player", "Min", "Pts", "2P", "3P", "FT", "Reb", "OReb", "DReb", "Ast", "Stl", "TO", "Blk", "PF", "FD", "+/−", "PIR", "Fantasy pts"];
const PHONE_COLUMNS = ["Player", "Fantasy pts", "PIR", "Pts", "Min", "2P", "3P", "FT", "Reb", "OReb", "DReb", "Ast", "Stl", "TO", "Blk", "PF", "FD", "+/−"];
const VIRTUS = [
  "Aliou Diarra",
  "Mouhamet Diouf",
  "Awudu Abass",
  "Derrick Alston Jr.",
  "Wendell Moore",
  "Kevin Kokila",
  "Kessler Edwards",
  "Daniel Hackett",
  "Trent Frazier",
  "Rasheed Bello",
  "Marcus Carr",
  "Tommaso Baldasso",
];
const FOOT = "S = starter; players who did not play are not listed.";

const card = (root: Document | HTMLElement, id = HOME) => root.querySelector(`[data-fold-id="${id}"]`) as HTMLElement;
const heads = (el: HTMLElement) => [...el.querySelectorAll("thead th")].map((th) => text(th));
const names = (el: HTMLElement) => [...el.querySelectorAll("tbody tr td:first-child a")].map((a) => text(a));
const cells = (tr: Element) => [...tr.querySelectorAll("td")].map((td) => text(td));
const th = (el: HTMLElement, label: string) => [...el.querySelectorAll("thead th")].find((h) => text(h) === label) as HTMLElement;
const noBox = (side: "home" | "away") => (box: BoxScoreFile) => {
  box[side].players = null;
  box[side].team = null;
};

describe("a club's box score", () => {
  it("is one card per club, home club first, each headed with the club's short name", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(text(card(doc).querySelector("h2"))).toBe("Virtus box score");
    expect(text(card(doc, AWAY).querySelector("h2"))).toBe("Partizan box score");
    expect(card(doc).querySelector("h2 .crest")).not.toBeNull();
    expect(heads(card(doc))).toEqual(COLUMNS);
  });

  it("lists the players who played in the default order: fantasy points, then PIR, then minutes, highest first", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(names(card(doc))).toEqual(VIRTUS);
    expect(names(card(doc, AWAY)).slice(0, 3)).toEqual(["Carlik Jones", "Kyle Allman", "Ethan Thompson"]);
    expect(th(card(doc), "Fantasy pts").getAttribute("aria-sort")).toBe("descending");
  });

  it("shows each line's own numbers: minutes and seconds, made–attempted shots, PIR in a chip and bold fantasy points", () => {
    const doc = builtMatch(matchProps(FINAL));
    const [diarra, diouf] = [...card(doc).querySelectorAll("tbody tr")];
    expect(cells(diarra)).toEqual(["Aliou Diarra", "20:36", "21", "7–9", "0–0", "7–7", "8", "4", "4", "1", "1", "0", "0", "3", "6", "+5", "32", "32.0"]);
    expect(diarra.querySelector("td:first-child a")!.getAttribute("href")).toBe("/player/aliou-diarra/");
    expect(diarra.querySelector(".starter")).toBeNull();
    expect(text(diarra.querySelector(".pirchip"))).toBe("32");
    expect(diarra.querySelector("td:last-child b")!.textContent).toBe("32.0");
    expect(cells(diouf)[0]).toBe("Mouhamet Diouf S");
    expect(text(diouf.querySelector(".starter"))).toBe("S");
    const vildoza = [...card(doc, AWAY).querySelectorAll("tbody tr")].at(-1)!;
    expect(cells(vildoza)).toEqual(["Luca Vildoza", "8:21", "0", "0–1", "0–1", "0–0", "0", "0", "0", "1", "0", "0", "0", "0", "0", "+6", "−1", "−0.9"]);
    expect(cells(diouf)[15]).toBe("−11");
    // Negative numbers take the true minus sign, as everywhere else on the site.
    expect(cells(vildoza).join(" ")).not.toMatch(/-\d/);
  });

  it('ends with a "Team" row of the league\'s team total, Min and Fantasy pts left empty and a dash for plus-minus', () => {
    const doc = builtMatch(matchProps(FINAL));
    const team = card(doc).querySelector("tfoot tr")!;
    expect(cells(team)).toEqual(["Team", "", "83", "23–43", "6–25", "19–24", "32", "12", "20", "12", "6", "9", "3", "24", "26", "–", "82", ""]);
    expect(card(doc).querySelector(".mt-note")!.textContent).toBe("Team row: the league's team total.");
  });

  it("shows a dash for a plus-minus the feed did not give and for a number an older export does not have", () => {
    const doc = builtMatch(
      matchProps(FINAL, undefined, (box) => {
        box.home.players![0].plus_minus = null;
        const old = box.home.players![1] as Partial<BoxScoreRow>;
        for (const key of ["fouls", "fouls_drawn", "off_rebounds", "def_rebounds", "plus_minus"] as const) delete old[key];
        const team = box.home.team as Partial<BoxScoreCounts>;
        for (const key of ["fouls", "fouls_drawn", "off_rebounds", "def_rebounds"] as const) delete team[key];
      }),
    );
    const [diarra, diouf] = [...card(doc).querySelectorAll("tbody tr")];
    expect(cells(diarra)[15]).toBe("–");
    expect(cells(diarra)[13]).toBe("3");
    expect([6, 7, 8, 13, 14, 15].map((i) => cells(diouf)[i])).toEqual(["5", "–", "–", "–", "–", "–"]);
    expect(cells(card(doc).querySelector("tfoot tr")!).slice(7, 16)).toEqual(["–", "–", "12", "6", "9", "3", "–", "–", "–"]);
  });

  it("shows a dash for a PIR or fantasy points the build's accuracy checks hid", () => {
    const doc = builtMatch(
      matchProps(FINAL, undefined, (box) => {
        box.home.players![0].pir = null;
        box.home.players![0].fantasy_points = null;
      }),
    );
    const diarra = [...card(doc).querySelectorAll("tbody tr")].find((tr) => cells(tr)[0] === "Aliou Diarra")!;
    expect(cells(diarra).slice(16)).toEqual(["–", "–"]);
    expect(diarra.querySelector(".pirchip")).toBeNull();
  });

  it("has the footnote under the second card, and says on the Fantasy pts heading's hover (long-press) whose scores they are", () => {
    const doc = builtMatch(matchProps(FINAL));
    const fpt = [...card(doc).querySelectorAll("thead th")].find((th) => text(th) === "Fantasy pts")!;
    expect(hintText(fpt)).toBe("The fantasy game's own scores");
    const foot = card(doc, AWAY).nextElementSibling!;
    expect(foot.matches("p.foot")).toBe(true);
    expect(text(foot)).toBe(FOOT);
  });

  it("shows the not-arrived line in place of the table when the club has no box score yet", () => {
    const doc = builtMatch(matchProps(FINAL, undefined, noBox("home")));
    expect(card(doc).querySelector("table")).toBeNull();
    expect(text(card(doc).querySelector("p"))).toBe("The box score has not arrived yet.");
    expect(card(doc, AWAY).querySelector("table")).not.toBeNull();
  });
});

describe("sorting a box score", () => {
  it("sorts by a clicked column highest first, reverses on a second click, and keeps the Team row last", () => {
    const { container } = renderMatch(matchProps(FINAL));
    const home = card(container);
    fireEvent.click(th(home, "Pts"));
    expect(names(home)).toEqual([
      "Aliou Diarra",
      "Wendell Moore",
      "Derrick Alston Jr.",
      "Trent Frazier",
      "Mouhamet Diouf",
      "Kessler Edwards",
      "Awudu Abass",
      "Daniel Hackett",
      "Kevin Kokila",
      "Rasheed Bello",
      "Marcus Carr",
      "Tommaso Baldasso",
    ]);
    expect(th(home, "Pts").getAttribute("aria-sort")).toBe("descending");
    expect(th(home, "Fantasy pts").hasAttribute("aria-sort")).toBe(false);
    fireEvent.click(th(home, "Pts"));
    expect(names(home)[0]).toBe("Tommaso Baldasso");
    expect(names(home).at(-1)).toBe("Aliou Diarra");
    expect(th(home, "Pts").getAttribute("aria-sort")).toBe("ascending");
    expect(cells(home.querySelector("tfoot tr")!)[0]).toBe("Team");
    expect(home.querySelectorAll("tbody tr")).toHaveLength(12);
  });

  it("sorts made–attempted columns by makes, then attempts", () => {
    const { container } = renderMatch(matchProps(FINAL));
    const home = card(container);
    fireEvent.click(th(home, "3P"));
    expect(names(home)).toEqual([
      "Trent Frazier",
      "Wendell Moore",
      "Kessler Edwards",
      "Awudu Abass",
      "Derrick Alston Jr.",
      "Tommaso Baldasso",
      "Mouhamet Diouf",
      "Marcus Carr",
      "Aliou Diarra",
      "Kevin Kokila",
      "Daniel Hackett",
      "Rasheed Bello",
    ]);
  });

  it("sorts by plus-minus with a missing one last either way", () => {
    const { container } = renderMatch(
      matchProps(FINAL, undefined, (box) => {
        box.home.players![0].plus_minus = null;
      }),
    );
    const home = card(container);
    fireEvent.click(th(home, "+/−"));
    expect(names(home)[0]).toBe("Awudu Abass");
    expect(names(home).at(-1)).toBe("Aliou Diarra");
    fireEvent.click(th(home, "+/−"));
    expect(names(home)[0]).toBe("Daniel Hackett");
    expect(names(home).at(-1)).toBe("Aliou Diarra");
  });

  it("sorts by minutes on the seconds played, and by player A to Z on the first click", () => {
    const { container } = renderMatch(matchProps(FINAL));
    const home = card(container);
    fireEvent.click(th(home, "Min"));
    expect(names(home).slice(0, 3)).toEqual(["Trent Frazier", "Aliou Diarra", "Kessler Edwards"]);
    fireEvent.click(th(home, "Player"));
    expect(names(home)).toEqual([...VIRTUS].sort((a, b) => a.localeCompare(b)));
    expect(th(home, "Player").getAttribute("aria-sort")).toBe("ascending");
  });
});

describe("the box scores on a phone", () => {
  it("put Fantasy pts, PIR, Pts and Min right after the pinned Player column", () => {
    const { section } = renderMatch(matchProps(FINAL), 400);
    expect(heads(section(HOME)!)).toEqual(PHONE_COLUMNS);
    const first = cells(section(HOME)!.querySelector("tbody tr")!);
    expect(first.slice(0, 5)).toEqual(["Aliou Diarra", "32.0", "32", "21", "20:36"]);
    expect(cells(section(HOME)!.querySelector("tfoot tr")!).slice(0, 5)).toEqual(["Team", "", "82", "83", ""]);
    expect(cells(section(HOME)!.querySelector("tfoot tr")!).slice(-4)).toEqual(["3", "24", "26", "–"]);
    expect(section(HOME)!.querySelector(".tw > table.dt")).not.toBeNull();
  });

  it("start open for the home club and closed for the away club, as built and once loaded", () => {
    const doc = builtMatch(matchProps(FINAL));
    expect(["mt-final", HOME, AWAY].map((id) => card(doc, id).getAttribute("data-fold"))).toEqual(["open", "open", "closed"]);
    const { section } = renderMatch(matchProps(FINAL), 400);
    expect(section(HOME)!.classList.contains("is-shut")).toBe(false);
    expect(section(AWAY)!.classList.contains("is-shut")).toBe(true);
  });

  it("show the default order's top player as the summary line while closed", () => {
    const { section } = renderMatch(matchProps(FINAL), 400);
    expect(section(HOME)!.querySelector(".fold-sum")!.textContent).toBe("Diarra 32.0 fantasy pts · 32 PIR");
    expect(section(AWAY)!.querySelector(".fold-sum")!.textContent).toBe("Jones 31.9 fantasy pts · 29 PIR");
  });

  it("say the box score has not arrived in the summary when there is none", () => {
    const { section } = renderMatch(matchProps(FINAL, undefined, noBox("away")), 400);
    expect(section(AWAY)!.querySelector(".fold-sum")!.textContent).toBe("Box score not arrived yet");
  });
});
