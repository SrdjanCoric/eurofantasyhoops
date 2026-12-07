"use client";

import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import { LockTag, MemberLock, memberSummary, NO_DATA, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import { DASH, type CmpRow, type CmpValue, type ComparisonProps } from "@/lib/match-page";
import ClubCrest from "./ClubCrest";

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
        title="Basics"
        titleClassName="ct"
        headClassName="ch"
        headExtra={<span className="cs"># = rank in the league · better value highlighted</span>}
        className="card"
      >
        {basics.rows.map((r) => (
          <Row key={r.label} row={r} />
        ))}
      </CollapsibleSection>
      <CollapsibleSection id="mt-advanced" starts="closed" summary={advanced.summary} title="Advanced stats" titleClassName="ct" headClassName="ch" className="card">
        {advanced.rows.map((r) => (
          <Row key={r.label} row={r} />
        ))}
        <p className="foot">
          Ratings are points per 100 possessions. eFG% gives extra weight to threes. TOV% is the share of possessions lost to turnovers. OREB% and
          DREB% are the share of available rebounds taken.
        </p>
      </CollapsibleSection>
      <CollapsibleSection
        id="mt-dvp"
        starts="closed"
        summary="Fantasy points allowed by position"
        title={
          <>
            Defence vs position <span className="r">fantasy points allowed</span>
          </>
        }
        titleClassName="ct"
        headClassName="ch"
        className="card"
      >
        <p className="small muted cmp-note">
          Club totals per game: everything opposing guards, forwards and centers score. Rank 1 allows the most, the weakest defence, as in the
          defence-vs-position table.
        </p>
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
              Game projection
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
              <p className="small muted cmp-note">A model estimate from the rounds played so far. It does not guarantee the result.</p>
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
