"use client";

import { useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import { usePhone } from "@/lib/fold";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import {
  RATINGS_FIRST_SORT,
  RATING_COLUMNS,
  nextColumnSort,
  ratingValue,
  signed,
  sortColumn,
  type ClubPageProps,
} from "@/lib/club-page";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";

const DASH = "–";
const decimal = (value: number | null) => (value === null ? DASH : numberText(value, 1));

function Net({ value }: { value: number | null }) {
  if (value === null) return <>{DASH}</>;
  const shown = Number(value.toFixed(1));
  return <b className={shown > 0 ? "up-t" : shown < 0 ? "dn-t" : undefined}>{signed(value)}</b>;
}

/**
 * The Ratings tab's "Team ratings" card: offence, defence, net and pace of every club, sortable.
 * Full width while "Schedule strength" is hidden with the predictions. A phone shows the short club
 * name, so the long sponsor names do not push the numbers off the screen.
 */
export default function ClubTeamRatings({ rows, summary }: ClubPageProps["teamRatings"]) {
  const phone = usePhone();
  const [sort, setSort] = useState(RATINGS_FIRST_SORT);
  const sorted = sortColumn(rows, sort.direction, (r) => ratingValue(r, sort.key));
  return (
    <CollapsibleSection
      id="cl-team-ratings"
      starts="open"
      summary={summary}
      title={
        <>
          {t("club.teamRatings")} <span className="r">{t("club.teamRatingsSub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("club.teamRatingsHead")}</span>}
      className={SHOW_PREDICTIONS ? "card s6" : "card s12"}
    >
      <div className="tw">
        <table className="dt plain tight" id="ratings-table">
          <thead>
            <tr>
              {RATING_COLUMNS.map((c) => (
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
                <td>{decimal(r.offence)}</td>
                <td>{decimal(r.defence)}</td>
                <td>
                  <Net value={r.net} />
                </td>
                <td>{decimal(r.pace)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </CollapsibleSection>
  );
}
