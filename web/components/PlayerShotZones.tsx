import CollapsibleSection from "@/components/CollapsibleSection";
import { NO_SHOTS_SEASON, ZONES_NOTE, type ShotZonesProps, type ZoneBlock } from "@/lib/shot-zones";

const TONE_CLASS = { up: "pps up-t", down: "pps dn-t" } as const;

function Bar({ label, value, className }: { label: string; value: number; className: string }) {
  return (
    <div className={className}>
      <span>{label}</span>
      <div className="track">
        <i style={{ width: `${value}%` }} />
      </div>
      <b>{value}</b>
    </div>
  );
}

function Zone({ zone }: { zone: ZoneBlock }) {
  return (
    <div className="zone">
      <div className="zh">
        <span className="zt">
          <b>{zone.name}</b>
          {zone.line}
        </span>
        <span className={zone.tone ? TONE_CLASS[zone.tone] : "pps"}>
          {zone.pointsPerShot}
          <small>{zone.league}</small>
        </span>
      </div>
      {zone.ranks ? (
        <div className="two">
          <Bar className="mini freq" label="How often" value={zone.ranks.often} />
          <Bar className="mini" label="Payoff" value={zone.ranks.payoff} />
        </div>
      ) : (
        <div className="none">{zone.noRank}</div>
      )}
    </div>
  );
}

/** The player page's "Shot choice · by zone" card. A collapsible section on a phone, closed at first. */
export default function PlayerShotZones({ empty, headline, intro, zones, foldSummary }: ShotZonesProps) {
  return (
    <CollapsibleSection
      id="pl-shotchoice"
      starts="closed"
      summary={foldSummary}
      title={
        <>
          Shot choice <span className="r">by zone</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={headline && <span className="cs">{headline}</span>}
      className="card pl-shotchoice"
    >
      {empty ? (
        <p className="empty-line">{NO_SHOTS_SEASON}</p>
      ) : (
        <>
          <p className="foot intro">{intro}</p>
          {zones.map((zone) => (
            <Zone key={zone.name} zone={zone} />
          ))}
          <p className="foot">{ZONES_NOTE}</p>
        </>
      )}
    </CollapsibleSection>
  );
}
