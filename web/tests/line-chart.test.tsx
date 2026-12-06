import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import LineChart from "@/components/LineChart";
import { phoneRoundLabels, phoneValueLabels, type ChartPoint } from "@/lib/line-chart";
import { fantasyPointsCardProps } from "@/lib/player-season";

const point = (label: string, value: number | null, extra: Partial<ChartPoint> = {}): ChartPoint => ({
  label,
  value,
  text: value === null ? "" : String(value),
  color: "var(--ink)",
  ...extra,
});

function chart(points: ChartPoint[], label = "Test chart, rounds 1 to 5") {
  const html = renderToStaticMarkup(<LineChart label={label} points={points} height={210} />);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const svg = doc.querySelector("svg")!;
  const dots = [...svg.querySelectorAll("circle.dot")];
  const values = [...svg.querySelectorAll("text.val")];
  const rounds = [...svg.querySelectorAll("text.ax")];
  const lines = [...svg.querySelectorAll("polyline.ln")];
  return { html, svg, dots, values, rounds, lines };
}

const pts = (line: Element) => (line.getAttribute("points") ?? "").trim().split(/\s+/);

describe("the line chart", () => {
  it("is an SVG in the built HTML, named for assistive technology by its card", () => {
    const { svg } = chart([point("R1", 3), point("R2", 5)], "Fantasy points per round, rounds 1 to 2");
    expect(svg.getAttribute("role")).toBe("img");
    expect(svg.getAttribute("aria-label")).toBe("Fantasy points per round, rounds 1 to 2");
    expect(svg.classList.contains("chart")).toBe(true);
  });

  it("draws a dot, a value above it and a round label under the axis for each point", () => {
    const { dots, values, rounds } = chart([point("R3", 19), point("R4", 32), point("R5", 14)]);
    expect(dots).toHaveLength(3);
    expect(values.map((t) => t.textContent)).toEqual(["19", "32", "14"]);
    expect(rounds.map((t) => t.textContent)).toEqual(["R3", "R4", "R5"]);
    // The value sits above its dot; the highest value is drawn highest.
    const cy = dots.map((d) => Number(d.getAttribute("cy")));
    values.forEach((t, i) => expect(Number(t.getAttribute("y"))).toBeLessThan(cy[i]));
    expect(cy[1]).toBeLessThan(cy[0]);
    expect(cy[0]).toBeLessThan(cy[2]);
    expect(dots.map((d) => d.getAttribute("cx"))).toEqual(["0%", "50%", "100%"]);
  });

  it("leaves a gap with no dot and no value, breaks the line there, and keeps its round label", () => {
    const { dots, values, rounds, lines } = chart([point("R1", 3), point("R2", 5), point("R3", null), point("R4", 4), point("R5", 6)]);
    expect(dots).toHaveLength(4);
    expect(values.map((t) => t.textContent)).toEqual(["3", "5", "4", "6"]);
    expect(rounds.map((t) => t.textContent)).toEqual(["R1", "R2", "R3", "R4", "R5"]);
    expect(lines).toHaveLength(2);
    expect(lines.map((l) => pts(l).length)).toEqual([2, 2]);
    expect(pts(lines[0])[1].split(",")[0]).toBe("250");
    expect(pts(lines[1])[0].split(",")[0]).toBe("750");
  });

  it("colours each dot and rings the points the card asks for", () => {
    const { svg, dots } = chart([point("R1", 3, { color: "var(--green)", ring: true }), point("R2", 5, { color: "var(--red)" })]);
    expect(dots.map((d) => (d as SVGElement).style.stroke)).toEqual(["var(--green)", "var(--red)"]);
    const rings = [...svg.querySelectorAll("circle.ring")];
    expect(rings).toHaveLength(1);
    expect(rings[0].getAttribute("cx")).toBe(dots[0].getAttribute("cx"));
  });

  it("anchors the first labels at their start and the last at their end so they stay inside the chart", () => {
    const { values, rounds } = chart([point("R1", 3), point("R2", 5), point("R3", 4)]);
    expect(values.map((t) => t.getAttribute("text-anchor"))).toEqual(["start", "middle", "end"]);
    expect(rounds.map((t) => t.getAttribute("text-anchor"))).toEqual(["start", "middle", "end"]);
  });

  it("marks the labels a phone hides, by the two thinning rules", () => {
    const values = [19, 32, 14, 19, 10, 7, 13, 7, -2, 18.7, 39.6, 38.5];
    const { values: texts, rounds } = chart(values.map((v, i) => point(`R${i + 3}`, v)));
    const shown = (els: Element[]) => els.map((t) => !t.classList.contains("ph-hide"));
    expect(shown(texts)).toEqual(phoneValueLabels(values));
    expect(shown(rounds)).toEqual(phoneRoundLabels(values.length));
  });
});

describe("the phone value labels", () => {
  it("keep only the highest, lowest and last, never next to a kept label", () => {
    // Highest R13 (39.6) and lowest R11 (-2) are kept; the last, R14, sits next to R13, so it is not.
    const values = [19, 32, 14, 19, 10, 7, 13, 7, -2, 18.7, 39.6, 38.5];
    expect(phoneValueLabels(values)).toEqual([false, false, false, false, false, false, false, false, true, false, true, false]);
    // Here the last stands apart from both and keeps its label.
    expect(phoneValueLabels([10, 30, 12, 5, 14, 20, 18])).toEqual([false, true, false, true, false, false, true]);
  });

  it("give two neighbours' place to the one that comes first in the walk", () => {
    expect(phoneValueLabels([5, 5])).toEqual([true, false]);
    expect(phoneValueLabels([1, 9])).toEqual([false, true]);
    expect(phoneValueLabels([4])).toEqual([true]);
  });

  it("skip gaps, which have no label and keep no neighbour from showing", () => {
    expect(phoneValueLabels([3, null, 9, null, 1])).toEqual([false, false, true, false, true]);
    expect(phoneValueLabels([null, null])).toEqual([false, false]);
  });
});

describe("the phone round labels", () => {
  it("label every round up to 8 points", () => {
    expect(phoneRoundLabels(8)).toEqual(Array(8).fill(true));
  });

  it("label every second round beyond 8, counting back from the last, which is always labelled", () => {
    expect(phoneRoundLabels(9)).toEqual([true, false, true, false, true, false, true, false, true]);
    expect(phoneRoundLabels(12)).toEqual([false, true, false, true, false, true, false, true, false, true, false, true]);
  });
});

describe("the fantasy points chart", () => {
  const block = (chart: { round: number; missed: boolean; fantasy_points: number | null; won: boolean | null }[]) =>
    fantasyPointsCardProps({ average: 10, last3: 10, last5: 10, last10: 10, best: 25, credits: 10, points_per_credit: 1, chart });

  it("colours dots by band from the unrounded points, rings wins and prints one decimal without a trailing .0", () => {
    const props = block([
      { round: 1, missed: false, fantasy_points: -1.8, won: true },
      { round: 2, missed: false, fantasy_points: 6.96, won: false },
      { round: 3, missed: false, fantasy_points: 7, won: false },
      { round: 4, missed: false, fantasy_points: 14.99, won: false },
      { round: 5, missed: false, fantasy_points: 15, won: true },
      { round: 6, missed: true, fantasy_points: null, won: null },
      { round: 7, missed: false, fantasy_points: 24.97, won: false },
      { round: 8, missed: false, fantasy_points: 25, won: false },
    ]);
    const points = props.chart!.points;
    expect(points.map((p) => p.color)).toEqual([
      "var(--ink)", "var(--ink)", "var(--fdr2)", "var(--fdr2)", "var(--green)", "var(--ink)", "var(--green)", "var(--accent)",
    ]);
    expect(points.map((p) => p.text)).toEqual(["−1.8", "7", "7", "15", "15", "", "25", "25"]);
    expect(points.map((p) => Boolean(p.ring))).toEqual([true, false, false, false, true, false, false, false]);
    expect(points[5].value).toBeNull();
    expect(points.map((p) => p.label)).toEqual(["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8"]);
    expect(props.chart!.label).toBe("Fantasy points per round, rounds 1 to 8");
  });

  it("has the legend of the four bands and the win ring", () => {
    const { container } = render(<div>{block([{ round: 1, missed: false, fantasy_points: 3, won: true }]).legend.map((l) => l.text).join("|")}</div>);
    expect(container.textContent).toBe("0–6|7–14|15–24|25+|win");
    expect(block([]).legend.map((l) => l.color ?? "ring")).toEqual(["var(--ink)", "var(--fdr2)", "var(--green)", "var(--accent)", "ring"]);
  });
});

describe("the stylesheet", () => {
  const css = readFileSync(path.resolve("app", "site.css"), "utf8").replace(/\s+/g, "");

  it("fits its box at any width, with no fixed minimum width that would push the newest round off the card", () => {
    expect(css).toContain(".chartbox{overflow-x:auto;");
    expect(css).toMatch(/\.chartbox\{[^}]*container-type:inline-size/);
    expect(css).not.toMatch(/\.chartboxsvg\.chart\{min-width/);
    expect(css).toContain("svg.chart{width:100%;");
  });

  it("keeps only the thinned labels in a box under 500px, on a phone or a narrow desktop card", () => {
    expect(css).toContain("@container(max-width:500px){svg.chart.ph-hide{display:none}}");
    expect(css).toMatch(/@media\(max-width:720px\)\{svg\.chart\.ph-hide\{display:none\}/);
  });
});
