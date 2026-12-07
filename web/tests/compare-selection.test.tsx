import { fireEvent } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { compareProps, DIARRA, editEntry, FOUR, HIFI, LLULL, renderCompare, text, VEZENKOV, WRIGHT } from "./compare-helpers";
import { noteParts } from "./note-parts";

beforeEach(() => localStorage.clear());

describe("a player who has left his club", () => {
  // Joffrey Lauvergne's Partizan registration ended on 16 November 2026 (players.json `left_club_on`).
  const LAUVERGNE = "joffrey-lauvergne";

  it("carries the same 'left' mark after the club on his slot card, in the search list and on his ranks card", () => {
    const props = compareProps();
    expect(props.players.find((p) => p.slug === LAUVERGNE)!.club.left).toBe(true);
    expect(props.players.find((p) => p.slug === WRIGHT)!.club.left).toBe(false);

    const page = renderCompare({ players: [LAUVERGNE, WRIGHT] });
    expect(text(page.slot(1).querySelector(".meta .left-club"))).toBe("left");
    expect(page.slot(2).querySelector(".meta .left-club")).toBeNull();
    const heads = page.$$(".pc-head .cs").map((s) => text(s));
    expect(heads).toContain("C · PAR · left");
    expect(heads).toContain("C · MIL");

    // John Konchar's Olympiacos registration ended on 30 November 2026; a shown player is not offered again.
    page.type(page.addBox(), "konchar");
    const option = page.options().find((o) => text(o.querySelector(".sg-name")) === "John Konchar")!;
    expect(text(option.querySelector("small"))).toBe("Olympiacos · F · left");
  });
});

describe("/compare/: the four slots and the page address", () => {
  it("has the page heading with its Login tag, and the line", () => {
    const { $ } = renderCompare();
    expect(text($(".pagehead .eyebrow"))).toBe("Tools");
    expect(text($(".pagehead h1"))).toBe("Player comparison Login");
    expect(text($(".pagehead h1 .tag-small"))).toBe("Login");
    expect(text($(".pagehead p"))).toBe("Pick up to four players to see them side by side.");
  });

  it("fills the slots from the left in address order", () => {
    const { slotNames } = renderCompare({ players: [HIFI, VEZENKOV] });
    expect(slotNames()).toEqual(["Hifi", "Vezenkov", null, null]);
  });

  it("drops unknown slugs and repeats and keeps only the first four", () => {
    const { slotNames } = renderCompare({ players: ["nobody", VEZENKOV, VEZENKOV, WRIGHT, HIFI, DIARRA, LLULL] });
    expect(slotNames()).toEqual(["Vezenkov", "Wright", "Hifi", "Diarra"]);
  });

  it("opens four empty slots with no players in the address, each with its own search box", () => {
    const { slot, slotNames, $, addBox } = renderCompare({ search: "?other=1" });
    expect(slotNames()).toEqual([null, null, null, null]);
    for (const n of [1, 2, 3, 4]) {
      expect(text(slot(n).querySelector(".ct"))).toBe("Empty slot");
      expect(slot(n).querySelector("input")).toHaveAttribute("aria-label", `Add a player to slot ${n}`);
      expect(text(slot(n).querySelector(".small"))).toBe("Type a name, then pick from the list.");
    }
    expect(text($("#slot-count"))).toBe("0 of 4 slots used. Search to fill an empty slot.");
    expect(addBox()).not.toBeDisabled();
  });

  it("shows a filled slot's photo, names, club, position, height and weight, credits and a remove button", () => {
    const { slot } = renderCompare({ players: [VEZENKOV] });
    const s = slot(1);
    expect(s.style.getPropertyValue("--c")).toBe("var(--accent)");
    expect(text(s.querySelector(".nm small"))).toBe("Sasha");
    expect(s.querySelector(".nm a")).toHaveAttribute("href", "/player/sasha-vezenkov/");
    expect(s.querySelector(".nm .swatch")).not.toBeNull();
    expect(s.querySelector(".av")).not.toBeNull();
    expect(s.querySelector(".meta .crest")).not.toBeNull();
    expect(text(s.querySelector(":scope > .meta"))).toBe("Olympiacos");
    expect(text(s.querySelector(".bot .pos"))).toBe("F");
    expect(text(s.querySelector(".bot .meta"))).toBe("F206 cm · 102 kg");
    expect(text(s.querySelector(".bignum"))).toBe("19.9credits");
    expect(s.querySelector("button.x")).toHaveAttribute("aria-label", "Remove Sasha Vezenkov");
  });

  it("tags a player Out, Doubtful, Game-time decision or Uncertain after his name; an Uncertain tag's hover gives the source's reason", () => {
    const props = compareProps((d) => {
      const code = (slug: string) => d.players.find((p) => p.slug === slug)!.code;
      const entry = (slug: string, status: "out" | "doubtful" | "gtd" | "unknown") => ({
        player_code: code(slug),
        club: d.players.find((p) => p.slug === slug)!.club,
        status,
        note: status === "unknown" ? "Coach's decision. On the injury report for round 15." : "",
        note_parts: status === "unknown" ? noteParts(status, [15], { reason: { kind: "coach" }, commented: true }) : noteParts(status),
        reason: status === "unknown" ? ("coach" as const) : ("none" as const),
        injury_type: null,
        rounds: [15],
        source: { name: "Club", url: null, kind: "report" as const },
      });
      d.injuries.entries = [entry(VEZENKOV, "out"), entry(WRIGHT, "doubtful"), entry(HIFI, "gtd"), entry(DIARRA, "unknown")];
    });
    const { slot } = renderCompare({ players: FOUR, props });
    const tag = (n: number) => slot(n).querySelector(".nm .pill");
    expect(text(tag(1))).toBe("Out");
    expect(tag(1)).toHaveClass("st-out");
    expect(text(tag(2))).toBe("Doubtful");
    expect(text(tag(3))).toBe("Game-time decision");
    expect(tag(3)).not.toHaveAttribute("title");
    expect(text(tag(4))).toBe("Uncertain");
    expect(tag(4)).toHaveClass("st-unk");
    expect(tag(4)).toHaveAttribute("title", "Coach's decision");
  });

  it("leaves out an unknown height or weight and shows — for missing credits", () => {
    const props = compareProps(
      editEntry(VEZENKOV, (e) => {
        e.height_cm = null;
        e.credits = null;
      }),
      editEntry(WRIGHT, (e) => {
        e.height_cm = null;
        e.weight_kg = null;
      }),
    );
    const { slot } = renderCompare({ players: [VEZENKOV, WRIGHT], props });
    expect(text(slot(1).querySelector(".bot .meta"))).toBe("F102 kg");
    expect(text(slot(1).querySelector(".bignum"))).toBe("—credits");
    expect(text(slot(2).querySelector(".bot .meta"))).toBe("C");
  });

  it("gives each slot its fixed colour", () => {
    const { slot } = renderCompare({ players: FOUR });
    expect([1, 2, 3, 4].map((n) => slot(n).style.getPropertyValue("--c"))).toEqual([
      "var(--accent)",
      "var(--green)",
      "var(--blue)",
      "var(--violet)",
    ]);
  });

  it("says when every slot is full and disables the add box", () => {
    const { $, addBox } = renderCompare({ players: FOUR });
    expect(text($("#slot-count"))).toBe("4 of 4 slots used. Remove a player (×) to free a slot.");
    expect(addBox()).toBeDisabled();
  });

  it("× empties that slot; the others keep their slot and colour, and the address lists the rest in slot order", () => {
    const { slot, slotNames, address, $, addBox } = renderCompare({ players: FOUR });
    fireEvent.click(slot(2).querySelector("button.x")!);
    expect(slotNames()).toEqual(["Vezenkov", null, "Hifi", "Diarra"]);
    expect(slot(3).style.getPropertyValue("--c")).toBe("var(--blue)");
    expect(address()).toBe("/compare/?players=sasha-vezenkov,nadir-hifi,aliou-diarra");
    expect(text($("#slot-count"))).toBe("3 of 4 slots used. Search to fill an empty slot.");
    expect(addBox()).not.toBeDisabled();
  });

  it("a reload of the address after a remove packs the players to the left", () => {
    const first = renderCompare({ players: FOUR });
    fireEvent.click(first.slot(1).querySelector("button.x")!);
    const search = window.location.search;
    first.unmount();
    expect(renderCompare({ search }).slotNames()).toEqual(["Wright", "Hifi", "Diarra", null]);
  });

  it("Clear all empties every slot and the address", () => {
    const { slotNames, address, $ } = renderCompare({ players: [VEZENKOV, WRIGHT] });
    fireEvent.click($("#compare-clear")!);
    expect(slotNames()).toEqual([null, null, null, null]);
    expect(address()).toBe("/compare/");
  });

  it("an add from search puts the new player in the address in slot order", () => {
    const { pick, slot, address } = renderCompare({ players: [VEZENKOV, WRIGHT, HIFI] });
    fireEvent.click(slot(1).querySelector("button.x")!);
    pick(slot(1).querySelector("input")!, "diarra", "Aliou Diarra");
    expect(address()).toBe("/compare/?players=aliou-diarra,moses-wright,nadir-hifi");
  });
});
