import CollapsibleSection from "@/components/CollapsibleSection";
import { NO_AWARDS, type AwardsCardProps } from "@/lib/round-awards";
import { t } from "@/lib/text";

/** The player page's "Round awards" card: the awards he has won and the key to all six. Closed at first on a phone. */
export default function PlayerAwards({ season, surname, won, tiles, note, summary }: AwardsCardProps) {
  return (
    <CollapsibleSection
      id="pl-awards"
      starts="closed"
      summary={summary}
      title={t("awards.title")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{season}</span>}
      className="card pl-awards"
    >
      <div className="awards">
        <div>
          <div className="sub">{t("awards.wonBy", { name: surname })}</div>
          {won.length === 0 ? (
            <p className="empty-line">{t("awards.noneSentence", { text: NO_AWARDS })}</p>
          ) : (
            won.map((w) => (
              <div key={w.name} className="award">
                <span>
                  {w.name}
                  <small>{w.meaning}</small>
                </span>
                <span className="chipv">{w.chip}</span>
              </div>
            ))
          )}
        </div>
        <div>
          <div className="sub">{t("awards.all")}</div>
          <div className="awkey">
            {tiles.map((tile) => (
              <div key={tile.name} className={tile.won ? "won" : undefined}>
                {tile.name}
                <small>{tile.meaning}</small>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="note">{note}</p>
    </CollapsibleSection>
  );
}
