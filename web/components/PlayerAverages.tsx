import CollapsibleSection from "@/components/CollapsibleSection";
import type { AveragesCardProps } from "@/lib/player-records";

/** The player page's "Per-game averages all stats" card: sixteen value-over-label tiles. Closed at first on a phone. */
export default function PlayerAverages({ chip, tiles, summary }: AveragesCardProps) {
  return (
    <CollapsibleSection
      id="pl-averages"
      starts="closed"
      summary={summary}
      title={
        <>
          Per-game averages <span className="r">all stats</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{chip}</span>}
      className="card"
    >
      <div className="kpis roomy">
        {tiles.map((t) => (
          <div key={t.label}>
            <b>{t.value}</b>
            <span>{t.label}</span>
          </div>
        ))}
      </div>
    </CollapsibleSection>
  );
}
