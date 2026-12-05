import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import FoldPage from "@/components/FoldPage";
import PlayerRole from "@/components/PlayerRole";
import { roleCardProps, type RoleProfileBlock } from "@/lib/player-percentiles";

/** The mock-up's role card: 87, 81, 25, 13 on offence and 85, 82, 70 on defence. */
const MOCKUP: RoleProfileBlock = {
  ranked: true,
  scores: {
    inside_scorer: 87,
    go_to_scorer: 81,
    creator: 25,
    shooter: 13,
    shot_blocker: 85,
    defensive_rebounder: 82,
    ball_thief: 70,
  },
  chips: ["inside_scorer", "go_to_scorer", "shot_blocker"],
};
const NOT_RANKED: RoleProfileBlock = {
  ranked: false,
  scores: {
    inside_scorer: null,
    go_to_scorer: null,
    creator: null,
    shooter: null,
    shot_blocker: null,
    defensive_rebounder: null,
    ball_thief: null,
  },
  chips: [],
};
const DEFENCE_NOTE =
  "Box scores only record blocks, steals and rebounds, so the defence bars show what he puts on the sheet, not how well he guards.";

function card(node: ReactNode) {
  const { container } = render(<FoldPage kind="player">{node}</FoldPage>);
  const section = container.querySelector("section")!;
  const bars = (selector: string) =>
    [...section.querySelectorAll(selector)].map((b) => `${b.firstChild!.textContent}=${b.querySelector("b")!.textContent}=${(b.querySelector(".track i") as HTMLElement | null)?.style.width ?? ""}`);
  return { section, bars };
}

describe("the Role what he does on court card", () => {
  it("is headed as the mock-up with the percentiles caption", () => {
    const { section } = card(<PlayerRole {...roleCardProps(MOCKUP)} />);
    expect(section.getAttribute("data-fold-id")).toBe("pl-role");
    expect(section.querySelector("h2")!.textContent).toBe("Role what he does on court");
    expect(section.querySelector("h2 .r")!.textContent).toBe("what he does on court");
    expect(section.querySelector(".ch .cs")!.textContent).toBe("percentiles");
  });

  it("shows the chips from the data in order, defence chips in the defence colour", () => {
    const { section } = card(<PlayerRole {...roleCardProps(MOCKUP)} />);
    const chips = [...section.querySelectorAll(".tag-role")].map((c) => [c.textContent, c.className]);
    expect(chips).toEqual([
      ["Inside scorer", "tag-role"],
      ["Go-to scorer", "tag-role"],
      ["Shot blocker", "tag-role def"],
    ]);
    const none = card(<PlayerRole {...roleCardProps({ ...MOCKUP, chips: [] })} />);
    expect(none.section.querySelectorAll(".tag-role")).toHaveLength(0);
  });

  it("shows the offence then the defence bars in table order, each filled to its score", () => {
    const { section, bars } = card(<PlayerRole {...roleCardProps(MOCKUP)} />);
    expect([...section.querySelectorAll(".sub")].map((s) => s.textContent)).toEqual(["On offence", "On defence"]);
    expect(bars(".bar:not(.def)")).toEqual(["Inside scorer=87=87%", "Go-to scorer=81=81%", "Creator=25=25%", "Shooter=13=13%"]);
    expect(bars(".bar.def")).toEqual(["Shot blocker=85=85%", "Defensive rebounder=82=82%", "Ball thief=70=70%"]);
    const groups = [...section.querySelectorAll(".bars")];
    expect(groups.map((g) => g.querySelectorAll(".bar").length)).toEqual([4, 3]);
    expect(groups[0].previousElementSibling!.textContent).toBe("On offence");
  });

  it("puts his own highest score in the footnote, and 87 when he has none", () => {
    const { section } = card(<PlayerRole {...roleCardProps({ ...MOCKUP, scores: { ...MOCKUP.scores, ball_thief: 96 } })} />);
    expect(section.querySelector(".foot")!.textContent).toBe(
      `A percentile of 96 means he beats 96% of players with at least five games and ten minutes a game. ${DEFENCE_NOTE}`,
    );
    const alone = roleCardProps({ ranked: true, scores: NOT_RANKED.scores, chips: [] });
    expect(alone.footnote).toBe(`A percentile of 87 means he beats 87% of players with at least five games and ten minutes a game. ${DEFENCE_NOTE}`);
  });

  it("shows a dash and an empty track for a score the data does not have", () => {
    const { bars } = card(<PlayerRole {...roleCardProps({ ranked: true, scores: NOT_RANKED.scores, chips: [] })} />);
    expect(bars(".bar:not(.def)")[0]).toBe("Inside scorer=—=");
  });

  it("shows the not-enough-games text, no chips and no bars for a player who is not ranked", () => {
    const { section } = card(<PlayerRole {...roleCardProps(NOT_RANKED)} />);
    expect(section.querySelectorAll(".tag-role, .bar, .sub")).toHaveLength(0);
    expect(section.querySelector(".empty-line")!.textContent).toBe(
      "Not enough games for percentiles yet (needs five games and ten minutes a game).",
    );
    expect(section.querySelector(".foot")!.textContent).toBe(DEFENCE_NOTE);
  });

  it("has the summary line: his two highest scores, offence and defence together, ties in table order", () => {
    expect(roleCardProps(MOCKUP).summary).toBe("Inside scorer 87 · shot blocker 85");
    const tied = { ...MOCKUP, scores: { ...MOCKUP.scores, inside_scorer: 60, go_to_scorer: 85 } };
    expect(roleCardProps(tied).summary).toBe("Go-to scorer 85 · shot blocker 85");
    expect(roleCardProps(NOT_RANKED).summary).toBe("Not enough games for percentiles yet");
  });
});
