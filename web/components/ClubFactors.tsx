"use client";

import ArrowText from "@/components/ArrowText";
import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import {
  FACTORS_FIRST_SORT,
  FACTOR_COLUMNS,
  FACTOR_STATS,
  factorValue,
  nextColumnSort,
  sortColumn,
  type ClubPageProps,
} from "@/lib/club-page";
import { usePhone } from "@/lib/fold";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

const DASH = "–";

/** The Ratings tab's "Rebounds, fouls and free throws" card: every club's shooting, turnover, rebound, foul and free-throw numbers, sortable. */
export default function ClubFactors({ rows, summary }: ClubPageProps["factors"]) {
  // A phone shows the short club name, so the numbers fit beside it (as Team ratings does).
  const phone = usePhone();
  const [sort, setSort] = useState(FACTORS_FIRST_SORT);
  const sorted = sortColumn(rows, sort.direction, (r) => factorValue(r, sort.key));
  return (
    <CollapsibleSection
      id="cl-factors"
      starts="closed"
      summary={summary}
      title={t("club.factors")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("club.factorsHead")}</span>}
      className="card flush cl-factors"
    >
      <div className="tw">
        <table className="dt plain tight sticky" id="factors-table">
          <thead>
            <tr>
              {FACTOR_COLUMNS.map((c) => (
                <th
                  key={c.key}
                  aria-sort={sort.key === c.key ? sort.direction : undefined}
                  onClick={() => setSort(nextColumnSort(sort, c.key, ["name"]))}
                >
                  <Hint text={c.title} sortable>
                    {c.label}
                  </Hint>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.code} className={r.me ? "me" : undefined}>
                <td>
                  <a className="who" href={r.club.href}>
                    <ClubCrest abbreviation={r.club.abbreviation} src={r.club.crest} />
                    {phone ? r.club.name : r.club.fullName}
                  </a>
                </td>
                {FACTOR_STATS.map((key) => {
                  const value = r.values[key];
                  return <td key={key}>{value === null ? DASH : numberText(value, 1)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="foot">
        <a href={localPath("/about/#team-factors")}><ArrowText text={t("club.whatTheseMean")} /></a>
      </p>
    </CollapsibleSection>
  );
}
