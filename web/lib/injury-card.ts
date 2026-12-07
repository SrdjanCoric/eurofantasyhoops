// The dashboard injury card's data and wording. The rows come from injuries.json, with names and
// positions from players.json, the shown abbreviation from clubs.json and fantasy ownership from
// all-players.json; this module only looks them up, orders, labels and counts them.
import { firstSentence, noteSentences, type NoteSentence } from "@/lib/injury-note";
import { smallPhoto } from "@/lib/player-image";
import type { InjuryEntry, InjuryStatus, SiteData } from "@/lib/site-data";
import { t } from "@/lib/text";

/** Pill label and mock-up style per status key, in the order the status picker lists them. */
export const STATUSES: { key: InjuryStatus; label: string; style: string }[] = [
  { key: "expected", label: t("injury.expected"), style: "st-exp" },
  { key: "gtd", label: t("injury.gtd"), style: "st-gtd" },
  { key: "not_in_squad", label: t("injury.notInSquad"), style: "st-nis" },
  { key: "doubtful", label: t("injury.doubtful"), style: "st-doubt" },
  { key: "out", label: t("injury.out"), style: "st-out" },
  { key: "unknown", label: t("injury.unknown"), style: "st-unk" },
];

/**
 * The statuses a player table shows as the one tag after a name; every other status shows none.
 * "unknown" is the Uncertain tag: on an injury report with no clear status (e.g. coach's decision).
 */
export type TableStatus = "out" | "doubtful" | "gtd" | "unknown";
const TABLE_STATUSES: ReadonlySet<InjuryStatus> = new Set(["out", "doubtful", "gtd", "unknown"]);

/** The tag a player table shows for an injury-list status, or null for none. */
export const tableStatus = (status: InjuryStatus | undefined): TableStatus | null =>
  status !== undefined && TABLE_STATUSES.has(status) ? (status as TableStatus) : null;

/** The injury-list fields a tag's hover text is made from. */
export type HintSource = Pick<InjuryEntry, "status" | "note_parts" | "reason">;

/**
 * An Uncertain tag's hover (long-press on a phone) text: the source's reason, which the note gives
 * as its first sentence ("Coach's decision", "Hamstring injury"); null when the source gives none
 * and for every other tag.
 */
export function statusHint(entry: HintSource | undefined): string | null {
  if (!entry || entry.status !== "unknown" || entry.reason === "none") return null;
  return firstSentence(entry.note_parts) || null;
}

/** A status's pill label and style. */
export const statusPill = (status: InjuryStatus) => STATUSES.find((s) => s.key === status)!;

export type InjuryRow = {
  /** The league player code; unique in the list. */
  code: string;
  name: string;
  /** G, F or C; null when players.json has no position. */
  position: string | null;
  note: NoteSentence[];
  status: InjuryStatus;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  club: string;
  photo: string | null;
  crest: string | null;
};

/** A picker option: `value` "" is the "All" option. */
export type InjuryOption = { value: string; label: string };

export type InjuryCardProps = {
  rows: InjuryRow[];
  statusOptions: InjuryOption[];
  clubOptions: InjuryOption[];
  /** The line under "Injury report" while the section is closed on a phone. */
  summary: string;
};

export const NOBODY_LISTED = t("injury.nobody");

/** The statuses the card lists first: the players a manager most needs to replace. */
const FIRST: ReadonlySet<InjuryStatus> = new Set(["out", "doubtful"]);

function count<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/**
 * Everything the card shows, from the checked data. Out and Doubtful players come first, then the
 * rest; each part runs from the most owned down, unknown ownership last, ties in the file's order.
 * `image` turns a `photo_file` or `crest_file` into the address the page shows, or null for the
 * placeholder. Throws, failing the build, when an entry names a player or club the other files do
 * not hold.
 */
export function injuryCardProps(data: SiteData, image: (file: string | null) => string | null): InjuryCardProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const ownership = new Map(data.allPlayers.players.map((r) => [r.code, r.ownership_pct]));
  const owned = (code: string) => ownership.get(code) ?? -1;
  const entries = [...data.injuries.entries].sort(
    (a, b) => Number(FIRST.has(b.status)) - Number(FIRST.has(a.status)) || owned(b.player_code) - owned(a.player_code),
  );
  const rows = entries.map((e): InjuryRow => {
    const p = players.get(e.player_code);
    if (!p) throw new Error(`injuries.json lists player ${e.player_code}, which players.json does not hold`);
    const club = clubs.get(e.club);
    if (!club) throw new Error(`injuries.json gives player ${e.player_code} club ${e.club}, which clubs.json does not hold`);
    return {
      code: p.code,
      name: p.name,
      position: p.position === null ? null : p.position[0],
      note: noteSentences(e.note_parts),
      status: e.status,
      club: club.fantasy_code,
      photo: smallPhoto(p, image),
      crest: image(club.crest_file),
    };
  });

  const byStatus = count(rows, (r) => r.status);
  const byClub = count(rows, (r) => r.club);
  const statusOptions = [
    { value: "", label: t("injury.allStatuses", { count: rows.length }) },
    ...STATUSES.filter((s) => byStatus.has(s.key)).map((s) => ({ value: s.key, label: `${s.label} (${byStatus.get(s.key)})` })),
  ];
  const clubOptions = [
    { value: "", label: t("injury.allClubs", { count: byClub.size }) },
    ...[...byClub.keys()].sort().map((abbr) => ({ value: abbr, label: `${abbr} (${byClub.get(abbr)})` })),
  ];

  const out = byStatus.get("out") ?? 0;
  const summary =
    rows.length === 0 ? NOBODY_LISTED : out === 0 ? t("injury.listed", { count: rows.length }) : t("injury.listedOut", { count: rows.length, out });
  return { rows, statusOptions, clubOptions, summary };
}
