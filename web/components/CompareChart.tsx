"use client";

import { useLayoutEffect, useRef, useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import { chartRounds, chartSummary, roundRange, roundSpan, SLOT_COLOURS, type Shown } from "@/lib/compare";
import { numberText, whole } from "@/lib/minus";
import { t } from "@/lib/text";

/** Room around the plot, in pixels: left for the value axis, bottom for the round labels. */
const L = 30;
const R = 16;
const T = 12;
const B = 26;
/** Below this width the chart labels every second round, counting back from the last. */
const NARROW = 460;
/** The size drawn before the chart has measured itself (and in tests, which have no layout). */
const FALLBACK = { w: 640, h: 280 };

/** Whole tens around the scores, always including 0. */
function scale(values: number[]): { lo: number; hi: number; ticks: number[] } {
  const lo = Math.min(0, Math.floor(Math.min(...values, 0) / 10) * 10);
  const hi = Math.max(10, Math.ceil(Math.max(...values, 0) / 10) * 10);
  const step = hi - lo > 60 ? 20 : 10;
  const ticks: number[] = [];
  for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
  return { lo, hi, ticks };
}

/** The lines themselves, drawn at the chart's real pixel size so the text keeps its size on a phone. */
function Lines({ shown }: { shown: Shown[] }) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState(FALLBACK);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current;
      if (el) setSize({ w: el.clientWidth || FALLBACK.w, h: el.clientHeight || FALLBACK.h });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const { w, h } = size;
  const rounds = chartRounds(shown);
  const n = rounds.length;
  const values = shown.flatMap((s) => s.player.stats.by_round.flatMap((r) => (r.points === null ? [] : [r.points])));
  const { lo, hi, ticks } = scale(values);
  const x = (i: number) => L + (n > 1 ? (i * (w - L - R)) / (n - 1) : 0);
  const y = (v: number) => T + ((hi - v) / (hi - lo)) * (h - T - B);
  const step = w < NARROW ? 2 : 1;
  const at = (i: number, v: number) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`;

  return (
    <svg
      ref={ref}
      className="chart"
      id="cmp-chart"
      role="img"
      aria-label={t("compare.chartLabel", { rounds: roundSpan(rounds) })}
      viewBox={`0 0 ${w} ${h}`}
    >
      {ticks.map((tick) => (
        <g key={tick}>
          <line className={tick === 0 ? "gl zero" : "gl"} x1={L} x2={w - R} y1={y(tick)} y2={y(tick)} />
          <text className="ax" x={L - 8} y={y(tick) + 4} textAnchor="end">
            {whole(tick)}
          </text>
        </g>
      ))}
      {rounds.map((r, i) =>
        (n - 1 - i) % step ? null : (
          <text key={r} className="ax rl" x={x(i)} y={h - 6} textAnchor="middle">
            {t("round.short", { round: r })}
          </text>
        ),
      )}
      {shown.map((s) => {
        const colour = SLOT_COLOURS[s.slot - 1];
        // A round he did not play breaks the line; a run of one game is a dot alone.
        const runs: string[][] = [[]];
        s.player.stats.by_round.forEach((r, i) => {
          if (r.points === null) runs.push([]);
          else runs[runs.length - 1].push(at(i, r.points));
        });
        return (
          <g key={s.slot} data-slot={s.slot}>
            {runs
              .filter((run) => run.length > 1)
              .map((run) => (
                <polyline key={run[0]} className="ln" points={run.join(" ")} style={{ stroke: colour }} />
              ))}
            {s.player.stats.by_round.map((r, i) =>
              r.points === null ? null : (
                <circle key={r.round} className="dot" cx={x(i).toFixed(1)} cy={y(r.points).toFixed(1)} r="3.4" style={{ stroke: colour }}>
                  <title>{t("compare.dot", { name: s.player.surname, round: r.round, points: numberText(r.points, 1) })}</title>
                </circle>
              ),
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** "Fantasy points by round": one line per shown player in his slot colour, a gap for a round he missed. */
export default function CompareChart({ shown }: { shown: Shown[] }) {
  return (
    <CollapsibleSection
      id="cmp-chart-card"
      starts="closed"
      summary={chartSummary(shown)}
      title={
        <>
          {t("compare.chartTitle")} <span className="r">{roundRange(chartRounds(shown))}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("compare.chartHead")}</span>}
      className="card"
    >
      <div className="legend" id="cmp-legend">
        {shown.map((s) => (
          <span key={s.slot} data-for={s.slot}>
            <i style={{ background: SLOT_COLOURS[s.slot - 1] }} />
            {s.player.surname} <span className="num">{t("compare.last3", { points: numberText(s.player.stats.last3, 1) })}</span>
          </span>
        ))}
      </div>
      <Lines shown={shown} />
      <p className="foot">A gap means he did not play that round.</p>
    </CollapsibleSection>
  );
}
