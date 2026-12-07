import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import PlayerHeader from "@/components/PlayerHeader";
import { playerHeaderProps, readPlayerFile, type PlayerFile } from "@/lib/player-page";
import type { InjuryEntry, InjuryStatus, SiteData } from "@/lib/site-data";
import { SAMPLE, sampleData } from "./standings-helpers";
import { noteParts } from "./note-parts";

const image = (file: string | null) => (file === null ? null : `/${file}`);

function band(slug: string, edit?: { data?: (d: SiteData) => void; file?: (f: PlayerFile) => void }) {
  const file = structuredClone(readPlayerFile(slug, SAMPLE));
  edit?.file?.(file);
  const view = render(<PlayerHeader {...playerHeaderProps(sampleData(edit?.data), file, image)} />);
  const section = view.container.querySelector("section.phero.pband") as HTMLElement;
  const tiles = () =>
    [...section.querySelectorAll(".info .facts .fact")].map((f) => [f.querySelector("span")!.textContent, f.querySelector("b")!.textContent]);
  return { section, tiles, info: section.querySelector(".info") as HTMLElement };
}

describe("the header band", () => {
  it("shows the name row: heading, crest with the club's full name, and the position pill", () => {
    const { section, info } = band("moses-wright", {
      data: (d) => (d.clubs.find((c) => c.code === "MIL")!.crest_file = "images/clubs/mil.png"),
    });
    expect(section).toHaveAttribute("aria-label", "Player summary");
    const name = info.querySelector(".name")!;
    expect(within(name as HTMLElement).getByRole("heading", { level: 1 })).toHaveTextContent("Moses Wright");
    const club = name.querySelector(".club")!;
    expect(club).toHaveTextContent("Armani Olimpia Milan");
    expect(club.querySelector("img.crest")).toHaveAttribute("src", "/images/clubs/mil.png");
    expect(name.querySelector(".pos")).toHaveTextContent("C");
  });

  it("writes the name word by word, so it never breaks inside a word, and marks a long word for a smaller phone size", () => {
    const props = playerHeaderProps(sampleData(), structuredClone(readPlayerFile("moses-wright", SAMPLE)), image);
    const short = render(<PlayerHeader {...props} />).container.querySelector("h1")!;
    expect([...short.querySelectorAll(".nw")].map((w) => w.textContent)).toEqual(["Moses", "Wright"]);
    expect(short).not.toHaveAttribute("data-long");
    const long = render(<PlayerHeader {...props} name="Kostas Papanikolaou" />).container.querySelector("h1")!;
    expect(long).toHaveTextContent("Kostas Papanikolaou");
    expect([...long.querySelectorAll(".nw")].map((w) => w.textContent)).toEqual(["Kostas", "Papanikolaou"]);
    expect(long).toHaveAttribute("data-long", "");
    expect(long).toHaveAttribute("title", "Kostas Papanikolaou");
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    expect(css).toMatch(/\.pband \.name h1\[data-long\]\{font-size:21px/);
    expect(css).toMatch(/\n\.nw\{display:inline-block;[^}]*white-space:nowrap/);
  });

  it("shows the eleven fact tiles in order, numbers to one decimal, Country wide", () => {
    const { tiles, section } = band("moses-wright");
    expect(tiles()).toEqual([
      ["Position", "C"],
      ["Age", "27"],
      ["Height (cm)", "207"],
      ["Weight (kg)", "106"],
      ["Jersey", "#5"],
      ["Country", "United States of America"],
      ["Games", "15"],
      ["Price (credits)", "15.5"],
      ["Season", "2026-27"],
      ["PIR", "17.1"],
      ["PTS", "13.7"],
    ]);
    const wide = [...section.querySelectorAll(".fact.wide span")].map((s) => s.textContent);
    expect(wide).toEqual(["Country"]);
  });

  it("shows a dash for every missing value, Games 0 and dashes for a player with no games", () => {
    const { tiles } = band("moses-wright", {
      data: (d) => Object.assign(d.players.find((p) => p.slug === "moses-wright")!, { position: null, shirt_number: null }),
      file: (f) =>
        Object.assign(f.profile, {
          age: null, height_cm: null, weight_kg: null, country: null, games: 0,
          pir: null, points: null, rebounds: null, assists: null, minutes: null, credits: null,
        }),
    });
    expect(tiles()).toEqual([
      ["Position", "—"],
      ["Age", "—"],
      ["Height (cm)", "—"],
      ["Weight (kg)", "—"],
      ["Jersey", "—"],
      ["Country", "—"],
      ["Games", "0"],
      ["Price (credits)", "—"],
      ["Season", "2026-27"],
      ["PIR", "—"],
      ["PTS", "—"],
    ]);
  });

  it("takes the position letter from players.json", () => {
    const { tiles, info } = band("moses-wright", {
      data: (d) => (d.players.find((p) => p.slug === "moses-wright")!.position = "Forward"),
    });
    expect(tiles()[0]).toEqual(["Position", "F"]);
    expect(info.querySelector(".name .pos")).toHaveTextContent("F");
  });

  /** Moses Wright listed on injuries.json with `status`, and his name row. */
  function listedAs(status: InjuryStatus, fields: Partial<InjuryEntry> = {}) {
    const { info } = band("moses-wright", {
      data: (d) => {
        const code = d.players.find((p) => p.slug === "moses-wright")!.code;
        d.injuries.entries = [
          ...d.injuries.entries.filter((e) => e.player_code !== code),
          { player_code: code, club: "MIL", status, note: "Knee injury. Out of round 16.", reason: "injury", injury_type: null, rounds: [16],
            note_parts: noteParts(status, [16], { reason: { kind: "injury", part: "knee" } }),
            source: { name: "BasketNews", url: null, kind: "report" }, ...fields },
        ];
      },
    });
    return info.querySelector(".name") as HTMLElement;
  }

  it.each([
    ["out", "Out", "st-out"],
    ["doubtful", "Doubtful", "st-doubt"],
    ["gtd", "Game-time decision", "st-gtd"],
    ["unknown", "Uncertain", "st-unk"],
  ] as const)("shows his %s status as the tag after the name, as the player tables do", (status, label, style) => {
    const name = listedAs(status);
    const tag = name.querySelector("h1")!.nextElementSibling!;
    expect(tag).toHaveClass("pill", style);
    expect(tag).toHaveTextContent(label);
    const css = readFileSync(resolve(__dirname, "../app/site.css"), "utf8");
    expect(css).toMatch(/\n\.phero \.name \.pill\{background-color:var\(--card\)\}/);
  });

  it("gives an Uncertain tag the source's reason as its hover text, and no other tag one", () => {
    expect(listedAs("unknown", { note: "Coach's decision. On the injury report for round 16.", note_parts: noteParts("unknown", [16], { reason: { kind: "coach" }, commented: true }), reason: "coach" })
      .querySelector(".pill")).toHaveAttribute("title", "Coach's decision");
    expect(listedAs("out").querySelector(".pill")).not.toHaveAttribute("title");
  });

  it.each(["expected", "not_in_squad"] as const)("shows no tag for %s, nor for a player not on the list", (status) => {
    expect(listedAs(status).querySelector(".pill")).toBeNull();
    const { info } = band("moses-wright", {
      data: (d) => {
        const code = d.players.find((p) => p.slug === "moses-wright")!.code;
        d.injuries.entries = d.injuries.entries.filter((e) => e.player_code !== code);
      },
    });
    expect(info.querySelector(".name .pill")).toBeNull();
  });

  it("puts the trading card before the name row", () => {
    const { section } = band("moses-wright");
    expect(section.firstElementChild!.matches("button.pcard.flip")).toBe(true);
    expect(section.children[1]).toHaveClass("info");
  });
});
