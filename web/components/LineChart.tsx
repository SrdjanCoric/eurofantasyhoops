import { BOTTOM, phoneRoundLabels, phoneValueLabels, runs, TOP, xShares, yPixels, type ChartPoint } from "@/lib/line-chart";

/** Width of the line layer's own coordinates; it is stretched to the chart's width. */
const SPAN = 1000;

const pct = (share: number) => `${Number((share * 100).toFixed(4))}%`;
const anchor = (i: number, count: number) => (i === 0 ? "start" : i === count - 1 ? "end" : "middle");

/**
 * The site's line chart, drawn into the built HTML so it reads with scripts off. Points sit at a
 * share of the width, so labels and dots keep their size at any width; the line and its shading
 * are a stretched layer whose stroke does not scale. Labels a phone hides carry `ph-hide`.
 */
export default function LineChart({ label, points, height }: { label: string; points: ChartPoint[]; height: number }) {
  const values = points.map((p) => p.value);
  const xs = xShares(points.length);
  const ys = yPixels(values, height);
  const valueShown = phoneValueLabels(values);
  const roundShown = phoneRoundLabels(points.length);
  const base = height - BOTTOM;
  const at = (i: number) => `${(xs[i] * SPAN).toFixed(1).replace(/\.0$/, "")},${ys[i]!.toFixed(1)}`;
  return (
    <svg className="chart" role="img" aria-label={label} height={height} style={{ height }}>
      {[0.25, 0.5, 0.75].map((f) => {
        const y = TOP + f * (height - TOP - BOTTOM);
        return <line key={f} className="gl" x1="0" x2="100%" y1={y} y2={y} />;
      })}
      <svg width="100%" height={height} viewBox={`0 0 ${SPAN} ${height}`} preserveAspectRatio="none" aria-hidden="true" overflow="visible">
        {runs(values).map((run) => {
          const line = run.map(at).join(" ");
          const first = (xs[run[0]] * SPAN).toFixed(1);
          const last = (xs[run[run.length - 1]] * SPAN).toFixed(1);
          return (
            <g key={run[0]}>
              <polygon className="ar" points={`${first},${base} ${line} ${last},${base}`} />
              <polyline className="ln" points={line} vectorEffect="non-scaling-stroke" />
            </g>
          );
        })}
      </svg>
      {points.map((p, i) => {
        const x = pct(xs[i]);
        const y = ys[i];
        return (
          <g key={i}>
            {y !== null && p.ring && <circle className="ring" cx={x} cy={y} r="7" />}
            {y !== null && <circle className="dot" cx={x} cy={y} r="4" style={{ stroke: p.color }} />}
            {y !== null && (
              <text className={valueShown[i] ? "val" : "val ph-hide"} x={x} y={y - 11} textAnchor={anchor(i, points.length)}>
                {p.text}
              </text>
            )}
            <text className={roundShown[i] ? "ax" : "ax ph-hide"} x={x} y={height - 8} textAnchor={anchor(i, points.length)}>
              {p.label}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
