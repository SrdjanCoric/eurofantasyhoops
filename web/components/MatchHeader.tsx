"use client";

import type { MatchHeaderProps } from "@/lib/match-page";
import { matchTime } from "@/lib/match-page";
import ClubCrest from "./ClubCrest";
import FormSquares from "./FormSquares";
import { useTipoffZone } from "./TipoffTime";

/** What the header's squares cover: the five games before this one (the Comparison tab's row is the form now). */
export const FORM_BEFORE = "Last 5 before this game";

function Side({ club, right, final }: { club: MatchHeaderProps["home"]; right?: boolean; final: boolean }) {
  return (
    <a className={right ? "tm r" : "tm"} href={club.href}>
      <ClubCrest abbreviation={club.abbr} src={club.crest} size="lg" />
      <div>
        <h2>{club.name}</h2>
        <FormSquares results={club.form} title={FORM_BEFORE} />
        {/* Once played, later games can change the club's form now, so the squares say which games they are. */}
        {final && club.form.length > 0 && <small className="fcap">{FORM_BEFORE}</small>}
      </div>
    </a>
  );
}

/** The match page's header card: round and season, both clubs with their form, VS or the final score with "Final" under it, and the info line. */
export default function MatchHeader({ title, heading, home, away, score, result, date, hourConfirmed, arena, referees }: MatchHeaderProps) {
  const zone = useTipoffZone();
  const info = [matchTime(date, hourConfirmed, zone), arena, referees].filter((part): part is string => part !== null);
  return (
    <section className="card mhead">
      <h1 className="top">
        {`${title} `}
        <span className="sr-only">{heading}</span>
      </h1>
      <div className="teams">
        <Side club={home} final={score !== null} />
        {score === null ? (
          <span className="vs">VS</span>
        ) : (
          <span className="res">
            <span className="score">
              <span className={score.home > score.away ? "win" : ""}>{score.home}</span>
              {" : "}
              <span className={score.away > score.home ? "win" : ""}>{score.away}</span>
            </span>
            {result !== null && <span className="fin">{result}</span>}
          </span>
        )}
        <Side club={away} right final={score !== null} />
      </div>
      <div className="info">
        {info.map((part) => (
          <span key={part}>{part}</span>
        ))}
      </div>
    </section>
  );
}
