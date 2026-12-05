import CollapsibleSection from "@/components/CollapsibleSection";
import LockedBlock, { AccessTag, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { lockMessage, SIGNED_OUT } from "@/lib/access";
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

const BACKDROP: Backdrop = { headings: ["Zone", "Points per shot", "How often", "Payoff"] };

/** The card's numbers: the intro line and one block per zone. */
function ShotZonesBody({ empty, intro, zones }: ShotZonesProps) {
  return empty ? (
    <p className="empty-line">{NO_SHOTS_SEASON}</p>
  ) : (
    <>
      <p className="foot intro">{intro}</p>
      {zones.map((zone) => (
        <Zone key={zone.name} zone={zone} />
      ))}
      <p className="foot">{ZONES_NOTE}</p>
    </>
  );
}

/**
 * The player page's "Shot choice · by zone" card. A collapsible section on a phone, closed at first.
 * Its numbers come only from `data` handed to it in the browser; without them it is locked.
 */
export default function PlayerShotZones({ lock, data }: { lock: LockProps; data: ShotZonesProps | null }) {
  return (
    <CollapsibleSection
      id="pl-shotchoice"
      starts="closed"
      summary={data ? data.foldSummary : lockMessage(lock.access, SIGNED_OUT).heading}
      title={
        <>
          Shot choice <span className="r">by zone</span> <AccessTag level={lock.access.level} />
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={data?.headline && <span className="cs">{data.headline}</span>}
      className="card pl-shotchoice"
      access={lock.access.level}
    >
      {data ? <ShotZonesBody {...data} /> : <LockedBlock {...lock} backdrop={BACKDROP} />}
    </CollapsibleSection>
  );
}
