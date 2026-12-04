// The dashboard injury card's data and wording. The rows come from injuries.json in the file's
// order, with names and positions from players.json and the shown abbreviation from clubs.json;
// this module only looks them up, labels them and counts them.
import type { InjuryStatus, SiteData } from "@/lib/site-data";

/** Pill label and mock-up style per status key, in the order the status picker lists them. */
export const STATUSES: { key: InjuryStatus; label: string; style: string }[] = [
  { key: "expected", label: "Expected", style: "st-exp" },
  { key: "gtd", label: "Game-time decision", style: "st-gtd" },
  { key: "not_in_squad", label: "Not in squad", style: "st-nis" },
  { key: "doubtful", label: "Doubtful", style: "st-doubt" },
  { key: "out", label: "Out", style: "st-out" },
  { key: "unknown", label: "Unknown", style: "st-unk" },
];

export type InjuryRow = {
  /** The league player code; unique in the list. */
  code: string;
  name: string;
  /** G, F or C; null when players.json has no position. */
  position: string | null;
  note: string;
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

export const NOBODY_LISTED = "No players are listed.";

function count<T>(items: T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) counts.set(key(item), (counts.get(key(item)) ?? 0) + 1);
  return counts;
}

/**
 * Everything the card shows, from the checked data. `image` turns a `photo_file` or `crest_file`
 * into the address the page shows, or null for the placeholder. Throws, failing the build, when an
 * entry names a player or club the other files do not hold.
 */
export function injuryCardProps(data: SiteData, image: (file: string | null) => string | null): InjuryCardProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  const rows = data.injuries.entries.map((e): InjuryRow => {
    const p = players.get(e.player_code);
    if (!p) throw new Error(`injuries.json lists player ${e.player_code}, which players.json does not hold`);
    const club = clubs.get(e.club);
    if (!club) throw new Error(`injuries.json gives player ${e.player_code} club ${e.club}, which clubs.json does not hold`);
    return {
      code: p.code,
      name: p.name,
      position: p.position === null ? null : p.position[0],
      note: e.note,
      status: e.status,
      club: club.fantasy_code,
      photo: image(p.photo_file),
      crest: image(club.crest_file),
    };
  });

  const byStatus = count(rows, (r) => r.status);
  const byClub = count(rows, (r) => r.club);
  const statusOptions = [
    { value: "", label: `All statuses (${rows.length})` },
    ...STATUSES.filter((s) => byStatus.has(s.key)).map((s) => ({ value: s.key, label: `${s.label} (${byStatus.get(s.key)})` })),
  ];
  const clubOptions = [
    { value: "", label: `All clubs (${byClub.size})` },
    ...[...byClub.keys()].sort().map((abbr) => ({ value: abbr, label: `${abbr} (${byClub.get(abbr)})` })),
  ];

  const out = byStatus.get("out") ?? 0;
  const summary = rows.length === 0 ? NOBODY_LISTED : out === 0 ? `${rows.length} listed` : `${rows.length} listed · ${out} out`;
  return { rows, statusOptions, clubOptions, summary };
}
