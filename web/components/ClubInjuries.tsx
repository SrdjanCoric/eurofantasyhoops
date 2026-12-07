"use client";

import ArrowText from "@/components/ArrowText";
import CollapsibleSection from "@/components/CollapsibleSection";
import InjuryNote from "@/components/InjuryNote";
import type { ClubPageProps } from "@/lib/club-page";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** The Overview's "Injury report" card: the club's players on the injury list, each with our note and its source. */
export default function ClubInjuries({ rows, summary }: ClubPageProps["injuries"]) {
  return (
    <CollapsibleSection
      id="cl-injuries"
      starts="closed"
      summary={summary}
      title={t("injury.title")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={
        <a className="backlink" href={localPath("/injuries/")}>
          <ArrowText text={t("club.fullReport")} />
        </a>
      }
      className="card"
    >
      {rows.length === 0 ? (
        <p className="empty-line">{t("club.noInjuriesSentence")}</p>
      ) : (
        <div className="irgrid">
          {rows.map((r) => (
            <div className="ir" key={r.code}>
              <span className="ps">{r.position}</span>
              <div>
                <div className="top">
                  <a href={r.href}>{r.name}</a>
                  <span className={`pill soft ${r.pill.style}`}>{r.pill.label}</span>
                </div>
                {r.applies !== null && <div className="mt">{r.applies}</div>}
                {r.note.length > 0 && (
                  <p>
                    <InjuryNote sentences={r.note} />
                    {r.source && (
                      <>
                        {" "}
                        <a className="mt" href={r.source.href} target="_blank" rel="noopener" title={t("source.title", { host: r.source.host })}>
                          {t("source.link")}
                        </a>
                      </>
                    )}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}
