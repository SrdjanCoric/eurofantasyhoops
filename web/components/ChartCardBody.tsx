import LineChart from "@/components/LineChart";
import type { ChartCardProps } from "@/lib/player-season";

/** A season card's body: the KPI row, then the chart and its legend, or the card's line when there is nothing to draw. */
export default function ChartCardBody({ kpis, chart, empty, legend }: Omit<ChartCardProps, "summary">) {
  return (
    <>
      <div className="kpis">
        {kpis.map((k) => (
          <div key={k.label}>
            <b>{k.value}</b>
            <span>{k.label}</span>
          </div>
        ))}
      </div>
      {chart === null ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <>
          <div className="chartbox">
            <LineChart {...chart} />
          </div>
          <div className="legend chartlegend">
            {legend.map((item) => (
              <span key={item.text}>
                {item.ring ? <i className="ring" /> : <i style={{ background: item.color }} />}
                {item.text}
              </span>
            ))}
          </div>
        </>
      )}
    </>
  );
}
