"use client";

import type { MatchHeaderProps } from "@/lib/match-page";
import { matchTime } from "@/lib/match-page";
import ClubCrest from "./ClubCrest";
import FormSquares from "./FormSquares";
import { useTipoffZone } from "./TipoffTime";

function Side({ club, right }: { club: MatchHeaderProps["home"]; right?: boolean }) {
  return (
    <a className={right ? "tm r" : "tm"} href={club.href}>
      <ClubCrest abbreviation={club.abbr} src={club.crest} size="lg" />
      <div>
        <h2>{club.name}</h2>
        <FormSquares results={club.form} />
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
        <Side club={home} />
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
        <Side club={away} right />
      </div>
      <div className="info">
        {info.map((part) => (
          <span key={part}>{part}</span>
        ))}
      </div>
    </section>
  );
}
