import { describe, expect, it } from "vitest";
import { signed } from "@/lib/club-page";
import { valueText } from "@/lib/defence-vs-position";
import { oneDecimal as fixturesDecimal, whole as fixturesWhole } from "@/lib/fixtures";
import { MINUS, numberText, shownValue, whole } from "@/lib/minus";
import { oneDecimal as careerDecimal, whole as careerWhole } from "@/lib/player-career";
import { oneDecimal as pricesDecimal } from "@/lib/prices";
import { oneDecimal as roundDecimal } from "@/lib/round-cards";
import { marginText } from "@/lib/round-preview-page";
import { trendCardProps, type TrendPoint } from "@/lib/player-records";
import { fantasyPointsCardProps, gamesCardProps, trimmed, type FantasyPointsBlock, type GameEntry } from "@/lib/player-season";
import { diffText } from "@/lib/standings";

describe("the true minus sign", () => {
  it("is what the shared helpers write for a negative number, never a hyphen", () => {
    expect(MINUS).toBe("−");
    expect(numberText(-2.74)).toBe("−2.7");
    expect(numberText(-1.234, 2)).toBe("−1.23");
    expect(numberText(3.25)).toBe("3.3");
    expect(whole(-4)).toBe("−4");
    expect(whole(12)).toBe("12");
  });

  it("writes a value that rounds to zero as zero, without a sign", () => {
    expect(numberText(-0.04)).toBe("0.0");
    expect(whole(-0)).toBe("0");
  });

  it("reads a shown number back, true minus included", () => {
    expect(shownValue("−1.5")).toBe(-1.5);
    expect(shownValue("2.0")).toBe(2);
  });

  it("is used by every page's own number formatter", () => {
    const negatives = [
      fixturesDecimal(-2.7),
      fixturesWhole(-3),
      careerDecimal(-2.7),
      careerWhole(-3),
      pricesDecimal(-2.7),
      roundDecimal(-2.7),
      valueText(-2.7),
      marginText(-2.7),
      diffText(-2.7),
      signed(-2.7),
    ];
    for (const text of negatives) {
      expect(text).toMatch(/^−\d/);
      expect(text).not.toContain("-");
    }
  });
});

describe("the player page charts", () => {
  const hyphenFree = (texts: string[]) => {
    for (const text of texts) expect(text).not.toMatch(/-\d/);
  };

  it("label a negative point with the true minus sign on the fantasy points chart", () => {
    expect(trimmed(-1.8)).toBe("−1.8");
    expect(trimmed(-1)).toBe("−1");
    expect(trimmed(-0.04)).toBe("0");
    expect(trimmed(18.7)).toBe("18.7");
    const block = {
      average: 2,
      last3: -0.3,
      last5: 1,
      last10: 1,
      best: 9,
      credits: 5,
      points_per_credit: 0.4,
      chart: [
        { round: 14, missed: false, fantasy_points: -4.5, won: false },
        { round: 15, missed: false, fantasy_points: -1, won: true },
        { round: 16, missed: false, fantasy_points: 9, won: true },
      ],
    } as unknown as FantasyPointsBlock;
    const texts = fantasyPointsCardProps(block).chart!.points.map((p) => p.text);
    expect(texts).toEqual(["−4.5", "−1", "9"]);
    hyphenFree(texts);
  });

  it("label a negative point with the true minus sign on the form trend chart", () => {
    const point = (round: number, pir: number): TrendPoint =>
      ({ round, missed: false, pir, points: pir, rebounds: 0, assists: 0, steals: 0, blocks: 0, turnovers: 0, minutes: 10, threes_made: 0 }) as TrendPoint;
    const { charts, summary } = trendCardProps([point(14, -5), point(15, -4), point(16, 3)]);
    const texts = charts![0].chart.points.map((p) => p.text);
    expect(texts).toEqual(["−5", "−4", "3"]);
    hyphenFree([...texts, summary]);
  });

  it("writes a negative PIR in the game-by-game summary line with the true minus sign", () => {
    const game = { round: 15, opponent: "ASV", home: true, minutes: 9, pir: -3.4, points: 0 } as GameEntry;
    const { summary } = gamesCardProps([game], []);
    expect(summary).toBe("Last: R15 vs ASV · −3 PIR, 0 PTS");
    hyphenFree([summary]);
  });
});

describe("reading shown numbers that carry the true minus sign", () => {
  it("sorts the injury page's PIR column by value, negative ones below zero", async () => {
    const { sortRows } = await import("@/lib/injury-filters");
    const { COLUMNS } = await import("@/lib/injury-page");
    const row = (code: string, pir: string) => ({ code, pir }) as unknown as Parameters<typeof sortRows>[0][number];
    const rows = [row("a", "−1.5"), row("b", "2.0"), row("c", "−0.3"), row("d", "–")];
    const sorted = sortRows(rows, { col: COLUMNS.indexOf("PIR"), dir: "descending" });
    expect(sorted.map((r) => r.code)).toEqual(["b", "c", "a", "d"]);
  });
});
