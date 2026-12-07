"use client";

import ArrowText from "@/components/ArrowText";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import { LockTag, MemberLock, memberSummary, NO_DATA, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import { DASH, type CmpRow, type CmpValue, type ComparisonProps } from "@/lib/match-page";
import ClubCrest from "./ClubCrest";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** A value with its rank on the outer side, so both clubs' values sit next to the centre label. */
function Value({ value, form, outer }: { value: CmpValue; form: boolean; outer: "l" | "r" }) {
  const rank = value.rank !== null && <small>#{value.rank}</small>;
  const shown = <span className={value.best ? "best" : undefined}>{form && value.text !== DASH ? <span className="ftxt">{value.text}</span> : value.text}</span>;
  return (
    <span className={outer}>
      {outer === "l" && rank}
      {shown}
      {outer === "r" && rank}
    </span>
  );
}

function Row({ row }: { row: CmpRow }) {
  return (
    <div className="cmp">
      <Value value={row.home} form={row.form} outer="l" />
      <span className="c">
        <Hint text={row.title}>{row.label}</Hint>
      </span>
      <Value value={row.away} form={row.form} outer="r" />
    </div>
  );
}

/** The game projection has no column headings: its backdrop is grey bars only. */
const PROJECTION_BACKDROP: Backdrop = { headings: [null, null, null] };

/**
 * The Comparison tab: the two clubs' crests, then Basics, Advanced stats, Defence vs position and,
 * before the game, Game projection. Without `projectionLock` (accounts off) the projection is open to
 * everyone and drawn in the built page; with it, its numbers come only from data handed to it in the browser.
 */
export default function MatchComparison({
  home,
  away,
  basics,
  advanced,
  defence,
  projection,
  projectionLock,
  projectionView = SIGNED_OUT_VIEW,
}: ComparisonProps & { projectionLock?: LockProps; projectionView?: MemberView }) {
  return (
    <>
      <div className="cmphead">
        <span>
          <ClubCrest abbreviation={home.abbr} src={home.crest} />
          {home.abbr}
        </span>
        <span>
          {away.abbr}
          <ClubCrest abbreviation={away.abbr} src={away.crest} />
        </span>
      </div>
      <CollapsibleSection
        id="mt-basics"
        starts="open"
        summary={basics.summary}
        title={t("match.basics")}
        titleClassName="ct"
        headClassName="ch"
        headExtra={<span className="cs">{t("match.basicsHead")}</span>}
        className="card"
      >
        {basics.rows.map((r) => (
          <Row key={r.label} row={r} />
        ))}
      </CollapsibleSection>
      <CollapsibleSection id="mt-advanced" starts="closed" summary={advanced.summary} title={t("match.advanced")} titleClassName="ct" headClassName="ch" className="card">
        {advanced.rows.map((r) => (
          <Row key={r.label} row={r} />
        ))}
        <p className="foot">
          <a href={localPath("/about/#match-advanced")}><ArrowText text={t("club.whatTheseMean")} /></a>
        </p>
      </CollapsibleSection>
      <CollapsibleSection
        id="mt-dvp"
        starts="closed"
        summary={t("match.dvpSummary")}
        title={
          <>
            {t("match.dvp")} <span className="r">{t("match.dvpSub")}</span>
          </>
        }
        titleClassName="ct"
        headClassName="ch"
        className="card"
      >
        <p className="small muted cmp-note">{t("match.dvpNote")}</p>
        {defence.map((r) => (
          <Row key={r.label} row={r} />
        ))}
      </CollapsibleSection>
      {projection && (
        <CollapsibleSection
          id="mt-projection"
          starts="closed"
          summary={projection.numbers ? projection.numbers.summary : projectionLock ? memberSummary(projectionLock.access, projectionView) : NO_DATA}
          title={
            <>
              {t("match.projection")}
              <LockTag lock={projectionLock} />
            </>
          }
          titleClassName="ct"
          headClassName="ch"
          className="card"
          access={projectionLock?.access.level}
        >
          {projection.numbers ? (
            <>
              <p className="small muted cmp-note">{t("match.projectionNote")}</p>
              {projection.numbers.rows.map((r) => (
                <Row key={r.label} row={r} />
              ))}
            </>
          ) : projectionLock ? (
            <MemberLock {...projectionLock} backdrop={PROJECTION_BACKDROP} view={projectionView} />
          ) : (
            <p className="empty-line">{NO_DATA}</p>
          )}
        </CollapsibleSection>
      )}
    </>
  );
}
