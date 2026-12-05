"use client";

import CollapsibleSection from "@/components/CollapsibleSection";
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
      <span className="c">{row.label}</span>
      <Value value={row.away} form={row.form} outer="r" />
    </div>
  );
}

/** The Comparison tab: the two clubs' crests, then Basics, Advanced stats, Defence vs position and, before the game, Game projection. */
export default function MatchComparison({ home, away, basics, advanced, defence, projection }: ComparisonProps) {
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
            Defence vs position <span className="r">fantasy points</span>
          </>
        }
        titleClassName="ct"
        headClassName="ch"
        className="card"
      >
        <p className="small muted cmp-note">
          Here rank 1 is the best defence (it allows the fewest fantasy points). That is the reverse of the defence-vs-position table, where the
          weakest defence comes first.
        </p>
        {defence.map((r) => (
          <Row key={r.label} row={r} />
        ))}
      </CollapsibleSection>
      {projection && (
        <CollapsibleSection id="mt-projection" starts="closed" summary={projection.summary} title="Game projection" titleClassName="ct" headClassName="ch" className="card">
          <p className="small muted cmp-note">A model estimate from the rounds played so far. It does not guarantee the result.</p>
          {projection.rows.map((r) => (
            <Row key={r.label} row={r} />
          ))}
        </CollapsibleSection>
      )}
    </>
  );
}
