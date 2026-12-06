import { describe, expect, it } from "vitest";
import { exact, topWithTies } from "@/lib/ranking";
import { defenceCardProps } from "@/lib/defence-vs-position";
import { sampleData } from "./standings-helpers";

describe("the site's ranking rule for lists the page cuts", () => {
  it("compares values without float noise", () => {
    expect(exact(0.1 + 0.2)).toBe(exact(0.3));
  });

  it("keeps the first N and every entry level with the last of them", () => {
    expect(topWithTies([9, 8, 7, 7, 7, 6], 3, (v) => v)).toEqual([9, 8, 7, 7, 7]);
    expect(topWithTies([9, 8, 7, 6], 3, (v) => v)).toEqual([9, 8, 7]);
    expect(topWithTies([9, 8], 3, (v) => v)).toEqual([9, 8]);
    expect(topWithTies([0.3, 0.1 + 0.2], 1, (v) => v)).toHaveLength(2);
  });

  it("lists a club level with the fifth on the dashboard defence card", () => {
    const data = sampleData((d) => {
      const guards = [...d.defenceVsPosition.clubs].filter((c) => c.pir.guards.rank !== null).sort((a, b) => a.pir.guards.rank! - b.pir.guards.rank!);
      guards[5].pir.guards.rank = guards[4].pir.guards.rank;
    });
    expect(defenceCardProps(data, () => null).lists[0].rows).toHaveLength(6);
  });
});
