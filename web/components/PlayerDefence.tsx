import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { DEFENCE_NOTE, type DefenceCardProps, type DefenceLine } from "@/lib/player-next-games";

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
          Defence vs position <span className="r">fantasy points allowed</span>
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
          <div className="sub easy">Easiest (allow the most)</div>
          <Lines lines={easiest} />
          <div className="sub hard">Toughest (allow the fewest)</div>
          <Lines lines={toughest} />
          <p className="note">{DEFENCE_NOTE}</p>
        </>
      )}
    </CollapsibleSection>
  );
}
