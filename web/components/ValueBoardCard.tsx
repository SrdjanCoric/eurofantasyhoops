"use client";

import ArrowText from "@/components/ArrowText";
import { useState } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import ShowMoreList from "@/components/ShowMoreList";
import { t } from "@/lib/text";
import type { ValueBoardProps } from "@/lib/value-board";
import { localPath } from "@/lib/language";

/**
 * The dashboard's "Value board" card: fantasy points per credit, best first, over the season or
 * the last 5 games. Each list opens on its twelve best ranks and grows by ten with "Show 10 more",
 * inside the same box. Every visit starts on Season; the choice is not kept, and switching starts
 * the other list again at its first rows. A collapsible section on a phone.
 */
export default function ValueBoardCard({ season, last5, empty, rule }: ValueBoardProps) {
  const [recent, setRecent] = useState(false);
  const { rows, more, summary } = recent ? last5 : season;
  return (
    <CollapsibleSection
      id="dash-value"
      starts="closed"
      summary={summary}
      title={
        <>
          <span id="value-title">{t("value.title")}</span>{" "}
          <span className="r">{t("value.sub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("value.best")}</span>}
      className="card s6"
    >
      <div className="seg value-seg" role="group" aria-label={t("value.games")}>
        <button type="button" aria-pressed={!recent} onClick={() => setRecent(false)}>
          {t("value.season")}
        </button>
        <button type="button" aria-pressed={recent} onClick={() => setRecent(true)}>
          {t("value.last5")}
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="empty-line">{empty}</p>
      ) : (
        <ShowMoreList
          key={recent ? "last5" : "season"}
          className="list scroll value-list"
          describedBy="value-title"
          more={more}
          rows={rows.map((r) => (
            <a key={r.href} className="lr" href={r.href}>
              <PlayerPhoto name={r.name} src={r.photo} />
              <span className="nm">{r.name}</span>
              <span className="val mt">
                {t("value.credits", { credits: r.credits, club: r.abbr })}
              </span>
              <span className="valnum">{r.ratio}</span>
            </a>
          ))}
        />
      )}
      <p className="leaders-more">
        <span className="cs leaders-min">{rule}</span>
        <a className="backlink" href={localPath("/prices/#coaches")}>
          <ArrowText text={t("value.coaches")} />
        </a>
      </p>
    </CollapsibleSection>
  );
}
