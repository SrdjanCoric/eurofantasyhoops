import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import FoldPage from "@/components/FoldPage";
import PlayerDefence from "@/components/PlayerDefence";
import { defenceCardProps } from "@/lib/player-next-games";
import type { SiteData } from "@/lib/site-data";
import { sampleData } from "./standings-helpers";

// Moses Wright: Milan (MIL), Center.
const WRIGHT = "012878";
const image = (file: string | null) => (file === null ? null : `/${file}`);

/** Centers values for the named clubs; every other club gets no value. */
function centers(d: SiteData, values: Record<string, number>) {
  const ordered = Object.entries(values).sort((a, b) => b[1] - a[1]);
  for (const c of d.defenceVsPosition.clubs) {
    const i = ordered.findIndex(([club]) => club === c.club);
    c.centers = i === -1 ? { value: null, rank: null } : { value: values[c.club], rank: i + 1 };
  }
}

function card(edit?: (data: SiteData) => void) {
  const props = defenceCardProps(sampleData(edit), WRIGHT, image);
  const { container } = render(
    <FoldPage kind="player">
      <PlayerDefence {...props} />
    </FoldPage>,
  );
  const section = container.querySelector("section")!;
  const list = (cls: "easy" | "hard") => {
    const sub = section.querySelector(`.sub.${cls}`);
    if (!sub) return null;
    return [...sub.nextElementSibling!.querySelectorAll(".lr")].map((lr) => {
      expect(lr.querySelector(".crest")).not.toBeNull();
      return `${lr.querySelector(".nm")!.textContent} ${lr.querySelector(".chipv")!.textContent}`;
    });
  };
  return { props, section, list };
}

describe("the Defence vs position card", () => {
  it("lists the three easiest and three toughest clubs for his position with chips, caption and footnote", () => {
    const data = sampleData();
    const abbr = new Map(data.clubs.map((c) => [c.code, c.fantasy_code]));
    const others = data.defenceVsPosition.clubs.filter((c) => c.club !== "MIL" && c.centers.value !== null);
    const line = (c: (typeof others)[number]) => `${abbr.get(c.club)} ${c.centers.value!.toFixed(1)} fantasy pts`;
    const high = [...others].sort((a, b) => b.centers.value! - a.centers.value!);
    const { section, list } = card();
    expect(section.querySelector("h2")!.textContent).toBe("Defence vs position fantasy points allowed");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("centers");
    expect(section.querySelector(".sub.easy")!.textContent).toBe("Easiest (allow the most)");
    expect(section.querySelector(".sub.hard")!.textContent).toBe("Toughest (allow the fewest)");
    expect(list("easy")).toEqual(high.slice(0, 3).map(line));
    expect(list("hard")).toEqual(high.reverse().slice(0, 3).map(line));
    expect(section.querySelector("p.note")!.textContent).toBe("Fantasy points each club allows per game to players at this position.");
  });

  it("uses his own position: guards and forwards", () => {
    for (const [position, caption] of [
      ["Guard", "guards"],
      ["Forward", "forwards"],
    ] as const) {
      const { section } = card((d) => {
        d.players.find((p) => p.code === WRIGHT)!.position = position;
      });
      expect(section.querySelector(".ch .cs")!.textContent).toBe(caption);
      section.remove();
    }
  });

  it("leaves out his own club and clubs with no value, and breaks ties by the file's rank", () => {
    const { list } = card((d) => {
      centers(d, { MIL: 50, TEL: 40, ASV: 38, PAM: 38, BAR: 30, ULK: 20, DUB: 22, IST: 22, PAN: 25 });
      // ASV and PAM tie on 38: PAM ranks first. DUB and IST tie on 22: IST ranks first.
      const rank = (club: string, r: number) => (d.defenceVsPosition.clubs.find((c) => c.club === club)!.centers.rank = r);
      rank("PAM", 2), rank("ASV", 3), rank("IST", 7), rank("DUB", 8);
    });
    expect(list("easy")).toEqual(["MTA 40.0 fantasy pts", "VBC 38.0 fantasy pts", "ASV 38.0 fantasy pts"]);
    expect(list("hard")).toEqual(["FBT 20.0 fantasy pts", "EFS 22.0 fantasy pts", "DUB 22.0 fantasy pts"]);
  });

  it("fills the easiest list first when fewer than six other clubs have a value, never a club in both", () => {
    const { list, props } = card((d) => {
      centers(d, { MIL: 50, TEL: 40, ASV: 38, PAM: 36, BAR: 30 });
    });
    expect(list("easy")).toEqual(["MTA 40.0 fantasy pts", "ASV 38.0 fantasy pts", "VBC 36.0 fantasy pts"]);
    expect(list("hard")).toEqual(["BAR 30.0 fantasy pts"]);
    expect(props.summary).toBe("Centers · softest MTA 40.0, toughest BAR 30.0");
  });

  it("shows 'Position not known.' and no lists when his position is not known", () => {
    const { section, list, props } = card((d) => {
      d.players.find((p) => p.code === WRIGHT)!.position = null;
    });
    expect(section.querySelector(".empty-line")!.textContent).toBe("Position not known.");
    expect(list("easy")).toBeNull();
    expect(list("hard")).toBeNull();
    expect(section.querySelector(".ch .cs")).toBeNull();
    expect(props.summary).toBe("Position not known");
  });

  it("has the summary line: position plural, softest and toughest club with one decimal", () => {
    const { props } = card((d) => {
      centers(d, { TEL: 35.84, ASV: 34.3, PAM: 33.1, ULK: 26.5, DUB: 27.4, IST: 27.6, BAR: 30 });
    });
    expect(props.summary).toBe("Centers · softest MTA 35.8, toughest FBT 26.5");
  });
});
