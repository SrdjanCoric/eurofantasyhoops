import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { t } from "@/lib/text";
import { compareProps, editEntry, FOUR, HIFI, renderCompare, text, VEZENKOV, WRIGHT } from "./compare-helpers";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

const chart = (view: ReturnType<typeof renderCompare>) => view.$("#cmp-chart") as unknown as SVGSVGElement;
const lines = (view: ReturnType<typeof renderCompare>, slot: number) => [...chart(view).querySelectorAll<SVGPolylineElement>(`[data-slot="${slot}"] polyline`)];
const dots = (view: ReturnType<typeof renderCompare>, slot: number) => [...chart(view).querySelectorAll(`[data-slot="${slot}"] circle`)];
const roundLabels = (view: ReturnType<typeof renderCompare>) => [...chart(view).querySelectorAll("text.rl")].map((t) => t.textContent);

describe("/compare/: Fantasy points by round", () => {
  it("names the round range in the heading", () => {
    const view = renderCompare({ players: FOUR });
    const card = view.section("cmp-chart-card")!;
    expect(text(card.querySelector("h2"))).toBe("Fantasy points by round R4–R15");
    expect(text(card.querySelector("h2 .r"))).toBe("R4–R15");
    expect(text(card.querySelector("p.foot"))).toBe(t("compare.chartNote"));
  });

  it("draws one line per player in his slot colour with a dot on each game", () => {
    const view = renderCompare({ players: [VEZENKOV, WRIGHT] });
    expect(lines(view, 1)).toHaveLength(1);
    expect(lines(view, 1)[0].getAttribute("points")!.split(" ")).toHaveLength(12);
    expect(lines(view, 1)[0].style.stroke).toBe("var(--accent)");
    expect(lines(view, 2)[0].style.stroke).toBe("var(--green)");
    expect(dots(view, 2)).toHaveLength(12);
    expect(roundLabels(view)).toEqual(["R4", "R5", "R6", "R7", "R8", "R9", "R10", "R11", "R12", "R13", "R14", "R15"]);
  });

  it("leaves a gap where he did not play: the line breaks and that round has no dot", () => {
    // Hifi has no game in R5, R6 and R7.
    const view = renderCompare({ players: [HIFI] });
    expect(lines(view, 1).map((l) => l.getAttribute("points")!.split(" ").length)).toEqual([8]);
    expect(dots(view, 1)).toHaveLength(9);
    const props = compareProps(editEntry(VEZENKOV, (e) => (e.by_round[5].points = null)));
    view.unmount();
    const gap = renderCompare({ players: [VEZENKOV], props });
    expect(lines(gap, 1).map((l) => l.getAttribute("points")!.split(" ").length)).toEqual([5, 6]);
  });

  it("names the player, round and score on each dot", () => {
    const view = renderCompare({ players: [VEZENKOV] });
    expect(dots(view, 1).map((d) => d.querySelector("title")!.textContent)[8]).toBe("Vezenkov, R12: 45.1");
  });

  it("lists each player above the chart with his last-3 average", () => {
    const view = renderCompare({ players: FOUR });
    const legend = [...view.$$("#cmp-legend > span")];
    expect(legend.map((s) => text(s))).toEqual(["Vezenkov last 3: 19.4", "Wright last 3: 35.2", "Hifi last 3: 21.6", "Diarra last 3: 25.6"]);
    expect((legend[2].querySelector("i") as HTMLElement).style.background).toBe("var(--blue)");
  });

  it("drops every second round label on a narrow screen, keeping the last", () => {
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(360);
    const view = renderCompare({ players: [VEZENKOV], width: 390 });
    expect(roundLabels(view)).toEqual(["R5", "R7", "R9", "R11", "R13", "R15"]);
  });
});
