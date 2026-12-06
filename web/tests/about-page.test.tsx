import { rmSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import AboutRoute, { metadata } from "@/app/(site)/about/page";
import { checkHtml } from "@/lib/check-html";
import { sitemapPaths } from "@/lib/sitemap";
import { sampleData } from "./standings-helpers";
import { builtTextPage, layoutHtml, parse, squash } from "./text-page-helpers";

// These tests cover predictions, which the site hides; they keep the code tested for when they come back.
vi.mock("@/lib/predictions", () => ({ SHOW_PREDICTIONS: true }));

vi.mock("next/navigation", () => ({ usePathname: () => "/about/" }));

const SITE = "https://eurofantasyhoops.com";
const page = () => parse(layoutHtml(<AboutRoute />));
const main = () => page().querySelector("main")!;

/** The text of the top-level section headed `heading`. */
function section(heading: string): string {
  const found = [...main().querySelectorAll("section")].find((s) => squash(s.querySelector("h2")?.textContent) === heading);
  return squash(found?.textContent);
}

/** Each formula of "Our own numbers": its heading, its label and its text. */
function formulas(): { heading: string; label: string; text: string }[] {
  return [...main().querySelectorAll("[data-formula]")].map((f) => ({
    heading: squash(f.querySelector("h3")?.textContent),
    label: squash(f.querySelector(".tag-small")?.textContent),
    text: squash(f.textContent),
  }));
}
const formula = (heading: string) => formulas().find((f) => f.heading === heading)?.text ?? "";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("the about page", () => {
  it("has its title, description and canonical address", () => {
    expect(metadata.title).toBe("About the numbers | Euro Fantasy Hoops");
    expect(metadata.description).toBe(
      "Where the numbers on Euro Fantasy Hoops come from and how our own ratings are worked out, in plain English.",
    );
    expect(metadata.alternates?.canonical).toBe(`${SITE}/about/`);
  });

  it("has one heading, About the numbers, and the normal header and footer without the status bar", () => {
    const doc = page();
    expect([...doc.querySelectorAll("h1")].map((h) => squash(h.textContent))).toEqual(["About the numbers"]);
    expect(doc.querySelector("header")).not.toBeNull();
    expect(doc.querySelector("footer .legal")).not.toBeNull();
    expect(doc.querySelector('.statusbar, [aria-label="Fixtures"]')).toBeNull();
  });

  it("has the four sections in order", () => {
    expect([...main().querySelectorAll("section > h2, section > .ch > h2")].map((h) => squash(h.textContent))).toEqual([
      "Where the data comes from",
      "Fantasy points",
      "Our own numbers",
      "What these numbers are not",
    ]);
  });

  it("names the data sources, the update rhythm and that the site is not affiliated", () => {
    const text = section("Where the data comes from");
    for (const phrase of [
      "EuroLeague's public data feed",
      "box scores",
      "EuroLeague Fantasy Challenge",
      "prices and ownership",
      "sources each injury entry links to",
      "after every game day",
      "prices after each round",
      "not affiliated",
    ]) {
      expect(text).toContain(phrase);
    }
  });

  it("says fantasy points are the game's own scores, and where they are worked out from the box score", () => {
    const text = section("Fantasy points");
    expect(text).toContain("the fantasy game's own score");
    expect(text).toContain("Until the game has scored a game, we work that game's points out from the official box score");
    expect(text).toContain("PIR");
    expect(text).toContain("10% of its size");
  });

  it("lists every formula of ours in order, each labelled Our formula", () => {
    expect(formulas().map((f) => f.heading)).toEqual([
      "Difficulty for a club",
      "Difficulty for a position",
      "Player difficulty and “vs average”",
      "Defence vs position",
      "Player roles",
      "Consistency numbers",
      "Round awards",
      "Expected points for the next three rounds",
      "Price radar: expected price changes",
      "Team advanced numbers",
      "Game projection",
    ]);
    expect(new Set(formulas().map((f) => f.label))).toEqual(new Set(["Our formula"]));
  });

  it("explains the club difficulty: opponent Elo with home advantage, league fifths, 29 rating points a point", () => {
    const text = formula("Difficulty for a club");
    for (const phrase of ["1 (easiest) to 5 (hardest)", "Elo", "100 rating points", "fifth", "29 rating points"]) expect(text).toContain(phrase);
  });

  it("explains the position difficulty: regulars of 10 minutes, half the home gap, every club's next five games", () => {
    const text = formula("Difficulty for a position");
    for (const phrase of ["10 minutes or more", "half", "next five games", "fifth"]) expect(text).toContain(phrase);
  });

  it("explains player difficulty with K = 0.62 and the level cut-offs +8, +2, -3.5, -9", () => {
    const text = formula("Player difficulty and “vs average”");
    for (const phrase of ["0.62", "+8%", "+2%", "−3.5%", "−9%", "next five games", "fewer than 3 games"]) expect(text).toContain(phrase);
  });

  it("explains defence vs position: points per game by position, rank 1 the softest", () => {
    const text = formula("Defence vs position");
    for (const phrase of ["guards, forwards and centers", "per game", "Rank 1 gives up the most", "softest"]) expect(text).toContain(phrase);
  });

  it("explains roles and consistency with their real thresholds", () => {
    const roles = formula("Player roles");
    for (const phrase of ["fewer than 4 games", "9 minutes", "23.5%", "15 points", "4.3 assists", "33%", "5.5 rebounds", "40%", "0.44"]) {
      expect(roles).toContain(phrase);
    }
    for (const label of ["Go-to scorer", "Creator", "Inside scorer", "Shooter", "Role player"]) expect(roles).toContain(label);
    const consistency = formula("Consistency numbers");
    for (const phrase of ["standard deviation", "fewer than 5 games", "fewer than 8 games", "Small sample"]) expect(consistency).toContain(phrase);
  });

  it("explains the six round awards and Best value's 15 minutes", () => {
    const text = formula("Round awards");
    for (const phrase of ["MVP", "On fire", "Guardian", "Conductor", "Rebounder", "Best value", "15 minutes", "shared"]) expect(text).toContain(phrase);
  });

  it("explains expected points: minutes, PIR per minute, win chance, the win bonus and injuries", () => {
    const text = formula("Expected points for the next three rounds");
    for (const phrase of ["minutes", "PIR per minute", "chance to win", "10% win bonus", "Doubtful", "Out"]) expect(text).toContain(phrase);
  });

  it("explains the price radar's fitted rule, its floor and when it is shown", () => {
    const text = formula("Price radar: expected price changes");
    for (const phrase of ["slope", "k × price", "0.1 credits", "4.0", "300", "90%", "break-even"]) expect(text).toContain(phrase);
  });

  it("explains the team numbers: possessions, ratings per 100 possessions and the shares", () => {
    const text = formula("Team advanced numbers");
    for (const phrase of ["0.44", "per 100 possessions", "Pace", "eFG%", "TOV%", "OREB%", "DREB%", "free-throw rate"]) expect(text).toContain(phrase);
  });

  it("explains the game projection: average pace, averaged ratings, the win-chance margin and summed expected points", () => {
    const text = formula("Game projection");
    for (const phrase of ["average of the two clubs' pace", "offensive rating", "defensive rating", "expected margin", "win chance", "expected points"]) {
      expect(text).toContain(phrase);
    }
  });

  it("says what the numbers are not", () => {
    const text = section("What these numbers are not");
    expect(text).toContain("estimates");
    expect(text).toContain("games played so far");
    expect(text).toContain("do not guarantee");
  });

  it("is reached from the footer and listed in the sitemap", () => {
    expect([...page().querySelectorAll("footer a")].filter((a) => a.getAttribute("href") === "/about/").map((a) => a.textContent)).toEqual([
      "About the numbers",
    ]);
    expect(sitemapPaths(sampleData())).toContain("/about/");
  });

  it("passes every check:html rule as a known page type", () => {
    const dir = builtTextPage("/about/", metadata, <AboutRoute />);
    dirs.push(dir);
    expect(checkHtml(dir)).toEqual([]);
  });
});
