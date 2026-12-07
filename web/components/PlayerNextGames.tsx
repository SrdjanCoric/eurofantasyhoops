import ClampText from "@/components/ClampText";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { TipoffDate } from "@/components/TipoffTime";
import type { NextGamesCardProps } from "@/lib/player-next-games";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { t } from "@/lib/text";

const DASH = "—";

function Badge({ level }: { level: number | null }) {
  return level === null ? <span className="fdr nd">{DASH}</span> : <span className={`fdr f${level}`}>{level}</span>;
}

/**
 * The player page's "Next five games" card: one row per fixture with its four marks, or, while
 * predictions are hidden, with its tip-off instead. Closed at first on a phone.
 */
export default function PlayerNextGames({ explanation, rows, empty, summary }: NextGamesCardProps) {
  return (
    <CollapsibleSection
      id="pl-next"
      starts="closed"
      summary={summary}
      title={t("nextGames.title")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={SHOW_PREDICTIONS ? <span className="cs">{t("nextGames.head")}</span> : undefined}
      className={SHOW_PREDICTIONS ? "card pl-next" : "card pl-next dates"}
    >
      {explanation !== null && <ClampText className="foot">{explanation}</ClampText>}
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
              {SHOW_PREDICTIONS ? (
                <div className="marks">
                  <div className="fdrcol">
                    {r.matchup === null ? <span className="delta nd">{DASH}</span> : <span className={`delta ${r.matchup.tone}`}>{r.matchup.text}</span>}
                    {t("nextGames.matchup")}
                  </div>
                  <div className="fdrcol">
                    <Badge level={r.team.level} />
                    {r.team.label}
                  </div>
                  <div className="fdrcol">
                    <Badge level={r.defence} />
                    {t("nextGames.defence")}
                  </div>
                  <div className="fdrcol">
                    <Badge level={r.personal} />
                    {t("nextGames.personal")}
                  </div>
                </div>
              ) : (
                <span className="when">
                  <TipoffDate date={r.date} />
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}
