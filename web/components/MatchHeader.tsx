"use client";

import type { MatchHeaderProps } from "@/lib/match-page";
import { matchTime } from "@/lib/match-page";
import ClubCrest from "./ClubCrest";
import FormSquares from "./FormSquares";
import { useTipoffZone } from "./TipoffTime";
import TextParts from "./TextParts";
import { AS_WRITTEN, t, textParts } from "@/lib/text";

const asWritten = { [AS_WRITTEN]: "" };

/** What the header's squares cover: the five games before this one (the Comparison tab's row is the form now). */
export const FORM_BEFORE = t("match.formBefore", { count: 5 });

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
  // The arena and the referees' names are written as the data gives them.
  const info = [
    <span key="time">{matchTime(date, hourConfirmed, zone)}</span>,
    arena !== null && (
      <span key="arena" {...asWritten}>
        {arena}
      </span>
    ),
    referees !== null && (
      <span key="referees">
        <TextParts parts={textParts("match.referees", { names: <span {...asWritten}>{referees.join(", ")}</span> })} />
      </span>
    ),
  ];
  return (
    <section className="card mhead">
      <h1 className="top">
        {`${title} `}
        <span className="sr-only">{heading}</span>
      </h1>
      <div className="teams">
        <Side club={home} final={score !== null} />
        {score === null ? (
          <span className="vs">{t("match.vs")}</span>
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
        {info}
      </div>
    </section>
  );
}
