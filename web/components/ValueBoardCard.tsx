import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import ScrollFade from "@/components/ScrollFade";
import type { ValueBoardProps } from "@/lib/value-board";

/** The dashboard's "Value board" card: fantasy points per credit, best first. A collapsible section on a phone. */
export default function ValueBoardCard({ rows, summary, empty }: ValueBoardProps) {
  return (
    <CollapsibleSection
      id="dash-value"
      starts="closed"
      summary={summary}
      title={
        <>
          Value board <span className="r">fantasy points per credit</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">best ratio</span>}
      className="card s6"
    >
      {rows.length === 0 ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <ScrollFade className="list scroll value-list">
          {rows.map((r) => (
            <a key={r.href} className="lr" href={r.href}>
              <PlayerPhoto name={r.name} src={r.photo} />
              <span className="nm">{r.name}</span>
              <span className="val mt">
                {r.credits} cr · {r.abbr}
              </span>
              <span className="valnum">{r.ratio}</span>
            </a>
          ))}
        </ScrollFade>
      )}
    </CollapsibleSection>
  );
}
