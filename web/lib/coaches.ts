// The Coaches section of /prices/: each club's head coach as the fantasy game sells him, from
// coaches.json joined to clubs.json by league club code. Points per credit comes from the export;
// the page only formats and sorts.
import { nameKey } from "@/lib/all-players";
import { numberText } from "@/lib/minus";
import type { SiteData } from "@/lib/site-data";
import { clubHref } from "@/lib/standings";
import { t } from "@/lib/text";

type Image = (file: string | null) => string | null;

/** What a missing name or number shows. */
export const COACH_DASH = "–";

export type CoachRow = {
  club: string;
  /** Null when the fantasy game gives no name. */
  name: string | null;
  nameKey: string | null;
  clubName: string;
  clubKey: string;
  abbr: string;
  crest: string | null;
  href: string;
  credits: number | null;
  points: number | null;
  perCredit: number | null;
};

export type CoachKey = "coach" | "club" | "credits" | "points" | "perCredit";
export type CoachSort = { key: CoachKey; direction: "ascending" | "descending" };

export const COACH_LABELS: Record<CoachKey, string> = {
  coach: t("coaches.col.coach"),
  club: t("injuries.col.club"),
  credits: t("coaches.col.credits"),
  points: t("coaches.col.points"),
  perCredit: t("coaches.col.perCredit"),
};
export const COACH_DESKTOP: CoachKey[] = ["coach", "club", "credits", "points", "perCredit"];
/** The numbers come before the club on a phone, so Pts/cr shows before the table scrolls sideways. */
export const COACH_PHONE: CoachKey[] = ["coach", "perCredit", "points", "credits", "club"];

export const COACH_FIRST_SORT: CoachSort = { key: "perCredit", direction: "descending" };

/** Every club's coach, club short name A to Z (the order ties keep). */
export function coachRows(data: Pick<SiteData, "coaches" | "clubs">, image: Image): CoachRow[] {
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  return data.coaches
    .map((c): CoachRow => {
      const club = clubs.get(c.club);
      if (!club) throw new Error(`coaches.json lists club ${c.club}, which clubs.json does not hold`);
      return {
        club: c.club,
        name: c.name,
        nameKey: c.name === null ? null : nameKey(c.name),
        clubName: club.short_name,
        clubKey: nameKey(club.short_name),
        abbr: club.fantasy_code,
        crest: image(club.crest_file),
        href: clubHref(c.club),
        credits: c.credits,
        points: c.points,
        perCredit: c.points_per_credit,
      };
    })
    .sort((a, b) => a.clubKey.localeCompare(b.clubKey));
}

/** A number to `digits` decimals with a true minus sign, or the dash. */
export const coachNumber = (value: number | null, digits: number) => (value === null ? COACH_DASH : numberText(value, digits));

function sortValue(row: CoachRow, key: CoachKey): number | string | null {
  switch (key) {
    case "coach":
      return row.nameKey;
    case "club":
      return row.clubKey;
    case "credits":
      return row.credits;
    case "points":
      return row.points;
    case "perCredit":
      return row.perCredit;
  }
}

/** The rows in the sort's order; a missing value sorts last in both directions and ties keep the base order. */
export function sortCoaches(rows: CoachRow[], sort: CoachSort): CoachRow[] {
  const sign = sort.direction === "ascending" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = sortValue(a, sort.key);
    const y = sortValue(b, sort.key);
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    if (typeof x === "string") return sign * x.localeCompare(y as string);
    return sign * (x - (y as number));
  });
}

/** Clicking a column: the other way round on the same column, else A to Z for a name and highest first for a number. */
export function nextCoachSort(sort: CoachSort, key: CoachKey): CoachSort {
  if (sort.key === key) return { key, direction: sort.direction === "descending" ? "ascending" : "descending" };
  return { key, direction: key === "coach" || key === "club" ? "ascending" : "descending" };
}
