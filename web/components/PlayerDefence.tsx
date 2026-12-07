import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { DEFENCE_NOTE, type DefenceCardProps, type DefenceLine } from "@/lib/player-next-games";
import { t } from "@/lib/text";

function Lines({ lines }: { lines: DefenceLine[] }) {
  return (
    <div className="list">
      {lines.map((l) => (
        <div className="lr" key={l.club}>
          <ClubCrest abbreviation={l.abbr} src={l.crest} />
          <span className="nm">{l.abbr}</span>
          <span className="chipv">{l.chip}</span>
        </div>
      ))}
    </div>
  );
}

/** The player page's "Defence vs position" card for his position. Closed at first on a phone. */
export default function PlayerDefence({ caption, easiest, toughest, empty, summary }: DefenceCardProps) {
  return (
    <CollapsibleSection
      id="pl-dvp"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("match.dvp")} <span className="r">{t("match.dvpSub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={caption === null ? undefined : <span className="cs">{caption}</span>}
      className="card pl-dvp"
    >
      {empty !== null ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <>
          <div className="sub easy">{t("player.defence.easiest")}</div>
          <Lines lines={easiest} />
          <div className="sub hard">{t("player.defence.toughest")}</div>
          <Lines lines={toughest} />
          <p className="note">{DEFENCE_NOTE}</p>
        </>
      )}
    </CollapsibleSection>
  );
}
