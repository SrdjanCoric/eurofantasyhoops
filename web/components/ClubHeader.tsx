import { Fragment, type ReactNode } from "react";
import type { ClubHeaderProps } from "@/lib/club-page";
import ClubCrest from "./ClubCrest";

/** The orange band at the top of the club page: crest tile, name, the club's facts and its season record. */
export default function ClubHeader({ name, abbreviation, crest, season, facts, website, coaches, record }: ClubHeaderProps) {
  const lines: ReactNode[] = [season];
  if (facts.length > 0 || website !== null) {
    lines.push(
      <>
        {facts.join(" · ")}
        {website !== null && (
          <>
            {facts.length > 0 && " · "}
            <a href={website} target="_blank" rel="noopener">
              official site
            </a>
          </>
        )}
      </>,
    );
  }
  if (coaches.length > 0) {
    lines.push(
      <>
        {`Coach: ${coaches.join(", ")}`}
        {coaches.length > 1 && (
          <>
            {" "}
            <span className="note">(more than one coach this season)</span>
          </>
        )}
      </>,
    );
  }
  return (
    <section className="phero cband" aria-label="Club summary">
      <div className="crestbox">
        <ClubCrest abbreviation={abbreviation} src={crest} />
      </div>
      <div>
        <div className="eyebrow">EuroLeague · Club</div>
        <h1>{name}</h1>
        <div className="meta">
          {lines.map((line, i) => (
            <Fragment key={i}>
              {i > 0 && <br />}
              {line}
            </Fragment>
          ))}
        </div>
      </div>
      <div className="rec">
        <span className="lab">Season record</span>
        <div className="recchips">
          <span className="rc w" title="Wins">
            {record.wins} <small>W</small>
          </span>
          <span className="rc l" title="Losses">
            {record.losses} <small>L</small>
          </span>
          <span className="rc" title="Share of games won">
            {record.share}
          </span>
        </div>
        <span className="lab">
          {record.games === 1 ? "1 game" : `${record.games} games`}
          {record.pointDifference !== null && ` · ${record.pointDifference} point difference (without overtime)`}
        </span>
      </div>
    </section>
  );
}
