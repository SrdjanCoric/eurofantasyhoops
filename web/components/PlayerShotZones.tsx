import CollapsibleSection from "@/components/CollapsibleSection";
import { LockTag, MemberLock, memberSummary, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import { NO_SHOTS_SEASON, ZONES_NOTE, type ShotZonesProps, type ZoneBlock } from "@/lib/shot-zones";
import { t } from "@/lib/text";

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
          <Bar className="mini freq" label={t("zones.often")} value={zone.ranks.often} />
          <Bar className="mini" label={t("zones.payoff")} value={zone.ranks.payoff} />
        </div>
      ) : (
        <div className="none">{zone.noRank}</div>
      )}
    </div>
  );
}

const BACKDROP: Backdrop = { headings: [t("zones.col.zone"), t("player.shooting.perShot"), t("zones.often"), t("zones.payoff")] };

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

const NO_SHOTS = <p className="empty-line">{NO_SHOTS_SEASON}</p>;

/**
 * The player page's "Shot choice · by zone" card. A collapsible section on a phone, closed at first.
 * Without `lock` (accounts off) it is open to everyone: `data` is drawn in the built page, and null
 * means the export has no shots file for him. With `lock` it is a locked block: its numbers come only
 * from `data` handed to it in the browser, and without them `view` says what shows.
 */
export default function PlayerShotZones({ lock, data, view = SIGNED_OUT_VIEW }: { lock?: LockProps; data: ShotZonesProps | null; view?: MemberView }) {
  return (
    <CollapsibleSection
      id="pl-shotchoice"
      starts="closed"
      summary={data ? data.foldSummary : lock ? memberSummary(lock.access, view) : NO_SHOTS_SEASON}
      title={
        <>
          {t("zones.title")} <span className="r">{t("zones.sub")}</span>
          <LockTag lock={lock} />
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={data?.headline && <span className="cs">{data.headline}</span>}
      className="card pl-shotchoice"
      access={lock?.access.level}
    >
      {data ? <ShotZonesBody {...data} /> : lock ? <MemberLock {...lock} backdrop={BACKDROP} view={view} empty={NO_SHOTS} /> : NO_SHOTS}
    </CollapsibleSection>
  );
}
