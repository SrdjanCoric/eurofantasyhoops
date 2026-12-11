import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "@/app/(admin)/layout";
import TeamCardRoute, { metadata as teamCardMetadata } from "@/app/(admin)/admin/team-card/page";
import SiteLayout from "@/app/(site)/layout";
import NotFound, { metadata as notFoundMetadata } from "@/app/(site)/not-found";
import GlobalNotFound, { metadata as globalNotFoundMetadata } from "@/app/global-not-found";
import { GET as robotsGet } from "@/app/robots.txt/route";
import sitemap from "@/app/sitemap";
import SiteFooter from "@/components/SiteFooter";
import SiteHeader from "@/components/SiteHeader";
import TeamCardMaker, { byPosition, pickList } from "@/components/TeamCardMaker";
import { checkHtml } from "@/lib/check-html";
import { MODE_INIT_SCRIPT } from "@/lib/theme";
import type { SiteData } from "@/lib/site-data";
import { drawCard } from "@/lib/team-card-draw";
import {
  cardTotals,
  duplicateNames,
  positionCounts,
  creditsValue,
  emptyCard,
  fileName,
  readSaved,
  syncTitle,
  teamCardData,
  type Slot,
  type TeamCard,
  type TeamCardData,
} from "@/lib/team-card";
import { sampleData } from "./standings-helpers";
import { roundInProgress } from "./status-fixtures";

const data = (edit?: (d: SiteData) => void): TeamCardData => teamCardData(sampleData(edit));
const player = (d: TeamCardData, label: string) => d.players.find((o) => o.label === label);
const coach = (d: TeamCardData, label: string) => d.coaches.find((o) => o.label === label);

describe("the team card's data, read from the site data at build time", () => {
  it("offers every player as 'Full Name (CLUB)', filling surname, club, shirt number, position, credits and next game", () => {
    const d = data();
    expect(d.players).toHaveLength(sampleData().players.length);
    // Round 16 is next; Panathinaikos host Olympiacos.
    expect(player(d, "Kendrick Nunn (PAN)")).toEqual({
      label: "Kendrick Nunn (PAN)",
      hint: "G · 14.9 cr",
      slot: { name: "Nunn", pos: "G", no: "25", club: "PAN", cr: "14.9", next: "vs OLY" },
    });
    expect(player(d, "Scottie Wilbekin (BES)")?.slot.next).toBe("@ DUB");
    expect(player(d, "Aliou Diarra (VIR)")?.slot.pos).toBe("C");
    expect(player(d, "Edwin Jackson (ASV)")?.slot.pos).toBe("F");
  });

  it("gives a player who has left his club no next game", () => {
    // Justin Anderson's Dubai registration ended on 3 December 2026; Dubai still play in round 16.
    const d = data();
    expect(player(d, "Justin Anderson (DUB)")?.slot.next).toBe("");
    expect(player(d, "Scottie Wilbekin (BES)")?.slot.next).toBe("@ DUB");
  });

  it("lists players A to Z by name, without case or accents", () => {
    const names = data().players.map((o) => o.label);
    const folded = names.map((n) => n.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase());
    expect(folded).toEqual([...folded].sort());
  });

  it("offers every named coach as 'name (CLUB)', with the name on the card cut to the surname and the coach's credits", () => {
    const d = data();
    expect(coach(d, "M. Lefevre (PRS)")).toEqual({
      label: "M. Lefevre (PRS)",
      hint: "Coach · 5.3 cr",
      slot: { name: "Lefevre", pos: "HC", no: "", club: "PRS", cr: "5.3", next: "vs MAD" },
    });
    expect(coach(d, "T. Parker (ASV)")?.slot.name).toBe("Parker");
  });

  it("leaves out a coach whose name is null", () => {
    const d = data((s) => (s.coaches[0].name = null));
    expect(d.coaches).toHaveLength(sampleData().coaches.length - 1);
    expect(d.coaches.some((o) => o.slot.club === sampleData().coaches[0].club)).toBe(false);
  });

  it("takes credits from players.json, with or without games; null credits leaves credits empty and the hint says 'no price'", () => {
    const d = data((s) => {
      // No all-players row (no game this season) but a price: the price still shows.
      s.allPlayers.players = s.allPlayers.players.filter((r) => r.code !== s.players.find((p) => p.surname === "Nunn")!.code);
      s.players.find((p) => p.surname === "Feliz")!.credits = null;
      s.coaches.find((c) => c.club === "PRS")!.credits = null;
    });
    expect(player(d, "Kendrick Nunn (PAN)")).toMatchObject({ hint: "G · 14.9 cr", slot: { cr: "14.9" } });
    expect(player(d, "Andres Feliz (MAD)")).toMatchObject({ hint: "G · no price", slot: { cr: "" } });
    expect(coach(d, "M. Lefevre (PRS)")).toMatchObject({ hint: "Coach · no price", slot: { cr: "" } });
  });

  it("writes credits with one decimal, as the game shows them", () => {
    const d = data((s) => (s.players.find((p) => p.surname === "Feliz")!.credits = 10));
    expect(player(d, "Andres Feliz (MAD)")?.slot.cr).toBe("10.0");
  });

  it("leaves position empty for a null position and number empty for a missing shirt number", () => {
    const d = data((s) => {
      const nunn = s.players.find((p) => p.surname === "Nunn")!;
      nunn.position = null;
      nunn.shirt_number = null;
    });
    expect(player(d, "Kendrick Nunn (PAN)")).toMatchObject({ hint: "– · 14.9 cr", slot: { pos: "", no: "" } });
  });

  describe("the next game of a club", () => {
    const next = (edit: (d: SiteData) => void, label = "Kendrick Nunn (PAN)") => player(data(edit), label)?.slot.next;
    const panGames = (s: SiteData) => s.games.filter((g) => g.home === "PAN" || g.away === "PAN");

    it("is the earliest unplayed game by date at or after the next round, 'vs' at home and '@' away", () => {
      // The sample's round-15 game at Besiktas is not played yet; a round before the next one does not count.
      expect(panGames(sampleData()).find((g) => g.round === 15)).toMatchObject({ played: false, home: "BES" });
      expect(next(() => {})).toBe("vs OLY");
      expect(next((s) => (s.status.next_round = 15))).toBe("@ BES");
    });

    it("skips a game with no date, and takes the earlier date, then the lower game code", () => {
      const r16 = (s: SiteData) => panGames(s).find((g) => g.round === 16)!;
      const r17 = (s: SiteData) => panGames(s).find((g) => g.round === 17)!;
      const after = (s: SiteData) => {
        const g = r17(s);
        return g.home === "PAN" ? `vs ${g.away}` : `@ ${g.home}`;
      };
      const d = sampleData();
      expect(next((s) => (r16(s).date = null))).toBe(after(d));
      expect(next((s) => (r17(s).date = "2026-12-01T00:00:00Z"))).toBe(after(d));
      expect(
        next((s) => {
          r17(s).date = r16(s).date;
          r17(s).game_code = r16(s).game_code - 1;
        }),
      ).toBe(after(d));
    });

    it("is empty when the club has no unplayed game left, or when no round is next", () => {
      expect(next((s) => panGames(s).forEach((g) => (g.played = true)))).toBe("");
      expect(next((s) => (s.status.next_round = null))).toBe("");
    });
  });

  it("dates the prices by the data's generation time in UTC", () => {
    expect(data().asOf).toBe("5 Dec 2026");
    expect(data((s) => (s.meta.generated_at = "2026-09-30T23:30:00Z")).asOf).toBe("30 Sep 2026");
    expect(data((s) => (s.meta.generated_at = "2026-12-31T23:30:00-02:00")).asOf).toBe("1 Jan 2027");
  });

  it("stays on the round in progress: its kicker, and the earliest unplayed game from that round on", () => {
    const d = data(roundInProgress);
    expect(d.example.kicker).toBe("Round 15");
    expect(player(d, "Kendrick Nunn (PAN)")?.slot.next).toBe("@ BES");
  });

  it("keeps a club's game of the round in progress once it is played, not its next round's", () => {
    const d = data((s) => {
      roundInProgress(s);
      s.games.filter((g) => g.round === 15 && (g.home === "PAN" || g.away === "PAN")).forEach((g) => (g.played = true));
    });
    expect(d.example.kicker).toBe("Round 15");
    expect(player(d, "Kendrick Nunn (PAN)")?.slot.next).toBe("@ BES");
  });

  describe("the example team", () => {
    it("is the reference's team, refilled from the current data, with the next round as its round", () => {
      const ex = data().example;
      expect(ex).toMatchObject({ title: "100-credit team", kicker: "Round 16", budget: "100", cap: 4 });
      expect([...ex.S, ...ex.X, ...ex.B, ...ex.HC].map((s) => s.name)).toEqual([
        "Nunn", "Feliz", "Tubelis", "Grigonis", "Diarra", "Madar", "Wilbekin", "Diop", "Procida", "Davidovac", "Lefevre",
      ]);
      expect(ex.S[0]).toEqual(player(data(), "Kendrick Nunn (PAN)")!.slot);
      expect(ex.HC[0]).toEqual(coach(data(), "M. Lefevre (PRS)")!.slot);
    });

    it("takes new prices, numbers and next games from the data, and keeps the reference's values for a name not found", () => {
      const ex = data((s) => {
        const nunn = s.players.find((p) => p.surname === "Nunn")!;
        nunn.shirt_number = "0";
        nunn.credits = 15.5;
        s.players = s.players.filter((p) => p.surname !== "Madar");
        s.coaches.find((c) => c.club === "PRS")!.name = "Q. Somebody";
      }).example;
      expect(ex.S[0]).toMatchObject({ no: "0", cr: "15.5" });
      expect(ex.X[0]).toEqual({ name: "Madar", pos: "G", no: "26", club: "TEL", cr: "10.6", next: "@ VIR" });
      expect(ex.HC[0]).toEqual({ name: "Lefevre", pos: "HC", no: "", club: "PRS", cr: "5.3", next: "vs MAD" });
    });

    it("has an empty round when the season is over", () => {
      expect(data((s) => (s.status.next_round = null)).example.kicker).toBe("");
    });
  });
});

const slot = (name: string, cr: string, pos = "G"): Slot => ({ name, pos, no: "", club: "", cr, next: "" });
/** A legal squad's positions in form order: 4 guards, 4 forwards, 2 centers. */
const LEGAL_POSITIONS = ["G", "G", "F", "F", "C", "F", "G", "G", "F", "C"];
/** A card with credits `crs` in the eleven slots, in form order: five starters, sixth man, four bench, coach. */
function cardWith(crs: string[], edit: Partial<TeamCard> = {}): TeamCard {
  const s = crs.map((cr, i) => slot(cr === "" && i % 2 ? "" : `P${i}`, cr, LEGAL_POSITIONS[i] ?? "G"));
  return { title: "", kicker: "", budget: "", cap: 0, S: s.slice(0, 5), X: s.slice(5, 6), B: s.slice(6, 10), HC: [{ ...s[10], pos: "HC" }], ...edit };
}

describe("the totals and checks", () => {
  const ELEVEN = ["14.9", "10.0", "13.5", "8.0", "12.9", "10.6", "9.5", "5.2", "5.2", "4.7", "5.3"];

  it("counts credits over all eleven slots, coach included, and the credits left against the budget", () => {
    const t = cardTotals(cardWith(ELEVEN, { budget: "100" }));
    expect(t.used).toBeCloseTo(99.8);
    expect(t.budget).toBe(100);
    expect(t.left).toBeCloseTo(0.2);
    expect(t.filled).toBe(11);
    expect(t.warnings).toEqual([]);
    const noCoach = cardTotals(cardWith([...ELEVEN.slice(0, 10), "0"], { budget: "100" }));
    expect(t.used - noCoach.used).toBeCloseTo(5.3);
  });

  it("shows no budget and no credits left when the budget is empty", () => {
    expect(cardTotals(cardWith(ELEVEN, { budget: "" }))).toMatchObject({ budget: null, left: null, warnings: [] });
    expect(cardTotals(cardWith(ELEVEN, { budget: " " }))).toMatchObject({ budget: null, left: null });
  });

  it("warns when credits used are above the budget, and not when they equal it", () => {
    expect(cardTotals(cardWith(ELEVEN, { budget: "99.7" })).warnings).toEqual(["The team costs more than the budget."]);
    expect(cardTotals(cardWith(ELEVEN, { budget: "99.8" })).warnings).toEqual([]);
  });

  it("warns when no captain is picked, or the captain's slot is empty", () => {
    expect(cardTotals(cardWith(ELEVEN, { cap: -1 })).warnings).toEqual(["No captain is picked."]);
    const card = cardWith(ELEVEN, { cap: 2 });
    card.S[2] = slot("", "");
    expect(cardTotals(card).warnings).toEqual(["No captain is picked."]);
    expect(cardTotals(cardWith(ELEVEN, { cap: -1, budget: "50" })).warnings).toEqual(["The team costs more than the budget.", "No captain is picked."]);
  });

  it("counts an empty or non-number credits field as 0 and counts only named slots as filled", () => {
    const card = cardWith(ELEVEN);
    card.S[0].cr = "";
    card.S[1].cr = "abc";
    card.S[2].cr = "13,5";
    card.B[3] = slot("", "");
    const t = cardTotals(card);
    expect(t.used).toBeCloseTo(99.8 - 14.9 - 10.0 - 4.7);
    expect(t.filled).toBe(10);
  });

  it("reads a credits field as a number only when it is one", () => {
    expect(["4", "4.5", " 4.5 ", "4,5", "-1", "", "  ", "abc", "4.5x", "NaN", "Infinity"].map(creditsValue)).toEqual([
      4, 4.5, 4.5, 4.5, -1, null, null, null, null, null, null,
    ]);
  });
});

describe("the download file name", () => {
  it("is round and title in lower case, each run of other characters one dash, or team-card.png", () => {
    expect(fileName({ ...emptyCard(), kicker: "Round 16", title: "100-credit team" })).toBe("round-16-100-credit-team.png");
    expect(fileName({ ...emptyCard(), kicker: "", title: "  Big  Men!! " })).toBe("big-men.png");
    expect(fileName({ ...emptyCard(), kicker: "Round 16", title: "" })).toBe("round-16.png");
    expect(fileName(emptyCard())).toBe("team-card.png");
  });
});

describe("an empty form", () => {
  it("has no text, no captain, and eleven empty slots: players at G, the coach at HC", () => {
    const card = emptyCard();
    expect(card).toMatchObject({ title: "", kicker: "", budget: "", cap: -1 });
    expect([card.S.length, card.X.length, card.B.length, card.HC.length]).toEqual([5, 1, 4, 1]);
    const blank = { name: "", no: "", club: "", cr: "", next: "" };
    expect([...card.S, ...card.X, ...card.B]).toEqual(Array(10).fill({ ...blank, pos: "G" }));
    expect(card.HC).toEqual([{ ...blank, pos: "HC" }]);
  });
});

describe("a saved team", () => {
  const example = data().example;

  it("is used when it is a whole team", () => {
    const saved = { ...emptyCard(), title: "Mine", cap: 1 };
    expect(readSaved(JSON.stringify(saved), example)).toEqual(saved);
  });

  it("is ignored for the example team when missing, unreadable or not five starters", () => {
    const four = { ...emptyCard(), S: emptyCard().S.slice(0, 4) };
    const noBench = { ...emptyCard(), B: undefined };
    for (const raw of [null, "", "{", "null", "[]", '"text"', JSON.stringify(four), JSON.stringify(noBench)]) {
      expect(readSaved(raw, example)).toEqual(example);
    }
  });
});

/** One call or property write on the stand-in canvas context. */
type Call = [string, ...unknown[]];

/**
 * A stand-in 2D context that records every method call and property write in order. Text is
 * measured as 0.55 of the font size per character, so fitting and centring behave like a canvas.
 */
function recordingContext(): { ctx: CanvasRenderingContext2D; calls: Call[] } {
  const calls: Call[] = [];
  const props: Record<string, unknown> = { font: "10px sans-serif" };
  const copy = (v: unknown) => (Array.isArray(v) ? [...v] : typeof v === "object" && v !== null ? "<object>" : v);
  const methods: Record<string, (...args: unknown[]) => unknown> = {
    measureText: (text) => ({ width: String(text).length * Number(/(\d+(?:\.\d+)?)px/.exec(String(props.font))![1]) * 0.55 }),
    createLinearGradient: (...args) => ({ addColorStop: (...stop: unknown[]) => calls.push(["addColorStop", ...stop]), args }),
  };
  const ctx = new Proxy({} as CanvasRenderingContext2D, {
    get: (_, key: string) =>
      key in props
        ? props[key]
        : (...args: unknown[]) => {
            calls.push([key, ...args.map(copy)]);
            return methods[key]?.(...args);
          },
    set: (_, key: string, value) => {
      props[key] = value;
      calls.push([`=${key}`, copy(value)]);
      return true;
    },
  });
  return { ctx, calls };
}

/** The calls our drawing makes for `card`. */
function ours(card: TeamCard): Call[] {
  const { ctx, calls } = recordingContext();
  drawCard(ctx, card);
  return calls;
}

/** The calls the approved reference page makes for `card`, run in this document with the card saved. */
function reference(card: TeamCard): Call[] {
  const html = readFileSync("../design/team-card/team-card-maker.html", "utf8");
  const doc = new DOMParser().parseFromString(html, "text/html");
  const script = doc.querySelector("script")!.textContent!;
  document.body.innerHTML = doc.body.innerHTML.replace(/<script>[\s\S]*<\/script>/, "");
  localStorage.setItem("efh-team-card-v2", JSON.stringify(card));
  const { ctx, calls } = recordingContext();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx as never);
  new Function(script)();
  return calls;
}

const texts = (calls: Call[]) => calls.filter((c) => c[0] === "fillText").map((c) => c.slice(1));

describe("the card drawing", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    document.body.innerHTML = "";
  });

  it("makes the same calls as the reference for the reference's example team", () => {
    const example = JSON.parse(/const EXAMPLE = (\{.*\});/.exec(readFileSync("../design/team-card/team-card-maker.html", "utf8"))![1]) as TeamCard;
    const theirs = reference(example);
    expect(theirs.length).toBeGreaterThan(500);
    expect(ours(example)).toEqual(theirs);
  });

  it("makes the same calls as the reference for today's example team, and for an empty form", () => {
    const example = data().example;
    expect(ours(example)).toEqual(reference(example));
    expect(ours(emptyCard())).toEqual(reference(emptyCard()));
  });

  it("makes the same calls as the reference with no budget, over budget, a long title and partial rows", () => {
    const card = data().example;
    card.budget = "";
    card.title = "A title much too long to fit on the card at its biggest size";
    card.S[1] = { ...card.S[1], pos: "C" };
    card.B[2] = { name: "", pos: "G", no: "", club: "", cr: "", next: "" };
    expect(ours(card)).toEqual(reference(card));
    expect(ours({ ...card, budget: "50" })).toEqual(reference({ ...card, budget: "50" }));
  });

  it("places each slot's shirt number, position, name, credits and next game", () => {
    const drawn = texts(ours(data().example));
    // Nunn, the first guard on the court's bottom row, and the coach in the lower panel.
    expect(drawn).toContainEqual(["25", expect.any(Number), expect.any(Number)]);
    const [, nunnX] = drawn.find((t) => t[0] === "25")!;
    const near = (x: number) => (t: unknown[]) => Math.abs((t[1] as number) - x) < 112;
    expect(drawn.filter(near(nunnX as number)).map((t) => t[0])).toEqual(expect.arrayContaining(["G", "Nunn", "14.9", " CR", "vs OLY"]));
    expect(drawn.map((t) => t[0])).toEqual(expect.arrayContaining(["HC", "Lefevre", "5.3", "vs MAD", "HEAD COACH", "6TH MAN  ·  FULL POINTS", "BENCH  ·  HALF POINTS"]));
    expect(drawn.map((t) => t[0])).toContain("EURO FANTASY HOOPS  ·  ROUND 16");
    expect(drawn.map((t) => t[0])).toContain("OF 100.0 CREDITS");
  });

  it("shows '–' and no 'CR' for a named slot whose credits are empty or not a number, and '– CR' for an empty slot", () => {
    const card = emptyCard();
    card.S[0] = { name: "Nunn", pos: "G", no: "25", club: "PAN", cr: "", next: "" };
    card.X[0] = { name: "Madar", pos: "G", no: "26", club: "TEL", cr: "abc", next: "" };
    const drawn = texts(ours(card)).map((t) => t[0]);
    // Empty starters are not on the court: Nunn, the sixth man, the coach and four bench slots are drawn.
    expect(drawn.filter((t) => t === "–")).toHaveLength(7);
    // The five empty slots keep "– CR"; the two named slots have no unit.
    expect(drawn.filter((t) => t === " CR")).toHaveLength(5);
  });

  it("draws a shirt with no number without a number, and leaves a starter with no position off the court", () => {
    const card = data().example;
    card.S[0] = { ...card.S[0], no: "" };
    card.S[4] = { ...card.S[4], pos: "" };
    const drawn = texts(ours(card)).map((t) => t[0]);
    expect(drawn).not.toContain("25");
    expect(drawn).toContain("Feliz");
    expect(drawn).not.toContain("Diarra");
    expect(drawn).not.toContain("31");
  });
});

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const type = (id: string, value: string) => fireEvent.input(field(id), { target: { value } });
/** Click into a name field and read its dropdown: each row's label and hint. */
const dropdown = (id: string) => {
  fireEvent.focus(field(id));
  return [...document.querySelectorAll("#pick-list li[role=option]")].map((li) => [li.querySelector(".n")!.textContent, li.querySelector(".m")!.textContent]);
};
const saved = () => JSON.parse(localStorage.getItem("efh-team-card-v2")!) as TeamCard;
const totalsText = () => document.getElementById("totals")!.textContent;
const checksText = () => document.getElementById("checks")!.textContent;

function renderMaker(edit?: (d: SiteData) => void) {
  const props = data(edit);
  return { props, ...render(<TeamCardMaker {...props} />) };
}

describe("the Team Card Maker form", () => {
  let drawn: Call[];
  beforeEach(() => {
    const rec = recordingContext();
    drawn = rec.calls;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(rec.ctx as never);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("is grouped like the card, with the reference's heading, fields and buttons", () => {
    renderMaker();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Team Card Maker");
    expect([...document.querySelectorAll(".panel h2")].map((h) => h.textContent)).toEqual([
      "Starting five full points, on the court",
      "Sixth man full points",
      "Bench half points",
      "Head coach",
    ]);
    expect(["S", "X", "B", "HC"].map((g) => document.querySelectorAll(`#g-${g} input[aria-label="name"]`).length)).toEqual([5, 1, 4, 1]);
    expect(document.querySelectorAll('#g-S input[type="radio"][name="cap"]')).toHaveLength(5);
    expect(document.querySelectorAll("#g-X input[type=radio], #g-B input[type=radio], #g-HC input[type=radio]")).toHaveLength(0);
    expect(document.querySelectorAll("#g-HC select")).toHaveLength(0);
    expect(screen.getAllByRole("button").map((b) => b.textContent).filter((t) => t !== "✕")).toEqual([
      "Load the example team",
      "Empty everything",
      "Download PNG",
      "Copy picture",
    ]);
    const canvas = document.getElementById("card") as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
  });

  it("a name field's dropdown offers the slot's position, most expensive first, without players in other slots; the coach slot offers the coaches", () => {
    const { props } = renderMaker();
    const pos = (document.getElementById("S0-pos") as HTMLSelectElement).value;
    const onCard = new Set(
      (["S", "X", "B"] as const).flatMap((g) =>
        [0, 1, 2, 3, 4].filter((i) => document.getElementById(`${g}${i}-name`)).map((i) => `${field(`${g}${i}-name`).value}|${field(`${g}${i}-club`).value}`),
      ),
    );
    const s0 = `${field("S0-name").value}|${field("S0-club").value}`;
    const expected = byPosition(props.players, pos).filter((o) => { const k = `${o.slot.name}|${o.slot.club}`; return k === s0 || !onCard.has(k); });
    expect(dropdown("S0-name")).toEqual(expected.map((o) => [o.label, o.hint]));
    fireEvent.blur(field("S0-name"));
    expect(document.getElementById("pick-list")).toBeNull();
    expect(dropdown("HC0-name")).toEqual(props.coaches.map((o) => [o.label, o.hint]));
  });

  it("typing narrows the dropdown by name or club code, and clicking a row fills the slot", () => {
    const { props } = renderMaker();
    fireEvent.focus(field("S1-name"));
    const club = props.players[0].slot.club;
    type("S1-name", club);
    const rows = [...document.querySelectorAll("#pick-list li[role=option] .n")].map((n) => n.textContent!);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.toLowerCase().includes(club.toLowerCase()))).toBe(true);
    fireEvent.mouseDown(document.querySelector("#pick-list li[role=option]")!);
    expect(field("S1-name").value).not.toBe(club);
    expect(field("S1-club").value).toBe(club);
    expect(document.getElementById("pick-list")).toBeNull();
  });

  it("opens with the example team on a first visit, and draws it", () => {
    renderMaker();
    expect([field("f-title").value, field("f-kicker").value, field("f-budget").value]).toEqual(["100-credit team", "Round 16", "100"]);
    expect(["S0", "X0", "B3", "HC0"].map((s) => field(`${s}-name`).value)).toEqual(["Nunn", "Madar", "Davidovac", "Lefevre"]);
    expect(field("S4-cap").checked).toBe(true);
    expect(texts(drawn).map((t) => t[0])).toContain("Nunn");
  });

  it("opens with the saved team when one is saved, and the example when the saved value is not a team", () => {
    localStorage.setItem("efh-team-card-v2", JSON.stringify({ ...emptyCard(), title: "Saved one" }));
    renderMaker();
    expect(field("f-title").value).toBe("Saved one");
    expect(field("S0-name").value).toBe("");
  });

  it("ignores a saved value with four starters", () => {
    localStorage.setItem("efh-team-card-v2", JSON.stringify({ ...emptyCard(), title: "Broken", S: emptyCard().S.slice(0, 4) }));
    renderMaker();
    expect(field("f-title").value).toBe("100-credit team");
  });

  it("fills a slot from a picked player, keeps every field editable, and saves the whole form", () => {
    renderMaker();
    act(() => fireEvent.click(screen.getByText("Empty everything")));
    type("S1-name", "Kendrick Nunn (PAN)");
    expect(["name", "pos", "no", "club", "cr", "next"].map((k) => field(`S1-${k}`).value)).toEqual(["Nunn", "G", "25", "PAN", "14.9", "vs OLY"]);
    type("S1-cr", "15.2");
    type("S1-next", "@ XYZ");
    fireEvent.change(field("S1-pos"), { target: { value: "F" } });
    expect(saved().S[1]).toEqual({ name: "Nunn", pos: "F", no: "25", club: "PAN", cr: "15.2", next: "@ XYZ" });
    type("f-title", "My team");
    expect(saved().title).toBe("My team");
  });

  it("picks by label without case, but only players in player slots and only coaches in the coach slot", () => {
    renderMaker();
    act(() => fireEvent.click(screen.getByText("Empty everything")));
    type("B0-name", "  kendrick nunn (pan) ");
    expect(field("B0-club").value).toBe("PAN");
    type("B1-name", "M. Lefevre (PRS)");
    expect(field("B1-club").value).toBe("");
    type("HC0-name", "M. Lefevre (PRS)");
    expect(["name", "club", "cr", "next"].map((k) => field(`HC0-${k}`).value)).toEqual(["Lefevre", "PRS", "5.3", "vs MAD"]);
    type("HC0-name", "Kendrick Nunn (PAN)");
    expect(field("HC0-club").value).toBe("PRS");
  });

  it("keeps typed text that matches no one, and leaves the other fields as the owner typed them", () => {
    renderMaker();
    type("S0-club", "XXX");
    type("S0-name", "Somebody New");
    expect([field("S0-name").value, field("S0-club").value, field("S0-no").value]).toEqual(["Somebody New", "XXX", "25"]);
  });

  it("gives a player with no position an empty choice '–', and a new or emptied slot G", () => {
    renderMaker((s) => (s.players.find((p) => p.surname === "Nunn")!.position = null));
    act(() => fireEvent.click(screen.getByText("Empty everything")));
    expect(field("S0-pos").value).toBe("G");
    expect([...(field("S0-pos") as unknown as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(["G", "F", "C"]);
    type("S0-name", "Kendrick Nunn (PAN)");
    const select = field("S0-pos") as unknown as HTMLSelectElement;
    expect([...select.options].map((o) => [o.value, o.textContent])).toEqual([["", "–"], ["G", "G"], ["F", "F"], ["C", "C"]]);
    expect(select.value).toBe("");
    act(() => fireEvent.click(document.querySelectorAll("#g-S button.x")[0]));
    expect(field("S0-pos").value).toBe("G");
    expect(field("S0-name").value).toBe("");
  });

  it("leaves credits empty for a player with no price, counting 0", () => {
    renderMaker((s) => (s.players.find((p) => p.surname === "Nunn")!.credits = null));
    act(() => fireEvent.click(screen.getByText("Empty everything")));
    type("S0-name", "Kendrick Nunn (PAN)");
    expect(field("S0-cr").value).toBe("");
    expect(totalsText()).toBe("Credits used0.0Slots filled1 of 11");
  });

  it("shows credits used, credits left only with a budget, slots filled, and the two warnings", () => {
    renderMaker();
    const used = cardTotals(data().example).used;
    expect(totalsText()).toBe(`Credits used${used.toFixed(1)}Credits left${(100 - used).toFixed(1)}Slots filled11 of 11`);
    expect(checksText()).toBe("");
    type("f-budget", "");
    expect(totalsText()).toBe(`Credits used${used.toFixed(1)}Slots filled11 of 11`);
    type("f-budget", "50");
    expect(document.querySelectorAll("#totals .over")).toHaveLength(2);
    expect(checksText()).toBe("The team costs more than the budget.");
    expect(document.getElementById("checks")!.className).toBe("note warn");
    act(() => fireEvent.click(document.querySelectorAll("#g-S button.x")[4]));
    expect(checksText()).toBe("The team costs more than the budget. No captain is picked.");
    expect(totalsText()).toContain("Slots filled10 of 11");
  });

  it("counts the coach's credits toward credits used", () => {
    renderMaker();
    const before = cardTotals(data().example).used;
    type("HC0-cr", "0");
    expect(totalsText()).toContain(`Credits used${(before - 5.3).toFixed(1)}`);
  });

  it("empties everything and loads the example back, without a message", () => {
    renderMaker();
    act(() => fireEvent.click(screen.getByText("Empty everything")));
    expect(saved()).toEqual(emptyCard());
    expect(field("f-title").value).toBe("");
    expect(totalsText()).toBe("Credits used0.0Slots filled0 of 11");
    act(() => fireEvent.click(screen.getByText("Load the example team")));
    expect(saved()).toEqual(data().example);
    expect(field("S0-name").value).toBe("Nunn");
    expect(document.getElementById("msg")!.textContent).toBe("");
  });

  it("redraws the card on every change", () => {
    renderMaker();
    drawn.length = 0;
    type("f-title", "New title");
    expect(texts(drawn).map((t) => t[0])).toContain("New title");
  });

  it("says where the prices come from, word for word", () => {
    renderMaker();
    expect(screen.getByText(/^Prices and next games/).textContent).toBe(
      "Prices and next games come from the site data of 5 Dec 2026. Check them against the game before you post.",
    );
  });

  describe("the picture buttons", () => {
    const blob = new Blob(["png"], { type: "image/png" });
    beforeEach(() => {
      Object.defineProperty(HTMLCanvasElement.prototype, "toBlob", {
        configurable: true,
        value(callback: (b: Blob | null) => void, kind: string) {
          expect(kind).toBe("image/png");
          callback(blob);
        },
      });
      URL.createObjectURL = vi.fn(() => "blob:card");
      URL.revokeObjectURL = vi.fn();
    });

    it("Download PNG saves the picture named from round and title", () => {
      const clicked: HTMLAnchorElement[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(this);
      });
      renderMaker();
      act(() => fireEvent.click(screen.getByText("Download PNG")));
      expect(clicked.map((a) => [a.download, a.href])).toEqual([["round-16-100-credit-team.png", "blob:card"]]);
      expect(document.getElementById("msg")!.textContent).toBe("Saved to your Downloads folder.");
    });

    it("Copy picture copies the PNG, or says the browser blocked it", async () => {
      const write = vi.fn(async (items: unknown[]) => void items);
      vi.stubGlobal("ClipboardItem", class { constructor(public items: Record<string, Blob>) {} });
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { write } });
      renderMaker();
      await act(async () => fireEvent.click(screen.getByText("Copy picture")));
      expect((write.mock.calls[0][0][0] as { items: Record<string, Blob> }).items).toEqual({ "image/png": blob });
      expect(document.getElementById("msg")!.textContent).toBe("Copied. Paste it straight into a post.");
      write.mockRejectedValueOnce(new Error("NotAllowedError"));
      await act(async () => fireEvent.click(screen.getByText("Copy picture")));
      expect(document.getElementById("msg")!.textContent).toBe("This browser blocked copying. Use Download PNG instead.");
      vi.unstubAllGlobals();
    });
  });
});

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/team-card/" }));

const SAMPLE = path.resolve("sample-data");
const parseHtml = (html: string) => new DOMParser().parseFromString(html, "text/html");
/** The admin page inside its own layout, as static HTML. */
const adminPage = () => renderToStaticMarkup(<AdminLayout>{<TeamCardRoute />}</AdminLayout>);

describe("the /admin/team-card/ page", () => {
  const dirs: string[] = [];
  afterEach(() => {
    delete process.env.SITE_DATA_DIR;
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it("has its own title and tells search engines not to index it, as the sign-in page does", () => {
    expect(teamCardMetadata).toEqual({ title: "Team Card Maker | Euro Fantasy Hoops", robots: { index: false } });
  });

  it("is a standalone page: no site header, footer, menu or theme script", () => {
    const html = adminPage();
    const doc = parseHtml(html);
    expect(doc.documentElement.getAttribute("lang")).toBe("en");
    expect(doc.querySelector("header, footer, nav, .topbar, .page")).toBeNull();
    expect(html).not.toContain(MODE_INIT_SCRIPT);
    expect(doc.querySelectorAll("script")).toHaveLength(0);
    expect([...doc.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["Team Card Maker"]);
  });

  it("uses the site's own Rubik font and its own dark look, and asks no font host for anything", () => {
    const layout = readFileSync("app/(admin)/layout.tsx", "utf8");
    expect(layout).toContain('import "../fonts.css";');
    expect(layout).not.toMatch(/site\.css|tokens\.css/);
    const css = readFileSync("app/(admin)/admin.css", "utf8");
    expect(css).toContain("color-scheme:dark");
    expect(css).toContain('--font:"Rubik"');
    const files = readdirSync("app/(admin)", { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
    for (const f of files) expect(readFileSync(path.join(f.parentPath, f.name), "utf8")).not.toMatch(/googleapis|gstatic/);
  });

  it("reads the site data the build reads (SITE_DATA_DIR), and puts what the form needs into the page", () => {
    expect(parseHtml(adminPage()).querySelector("#f-title")!.getAttribute("value")).toBe("100-credit team");
    const dir = mkdtempSync(path.join(tmpdir(), "efh-admin-"));
    dirs.push(dir);
    cpSync(SAMPLE, dir, { recursive: true });
    const meta = JSON.parse(readFileSync(path.join(dir, "meta.json"), "utf8"));
    writeFileSync(path.join(dir, "meta.json"), JSON.stringify({ ...meta, generated_at: "2027-01-09T10:00:00Z" }));
    const status = JSON.parse(readFileSync(path.join(dir, "status.json"), "utf8"));
    writeFileSync(path.join(dir, "status.json"), JSON.stringify({ ...status, next_round: 18 }));
    process.env.SITE_DATA_DIR = dir;
    const doc = parseHtml(adminPage());
    expect(doc.querySelector(".editor .note")!.textContent).toBe(
      "Prices and next games come from the site data of 9 Jan 2027. Check them against the game before you post.",
    );
    expect(doc.querySelector("#f-kicker")!.getAttribute("value")).toBe("Round 18");
    // The name lists are built in the browser when a field is clicked, not written into the page.
    expect(doc.querySelector("datalist")).toBeNull();
  });

  it("is not linked from the header or the footer, and is not in the sitemap", () => {
    for (const html of [renderToStaticMarkup(<SiteHeader season="2026-27" />), renderToStaticMarkup(<SiteFooter />)]) {
      // The language menu repeats the address of the page it is on; the admin pages never show it.
      expect(parseHtml(html).querySelectorAll('a[href*="admin"]:not(.langmenu a)')).toHaveLength(0);
    }
    expect(sitemap().filter((e) => e.url.includes("/admin"))).toEqual([]);
  });

  it("is kept out by the robots rules", async () => {
    expect((await robotsGet().text()).split("\n")).toContain("Disallow: /admin/");
  });
});

describe("the not-found page with the admin pages' own layout", () => {
  it("is the site's not-found page inside the site layout, header, footer and theme script included", () => {
    expect(renderToStaticMarkup(<GlobalNotFound />)).toBe(
      renderToStaticMarkup(
        <SiteLayout notFound>
          <NotFound />
        </SiteLayout>,
      ),
    );
    expect(renderToStaticMarkup(<GlobalNotFound />)).toContain(MODE_INIT_SCRIPT);
    expect(globalNotFoundMetadata).toEqual(notFoundMetadata);
  });
});

describe("check:html on admin pages", () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  /** An output folder with the admin page (head tags as Next writes them) and a sitemap of `listed`. */
  function build(head: string, body = adminPage(), listed: string[] = []): string {
    const dir = mkdtempSync(path.join(tmpdir(), "efh-admin-out-"));
    dirs.push(dir);
    mkdirSync(path.join(dir, "admin/team-card"), { recursive: true });
    writeFileSync(path.join(dir, "admin/team-card/index.html"), `<!DOCTYPE html>${withHead(body, head)}`);
    const urls = listed.map((u) => `<url><loc>https://eurofantasyhoops.com${u}</loc></url>`).join("");
    writeFileSync(path.join(dir, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`);
    return dir;
  }
  const withHead = (html: string, head: string) => html.replace('<html lang="en">', `<html lang="en"><head>${head}</head>`);
  const HEAD = '<title>Team Card Maker | Euro Fantasy Hoops</title><meta name="robots" content="noindex"/>';
  const failures = async (dir: string) => (await checkHtml(dir)).map((f) => [f.file, f.rule]);

  it("accepts an admin page with a title, one heading and the do-not-index tag, without footer line, description, canonical or share tags", async () => {
    expect(await checkHtml(build(HEAD))).toEqual([]);
  });

  it("requires the do-not-index tag, a title and one heading, and keeps admin pages out of the sitemap", async () => {
    const F = "admin/team-card/index.html";
    expect(await failures(build("<title>Team Card Maker | Euro Fantasy Hoops</title>"))).toEqual([[F, "do not index"]]);
    expect(await failures(build('<meta name="robots" content="noindex"/>'))).toEqual([[F, "title"]]);
    expect(await failures(build(HEAD, adminPage().replace("</main>", "<h1>Two</h1></main>")))).toEqual([[F, "heading"]]);
    expect(await failures(build(HEAD, adminPage(), ["/admin/team-card/"]))).toEqual([[F, "sitemap"]]);
  });

  it("knows an admin page at any depth under /admin/", async () => {
    const dir = build(HEAD);
    mkdirSync(path.join(dir, "admin/other"), { recursive: true });
    writeFileSync(path.join(dir, "admin/other/index.html"), `<!DOCTYPE html>${withHead(adminPage(), '<title>Other | Euro Fantasy Hoops</title><meta name="robots" content="noindex"/>')}`);
    expect(await checkHtml(dir)).toEqual([]);
  });
});

describe("picking a player by position", () => {
  it("lists only that position's players, most expensive first", () => {
    const d = data();
    for (const pos of ["G", "F", "C"]) {
      const list = byPosition(d.players, pos);
      expect(list.length).toBeGreaterThan(0);
      expect(list.every((o) => o.slot.pos === pos)).toBe(true);
      const credits = list.map((o) => Number.parseFloat(o.slot.cr) || 0);
      expect(credits).toEqual([...credits].sort((a, b) => b - a));
    }
    const total = ["G", "F", "C"].reduce((n, pos) => n + byPosition(d.players, pos).length, 0);
    expect(total).toBe(d.players.filter((o) => ["G", "F", "C"].includes(o.slot.pos)).length);
  });

  it("pickList: every player when the slot has no position, most expensive first; the typed text narrows it", () => {
    const d = data();
    const all = pickList(d, "X", "", "", () => false);
    expect(all).toHaveLength(d.players.length);
    const credits = all.map((o) => Number.parseFloat(o.slot.cr) || 0);
    expect(credits).toEqual([...credits].sort((a, b) => b - a));
    const q = d.players[0].slot.club.toLowerCase();
    expect(pickList(d, "X", "", q, () => false).every((o) => o.label.toLowerCase().includes(q))).toBe(true);
    expect(pickList(d, "HC", "HC", "", () => false)).toEqual(d.coaches);
  });
});

describe("the game's squad limits on the card", () => {
  const ELEVEN = ["14.9", "10.0", "13.5", "8.0", "12.9", "10.6", "9.5", "5.2", "5.2", "4.7", "5.3"];

  it("a legal squad of 4 guards, 4 forwards and 2 centers gets no limit warning", () => {
    const card = cardWith(ELEVEN);
    expect(positionCounts(card)).toEqual({ G: 4, F: 4, C: 2 });
    expect(cardTotals(card).warnings).toEqual([]);
  });

  it("warns when a position goes over its limit", () => {
    const card = cardWith(ELEVEN);
    card.B[3] = { ...card.B[3], pos: "C" };
    card.X[0] = { ...card.X[0], pos: "C" };
    expect(positionCounts(card)).toEqual({ G: 4, F: 3, C: 3 });
    expect(cardTotals(card).warnings).toContain("Too many centers: 3 (the game allows 2).");
  });

  it("warns when the same player is in two slots, and not for two players of the same name at different clubs", () => {
    const card = cardWith(ELEVEN);
    card.B[0] = { ...card.S[0] };
    expect(duplicateNames(card)).toEqual(["P0"]);
    expect(cardTotals(card).warnings).toContain("P0 is in the team twice.");
    card.B[0] = { ...card.S[0], club: "OTHER" };
    expect(duplicateNames(card)).toEqual([]);
  });

  it("disables a full position in the other slots' position menus, and drops picked players from the name lists", () => {
    const { props } = renderMaker();
    const g = byPosition(props.players, "G");
    const c = byPosition(props.players, "C");
    // Fill both center slots: S4 and B3 become centers with real centers picked.
    fireEvent.change(document.getElementById("S4-pos")!, { target: { value: "C" } });
    type("S4-name", c[0].label);
    fireEvent.change(document.getElementById("B3-pos")!, { target: { value: "C" } });
    type("B3-name", c[1].label);
    const centerOption = (id: string) => document.querySelector(`#${id}-pos option[value="C"]`) as HTMLOptionElement;
    expect(centerOption("S0").disabled).toBe(true);
    expect(centerOption("S4").disabled).toBe(false);
    const listed = (id: string) => dropdown(id).map(([label]) => label);
    expect(listed("S0-name")).not.toContain(c[0].label);
    fireEvent.blur(field("S0-name"));
    fireEvent.change(document.getElementById("X0-pos")!, { target: { value: "C" } });
    expect(listed("X0-name")).not.toContain(c[1].label);
    fireEvent.blur(field("X0-name"));
    expect(listed("S4-name")).toContain(c[0].label);
    fireEvent.blur(field("S4-name"));
    expect(g.length).toBeGreaterThan(0);
  });
});

describe("the card's title follows its budget", () => {
  const base = (title: string, budget: string) => ({ ...emptyCard(), title, budget });

  it("a '<number>-credit team' title takes the budget's number", () => {
    expect(syncTitle(base("100-credit team", "105")).title).toBe("105-credit team");
    expect(syncTitle(base("100-credit team", "109.5")).title).toBe("109.5-credit team");
    expect(syncTitle(base("110-Credits Team", "115")).title).toBe("115-Credits Team");
  });

  it("leaves a custom title, an empty budget and an unreadable budget alone", () => {
    expect(syncTitle(base("My wildcard team", "105")).title).toBe("My wildcard team");
    expect(syncTitle(base("100-credit team", "")).title).toBe("100-credit team");
    expect(syncTitle(base("100-credit team", "abc")).title).toBe("100-credit team");
  });

  it("changing the budget in the form changes the title field and the saved card", () => {
    renderMaker();
    expect(field("f-title").value).toMatch(/-credit team$/);
    type("f-budget", "110");
    expect(field("f-title").value).toBe("110-credit team");
    expect(saved().title).toBe("110-credit team");
    type("f-title", "Double round team");
    type("f-budget", "115");
    expect(field("f-title").value).toBe("Double round team");
  });
});
