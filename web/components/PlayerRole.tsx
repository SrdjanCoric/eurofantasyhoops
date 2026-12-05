import CollapsibleSection from "@/components/CollapsibleSection";
import { NOT_RANKED_TEXT, type RoleBar, type RoleCardProps } from "@/lib/player-percentiles";

function Bars({ bars, defence }: { bars: RoleBar[]; defence: boolean }) {
  return (
    <div className="bars">
      {bars.map((b) => (
        <div key={b.label} className={defence ? "bar def" : "bar"}>
          {b.label}
          <span className="track">{b.score === null ? null : <i style={{ width: `${b.score}%` }} />}</span>
          <b>{b.text}</b>
        </div>
      ))}
    </div>
  );
}

/** The player page's "Role what he does on court" card. A collapsible section on a phone, closed at first. */
export default function PlayerRole({ ranked, chips, offence, defence, footnote, summary }: RoleCardProps) {
  return (
    <CollapsibleSection
      id="pl-role"
      starts="closed"
      summary={summary}
      title={
        <>
          Role <span className="r">what he does on court</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">percentiles</span>}
      className="card pl-role"
    >
      {ranked ? (
        <>
          {chips.length > 0 && (
            <div className="role-chips">
              {chips.map((c) => (
                <span key={c.label} className={c.defence ? "tag-role def" : "tag-role"}>
                  {c.label}
                </span>
              ))}
            </div>
          )}
          <div className="sub">On offence</div>
          <Bars bars={offence} defence={false} />
          <div className="sub">On defence</div>
          <Bars bars={defence} defence />
        </>
      ) : (
        <p className="empty-line">{NOT_RANKED_TEXT}</p>
      )}
      <p className="foot">{footnote}</p>
    </CollapsibleSection>
  );
}
