import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import PlayerRoute from "@/app/(site)/player/[slug]/page";
import PlayerAwards from "@/components/PlayerAwards";
import PlayerPage from "@/components/PlayerPage";
import { playerCards } from "@/components/PlayerCards";
import { playerPageProps, readPlayerFile } from "@/lib/player-page";
import { awardsCardProps, type AwardKey, type RoundAwardsData } from "@/lib/round-awards";
import { fakeMedia } from "./fold-helpers";
import { card, image } from "./player-career-helpers";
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

const KEYS: AwardKey[] = ["mvp", "on_fire", "guardian", "conductor", "rebounder", "best_value"];
const NAMES = ["MVP of the round", "On fire", "Guardian", "Conductor", "Rebounder", "Best value"];
const MEANINGS = ["Highest PIR", "Most points", "Most steals plus blocks", "Most assists", "Most rebounds", "Most PIR per credit"];
const HE = "012878";

/** A round where `won` lists the awards he won (shared with another player where marked "+"). */
const round = (n: number, won: string[]) => ({
  round: n,
  awards: KEYS.map((key) => {
    const mine = won.find((w) => w.replace("+", "") === key);
    const winners = mine === undefined ? ["OTHER"] : mine.endsWith("+") ? [HE, "OTHER"] : [HE];
    return { key, winners, value: key === "best_value" ? 2.5 : 20 };
  }),
});

// Guardian twice, Conductor twice (once shared), MVP once, On fire once; never Rebounder or Best value.
const DATA: RoundAwardsData = {
  value_min_minutes: 15,
  rounds: [
    round(12, ["guardian"]),
    round(13, ["mvp", "conductor+"]),
    round(14, ["guardian", "on_fire", "conductor"]),
    { round: 15, awards: KEYS.map((key) => ({ key, winners: [], value: null })) },
  ],
};

const NOTE = "Each award goes to the round's leader in one category. The meanings are our reading of the box scores, not official rules.";

const parse = (html: string) => new DOMParser().parseFromString(html, "text/html");
const route = async (slug: string) => parse(renderToStaticMarkup(await PlayerRoute({ params: Promise.resolve({ slug }) })));
const text = (el: Element | null) => el?.textContent ?? null;

describe("the Round awards card's left column", () => {
  it("lists each award he has won with how often and in which rounds, most often first, then in the fixed order", () => {
    const props = awardsCardProps(DATA, HE, "Wright", "2026-27");

    expect(props.won).toEqual([
      { name: "Guardian", meaning: "Most steals plus blocks", chip: "2× · rounds 12, 14" },
      { name: "Conductor", meaning: "Most assists", chip: "2× · rounds 13, 14" },
      { name: "MVP of the round", meaning: "Highest PIR of the round", chip: "1× · round 13" },
      { name: "On fire", meaning: "Most points", chip: "1× · round 14" },
    ]);

    const section = card(<PlayerAwards {...props} />);
    expect(text(section.querySelector(".awards > div:first-child .sub"))).toBe("Won by Wright");
    const lines = [...section.querySelectorAll(".award")].map((line) => ({
      name: line.querySelector("span")!.firstChild!.textContent,
      meaning: text(line.querySelector("small")),
      chip: text(line.querySelector(".chipv")),
    }));
    expect(lines).toEqual(props.won);
  });

  it("uses the left-column meanings for MVP and Best value", () => {
    const all = { value_min_minutes: 15, rounds: [round(3, KEYS), round(1, KEYS)] };
    const props = awardsCardProps(all, HE, "De Colo", "2026-27");

    expect(props.won.map((w) => w.meaning)).toEqual([
      "Highest PIR of the round", "Most points", "Most steals plus blocks", "Most assists", "Most rebounds",
      "Most PIR per credit (15+ minutes)",
    ]);
    expect(props.won[0].chip).toBe("2× · rounds 1, 3");
  });

  it("says there are no awards yet when he has won none", () => {
    const props = awardsCardProps(DATA, "NOBODY", "Baldwin IV", "2026-27");
    const section = card(<PlayerAwards {...props} />);

    expect(props.won).toEqual([]);
    expect(text(section.querySelector(".awards > div:first-child .sub"))).toBe("Won by Baldwin IV");
    expect(text(section.querySelector(".awards > div:first-child .empty-line"))).toBe("No round awards yet this season.");
    expect(section.querySelector(".award")).toBeNull();
  });
});

describe("the Round awards card's key and footnote", () => {
  it("shows the heading, the season, and the six tiles in the fixed order with the won ones outlined", () => {
    const section = card(<PlayerAwards {...awardsCardProps(DATA, HE, "Wright", "2026-27")} />);

    expect(text(section.querySelector("h2.ct"))).toBe("Round awards");
    expect(text(section.querySelector(".ch .cs"))).toBe("2026-27");
    expect(text(section.querySelector(".awards > div:last-child .sub"))).toBe("All six awards");
    const tiles = [...section.querySelectorAll(".awkey > div")];
    expect(tiles.map((t) => t.firstChild!.textContent)).toEqual(NAMES);
    expect(tiles.map((t) => text(t.querySelector("small")))).toEqual(MEANINGS);
    expect(tiles.map((t) => t.classList.contains("won"))).toEqual([true, true, true, true, false, false]);
  });

  it("ends the footnote with the outlined-tiles sentence only when he has won an award", () => {
    const won = card(<PlayerAwards {...awardsCardProps(DATA, HE, "Wright", "2026-27")} />);
    expect(text(won.querySelector("p.note"))).toBe(`${NOTE} Outlined tiles are the ones Wright has won.`);

    const none = card(<PlayerAwards {...awardsCardProps(DATA, "NOBODY", "Wright", "2026-27")} />);
    expect(text(none.querySelector("p.note"))).toBe(NOTE);
    expect(none.querySelector(".awkey > div.won")).toBeNull();
  });
});

describe("the Round awards card on the player page", () => {
  it("sits alone at full width in row 9, after the Career row", async () => {
    const doc = await route("moses-wright");
    const grids = [...doc.querySelectorAll("main .grid")];
    const rowOf = (id: string) => doc.querySelector(`[data-fold-id="${id}"]`)!.closest(".grid")!;
    const awards = rowOf("pl-awards");

    expect([...awards.children].map((s) => s.className)).toEqual(["slot s12"]);
    expect(grids.indexOf(awards)).toBe(grids.indexOf(rowOf("pl-career")) + 1);
    expect(grids.indexOf(rowOf("pl-opponents"))).toBe(grids.indexOf(awards) + 1);
  });

  it("stacks its two columns on a phone, left first, with the tiles in two columns", () => {
    const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");
    const phone = css.slice(css.indexOf("/*theplayerpage's\"Roundawards\"card"));

    expect(phone).toContain(".awards{display:grid;grid-template-columns:minmax(0,5fr)minmax(0,7fr)");
    expect(phone).toMatch(/@media\(max-width:720px\)\{[^}]*\.awards\{grid-template-columns:1fr\}\.awkey\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)\}/);
  });

  it("shows the card's labels, the six award names and the closed collapsible marking in the built HTML", async () => {
    const data = sampleData();
    const file = readPlayerFile("moses-wright", SAMPLE);
    expect(data.roundAwards.rounds.some((r) => r.awards.some((a) => a.winners.includes(file.code)))).toBe(true);

    const doc = await route("moses-wright");
    const section = doc.querySelector('[data-fold-id="pl-awards"]')!;
    expect(section.getAttribute("data-fold")).toBe("closed");
    const shown = section.textContent!;
    for (const label of ["Round awards", `Won by ${file.profile.surname}`, "All six awards", "our reading of the box scores", ...NAMES]) {
      expect(shown).toContain(label);
    }
    expect(section.querySelectorAll(".award").length).toBeGreaterThan(0);
  });

  it("starts closed on a phone with his won awards as the summary line, and remembers the visitor's choice", () => {
    fakeMedia({ width: 390 });
    const data = sampleData();
    const props = playerPageProps(data, "moses-wright", image, SAMPLE)!;
    const first = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    const toggle = (c: HTMLElement) => c.querySelector('[data-fold-id="pl-awards"] .fold-tg') as HTMLButtonElement;

    expect(toggle(first.container).getAttribute("aria-expanded")).toBe("false");
    const summary = toggle(first.container).querySelector(".fold-sum")!.textContent;
    expect(summary).toBe(props.awards.won.map((w) => `${w.name} ${w.chip.split(" ")[0]}`).join(" · "));
    expect(summary).toMatch(/^(MVP of the round|On fire|Guardian|Conductor|Rebounder|Best value) \d+×( · .+ \d+×)*$/);
    toggle(first.container).click();
    first.unmount();
    const again = render(<PlayerPage {...props} cards={playerCards(props, playerLocks("moses-wright"))} />);
    expect(toggle(again.container).getAttribute("aria-expanded")).toBe("true");
  });

  it("builds the summary line from the card's order, or says there are none", () => {
    expect(awardsCardProps(DATA, HE, "Wright", "2026-27").summary).toBe("Guardian 2× · Conductor 2× · MVP of the round 1× · On fire 1×");
    expect(awardsCardProps(DATA, "NOBODY", "Wright", "2026-27").summary).toBe("No round awards yet this season");
    expect(awardsCardProps({ value_min_minutes: 15, rounds: [] }, HE, "Wright", "2026-27").summary).toBe("No round awards yet this season");
  });
});
