import { beforeEach, describe, expect, it } from "vitest";
import type { InjuryStatus } from "@/lib/site-data";
import { builtClub, clubProps, renderClub, text } from "./club-helpers";

beforeEach(() => localStorage.clear());

const KURUCS = "005713";
const HOWARD = "011948";

function injuries(props = clubProps()) {
  const view = renderClub(props);
  const card = () => view.section("cl-injuries");
  const entries = () => [...card().querySelectorAll(".irgrid > .ir")];
  const entry = (name: string) => entries().find((e) => e.querySelector(".top a")!.textContent === name)!;
  return { ...view, card, entries, entry };
}

const editEntry = (code: string, edit: (e: { status: InjuryStatus; note: string; source: { url: string | null } }) => void) =>
  clubProps("BAS", (d) => edit(d.injuries.entries.find((e) => e.player_code === code)!));

describe("the Overview's Injury report card", () => {
  it("sits between the card grid and the Roster card", () => {
    const doc = builtClub();
    const grid = doc.querySelector("#tab-overview > .ovgrid")!;
    expect(grid.nextElementSibling!.getAttribute("data-fold-id")).toBe("cl-injuries");
    expect(grid.nextElementSibling!.nextElementSibling!.getAttribute("data-fold-id")).toBe("cl-roster");
  });

  it("is headed Injury report with a link to the full report", () => {
    const { card } = injuries();
    expect(text(card().querySelector("h2"))).toBe("Injury report");
    const link = card().querySelector(".ch a.backlink")!;
    expect(link.textContent).toBe("Full report →");
    expect(link).toHaveAttribute("href", "/injuries/");
  });

  it("lists the club's entries in the exported order: status, then name", () => {
    const { entries } = injuries();
    expect(entries().map((e) => [e.querySelector(".top a")!.textContent, text(e.querySelector(".pill"))])).toEqual([
      ["Rodions Kurucs", "Out"],
      ["Markus Howard", "Not in squad"],
      ["Pedro Souza", "Not in squad"],
      ["Thierry Henry Alves De Souza", "Not in squad"],
      ["Kenneth Faried", "Expected"],
      ["Tadas Sedekerskis", "Expected"],
    ]);
  });

  it("shows the position letter, the linked name, the status pill, the applies-to line, the note and its source", () => {
    const { entry } = injuries();
    const kurucs = entry("Rodions Kurucs");
    expect(kurucs.querySelector(".ps")!.textContent).toBe("F");
    expect(kurucs.querySelector(".top a")).toHaveAttribute("href", "/player/rodions-kurucs/");
    expect(kurucs.querySelector(".pill")!.className).toBe("pill soft st-out");
    expect(kurucs.querySelector("div > .mt")!.textContent).toBe("Applies to R16");
    const note = kurucs.querySelector("p")!;
    expect(text(note)).toBe("Illness. Out of round 16. The fantasy game lists him as out. source");
    const source = note.querySelector("a.mt")!;
    expect(source.textContent).toBe("source");
    expect(source).toHaveAttribute("href", "https://basketnews.com/news-212393-euroleague-injury-report-updated.html");
    expect(source).toHaveAttribute("target", "_blank");
    expect(source).toHaveAttribute("rel", "noopener");
    expect(source).toHaveAttribute("title", "Source: basketnews.com (opens in a new tab)");
    expect(entry("Kenneth Faried").querySelector("div > .mt")!.textContent).toBe("Expected in round 16");
    expect(entry("Kenneth Faried").querySelector(".pill")!.className).toBe("pill soft st-exp");
    expect(entry("Markus Howard").querySelector(".pill")!.className).toBe("pill soft st-nis");
  });

  it("uses the status table's pill text for every status, and Uncertain for one it does not know", () => {
    const pill = (status: string) =>
      text(injuries(editEntry(KURUCS, (e) => (e.status = status as InjuryStatus))).entry("Rodions Kurucs").querySelector(".pill"));
    expect(pill("doubtful")).toBe("Doubtful");
    expect(pill("gtd")).toBe("Game-time decision");
    expect(pill("unknown")).toBe("Uncertain");
    expect(pill("hurt")).toBe("Uncertain");
  });

  it("leaves out the source link, the note, the applies-to line or the letter when the data has none", () => {
    const noSource = injuries(editEntry(KURUCS, (e) => (e.source.url = null))).entry("Rodions Kurucs");
    expect(text(noSource.querySelector("p"))).toBe("Illness. Out of round 16. The fantasy game lists him as out.");
    expect(noSource.querySelector("p a")).toBeNull();

    const noNote = injuries(editEntry(KURUCS, (e) => (e.note = ""))).entry("Rodions Kurucs");
    expect(noNote.querySelector("p")).toBeNull();
    expect(noNote.querySelector(".pill")).not.toBeNull();

    const noRound = injuries(clubProps("BAS", (d) => (d.clubPages.clubs.BAS.injuries[0].applies = null))).entry("Rodions Kurucs");
    expect(noRound.querySelector("div > .mt")).toBeNull();

    const noPosition = injuries(clubProps("BAS", (d) => (d.players.find((p) => p.code === HOWARD)!.position = null))).entry("Markus Howard");
    expect(noPosition.querySelector(".ps")!.textContent).toBe("");
  });

  it("stays when the club has nobody listed and says so", () => {
    const { card } = injuries(clubProps("BAS", (d) => (d.clubPages.clubs.BAS.injuries = [])));
    expect(card().querySelector(".irgrid")).toBeNull();
    expect(card().querySelector(".empty-line")!.textContent).toBe("No players listed.");
  });
});
