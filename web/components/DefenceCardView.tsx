import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { DefenceCardProps } from "@/lib/defence-vs-position";

/**
 * The dashboard's "Defence vs position" card: the five clubs that allow the most PIR per game to
 * guards, to forwards and to centers, side by side (one under another on a phone), and a link that
 * opens the full clubs table in the players section. A collapsible section on a phone.
 */
export default function DefenceCardView({ lists, summary, empty }: DefenceCardProps) {
  const played = lists.some((l) => l.rows.length > 0);
  return (
    <CollapsibleSection
      id="dash-dvp"
      starts="closed"
      summary={summary}
      title={
        <>
          Defence vs position <span className="r">PIR allowed per game</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={
        <a className="cs dvp-full" href="#p-dvp">
          Full table
        </a>
      }
      className="card s12"
    >
      {!played ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <div className="dvp-tops">
          {lists.map((l) => (
            <div className="dvp-top" key={l.position}>
              <h3>{l.label}</h3>
              <div className="list">
                {l.rows.map((r) => (
                  <a key={r.club} className="lr" href={r.href}>
                    <span className="rk">{r.rank}</span>
                    <ClubCrest abbreviation={r.abbr} src={r.crest} />
                    <span className="nm">{r.name}</span>
                    <span className="val big">{r.value}</span>
                  </a>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <p className="foot">Rank 1 allows the most PIR to that position, the weakest defence. Club totals per game, from the games played.</p>
    </CollapsibleSection>
  );
}
