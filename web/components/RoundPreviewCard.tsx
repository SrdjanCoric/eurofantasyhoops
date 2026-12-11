"use client";

import ArrowText from "@/components/ArrowText";
import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import TipoffTime, { useTipoffZone } from "@/components/TipoffTime";
import { usePhone } from "@/lib/fold";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { NO_GAMES, roundPreviewSummary, type RoundPreviewCardProps } from "@/lib/round-preview";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** Rows a phone shows before "Show all N games" is tapped. */
const PHONE_ROWS = 4;

/**
 * The dashboard's "Round preview" card: the next round's games with their tip-offs, each linking to
 * its match page. While a round is in progress it stays on that round: a played game shows its score
 * where the tip-off sits, a postponed one "Postponed". On a phone it shows four games until "Show all" is tapped, and is a collapsible
 * section.
 */
export default function RoundPreviewCard(props: RoundPreviewCardProps) {
  const { round, games, inProgress } = props;
  const zone = useTipoffZone();
  const phone = usePhone();
  const [showAll, setShowAll] = useState(false);
  const capped = phone && !showAll && games.length > PHONE_ROWS;
  const shown = capped ? games.slice(0, PHONE_ROWS) : games;

  return (
    <CollapsibleSection
      id="dash-preview"
      starts="closed"
      summary={roundPreviewSummary(props, zone)}
      title={
        <>
          {t("preview.title")}
          {round !== null && (
            <>
              {" "}
              <span className="r">{t("round.short", { round })}</span>
            </>
          )}
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card s3 fillcard pvcard"
    >
      <p className="h2 pv-sub">{inProgress ? t("preview.subInProgress") : SHOW_PREDICTIONS ? t("preview.subPredictions") : t("preview.sub")}</p>
      {round === null ? (
        <p className="empty">{NO_GAMES}</p>
      ) : (
        <div className="list gap">
          {shown.map((g) => (
            <a key={g.id} className="lr sunk" href={localPath(`/match/${g.id}/`)}>
              <ClubCrest abbreviation={g.home.abbr} src={g.home.crest} />
              <span className="nm">{g.home.abbr}</span>
              <span className="mt pv-time">
                {g.score !== null ? `${g.score[0]} : ${g.score[1]}` : g.postponed ? t("preview.postponed") : <TipoffTime date={g.date} />}
              </span>
              <span className="nm">{g.away.abbr}</span>
              <ClubCrest abbreviation={g.away.abbr} src={g.away.crest} />
            </a>
          ))}
        </div>
      )}
      {capped && (
        <button type="button" className="morebtn pv-more" onClick={() => setShowAll(true)}>
          {t("preview.showAll", { count: games.length })}
        </button>
      )}
      <p className="end">
        <a className="backlink" href={localPath("/round-preview/")}>
          <ArrowText text={t("preview.open")} />
        </a>
      </p>
    </CollapsibleSection>
  );
}
