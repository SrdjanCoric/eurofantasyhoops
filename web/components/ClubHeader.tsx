import { Fragment, type ReactNode } from "react";
import type { ClubHeaderProps } from "@/lib/club-page";
import { AS_WRITTEN, t, textParts } from "@/lib/text";
import ClubCrest from "./ClubCrest";
import TextParts from "./TextParts";

const asWritten = { [AS_WRITTEN]: "" };

/** The orange band at the top of the club page: crest tile, name, the club's facts and its season record. */
export default function ClubHeader({ name, abbreviation, crest, season, place, arena, seats, website, coaches, record }: ClubHeaderProps) {
  const lines: ReactNode[] = [season];
  // Place and arena are written as the data gives them; the seats and the link come from the text list.
  const facts: ReactNode[] = [
    place !== null && <span {...asWritten}>{place}</span>,
    arena !== null && <span {...asWritten}>{arena}</span>,
    seats,
    website !== null && (
      <a href={website} target="_blank" rel="noopener">
        {t("club.officialSite")}
      </a>
    ),
  ].filter((f) => f !== null && f !== false);
  if (facts.length > 0) {
    lines.push(
      <>
        {facts.map((fact, i) => (
          <Fragment key={i}>
            {i > 0 && " · "}
            {fact}
          </Fragment>
        ))}
      </>,
    );
  }
  if (coaches.length > 0) {
    lines.push(
      <>
        <TextParts parts={textParts("club.coach", { names: <span {...asWritten}>{coaches.join(", ")}</span>, count: coaches.length })} />
        {coaches.length > 1 && (
          <>
            {" "}
            <span className="note">{t("club.moreCoaches")}</span>
          </>
        )}
      </>,
    );
  }
  return (
    <section className="phero cband" aria-label={t("club.summaryLabel")}>
      <div className="crestbox">
        <ClubCrest abbreviation={abbreviation} src={crest} />
      </div>
      <div>
        <div className="eyebrow">{t("club.eyebrow")}</div>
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
        <span className="lab">{t("club.record")}</span>
        <div className="recchips">
          <span className="rc w" title={t("club.winsTitle")}>
            {record.wins} <small>{t("club.col.w")}</small>
          </span>
          <span className="rc l" title={t("club.lossesTitle")}>
            {record.losses} <small>{t("club.col.l")}</small>
          </span>
          <span className="rc" title={t("club.shareTitle")}>
            {record.share}
          </span>
        </div>
        <span className="lab">
          {t("club.games", { count: record.games })}
          {record.pointDifference !== null && t("club.pointDifference", { diff: record.pointDifference })}
        </span>
      </div>
    </section>
  );
}
