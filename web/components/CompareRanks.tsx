import type { CSSProperties } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import { DASH, NOT_RANKED, quickRead, rankBars, rankHeading, rankSummary, SLOT_COLOURS, type Shown } from "@/lib/compare";
import { t } from "@/lib/text";

/** The "Quick read" card: four tiles, each naming one shown player. Shown with two players or more. */
export function QuickRead({ shown }: { shown: Shown[] }) {
  return (
    <section className="card" id="cmp-quick">
      <div className="ch">
        <h2 className="ct">{t("compare.quickRead")}</h2>
      </div>
      <div className="tiles">
        {quickRead(shown).map((tile) => (
          <div className="tile" key={tile.label}>
            <b>{tile.surname}</b>
            <span>{tile.label}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** "How each player ranks in the league": one card of seven percentile bars per shown player. */
export default function CompareRanks({ shown, rankedPlayers }: { shown: Shown[]; rankedPlayers: number }) {
  return (
    <div id="cmp-ranks">
      <div className="rowbar">
        <h2 className="h2">{t("compare.ranks")}</h2>
        <span className="cs push">{rankHeading(rankedPlayers)}</span>
      </div>
      <div className="slots pc">
        {shown.map(({ slot, player: p }) => {
          const bars = rankBars(p);
          return (
            <CollapsibleSection
              key={slot}
              id={`cmp-rank-${slot}`}
              starts="closed"
              summary={rankSummary(p)}
              title={
                <>
                  <PlayerPhoto name={p.name} src={p.photo} />
                  <span className="swatch" aria-hidden="true" style={{ "--c": SLOT_COLOURS[slot - 1] } as CSSProperties} />
                  {p.name}
                </>
              }
              titleLevel={3}
              headClassName="pc-head"
              headExtra={<span className="cs">{[p.position, p.club.abbreviation, p.club.left && t("players.left")].filter(Boolean).join(" · ")}</span>}
              className="card"
            >
              {bars ? (
                <div className="bars">
                  {bars.map((b) => (
                    <div key={b.label} className={["bar", b.defence && "def", b.low && "low"].filter(Boolean).join(" ")}>
                      <span>{b.label}</span>
                      <span className="track">{b.value === null ? null : <i style={{ width: `${b.value}%` }} />}</span>
                      <b>{b.value === null ? DASH : b.value}</b>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="empty-line">{NOT_RANKED}</p>
              )}
            </CollapsibleSection>
          );
        })}
      </div>
    </div>
  );
}
