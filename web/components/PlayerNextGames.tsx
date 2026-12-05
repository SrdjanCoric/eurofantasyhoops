import ClampText from "@/components/ClampText";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { NextGamesCardProps } from "@/lib/player-next-games";

const DASH = "—";

function Badge({ level }: { level: number | null }) {
  return level === null ? <span className="fdr nd">{DASH}</span> : <span className={`fdr f${level}`}>{level}</span>;
}

/** The player page's "Next five games" card: one row per fixture with its four marks. Closed at first on a phone. */
export default function PlayerNextGames({ explanation, rows, empty, summary }: NextGamesCardProps) {
  return (
    <CollapsibleSection
      id="pl-next"
      starts="closed"
      summary={summary}
      title="Next five games"
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">matchup · difficulty · defence vs position · personal</span>}
      className="card pl-next"
    >
      <ClampText className="foot">{explanation}</ClampText>
      {empty !== null ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <div className="list gap">
          {rows.map((r) => (
            <div className="ng" key={r.gameCode}>
              <span className="rd">{r.round}</span>
              <ClubCrest abbreviation={r.abbr} src={r.crest} />
              <span className="nm">{r.opponent}</span>
              <span className="ha">{r.venue}</span>
              <div className="marks">
                <div className="fdrcol">
                  {r.matchup === null ? <span className="delta nd">{DASH}</span> : <span className={`delta ${r.matchup.tone}`}>{r.matchup.text}</span>}
                  Matchup
                </div>
                <div className="fdrcol">
                  <Badge level={r.team.level} />
                  {r.team.label}
                </div>
                <div className="fdrcol">
                  <Badge level={r.defence} />
                  Defence
                </div>
                <div className="fdrcol">
                  <Badge level={r.personal} />
                  Personal
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}
