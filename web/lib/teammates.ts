// The player page's "With and without teammates" card: member/onoff/<slug>.json turned into the
// table rows, the "When injured" picker and its line. Every number is computed and rounded by the
// Python export; this module only names, orders and formats.
import { smallPhoto } from "@/lib/player-image";
import type { OnOffFile, OnOffSide, Player, SiteData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";

type Image = (file: string | null) => string | null;

export type TeammateRow = {
  code: string;
  name: string;
  href: string;
  photo: string | null;
  /** Min, PTS, REB, AST, PIR on court together. */
  together: string[];
  /** The same five without him. */
  without: string[];
  change: { text: string; tone: "up" | "down" | null };
};

export type TeammateOption = { code: string; name: string; missed: number; label: string; hasRow: boolean };

export type TeammatesProps = {
  surname: string;
  countLine: string;
  rows: TeammateRow[];
  options: TeammateOption[];
  footnote: string;
};

export const PICK_PROMPT = "Pick a teammate";

const collator = new Intl.Collator("en", { sensitivity: "base" });
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function sideCells(minutes: number, side: OnOffSide): string[] {
  return [String(minutes), ...[side.points, side.rebounds, side.assists, side.pir].map((v) => numberText(v, 1))];
}

function change(value: number): TeammateRow["change"] {
  if (value > 0) return { text: `+${numberText(value, 1)}`, tone: "up" };
  if (value < 0) return { text: numberText(value, 1), tone: "down" };
  return { text: "0.0", tone: null };
}

/** The card's props for the player whose surname is `surname`. */
export function teammatesProps(file: OnOffFile, data: Pick<SiteData, "players" | "meta">, surname: string, image: Image): TeammatesProps {
  const byCode = new Map(data.players.map((p) => [p.code, p]));
  const player = (code: string): Player => {
    const found = byCode.get(code);
    if (!found) throw new Error(`players.json has no player ${code}`);
    return found;
  };
  const rows = file.rows.map((row) => {
    const p = player(row.player_code);
    return {
      code: p.code,
      name: p.name,
      href: `/player/${p.slug}/`,
      photo: smallPhoto(p, image),
      together: sideCells(row.minutes_together, row.together),
      without: sideCells(row.minutes_without, row.without),
      change: change(row.pir_change),
    };
  });
  const rank = new Map(file.rows.map((row, i) => [row.player_code, i]));
  const options = file.teammates
    .map((t) => {
      const name = player(t.player_code).name;
      return { code: t.player_code, name, missed: t.games_missed, label: `${name} (${t.games_missed} missed)`, hasRow: rank.has(t.player_code) };
    })
    .sort((a, b) => (rank.get(a.code) ?? Infinity) - (rank.get(b.code) ?? Infinity) || collator.compare(a.name, b.name));
  const leftOut = file.games_excluded > 0 ? ` ${plural(file.games_excluded, "game")} left out because the play-by-play record is incomplete.` : "";
  return {
    surname,
    countLine: `${plural(rows.length, "teammate")} · season ${data.meta.season_label}`,
    rows,
    options,
    footnote: `${surname}'s numbers per 40 minutes, split by whether each teammate was on the court with him. Worked out from the play-by-play record.${leftOut}`,
  };
}

/** What follows the picked teammate's bold name in the line under the heading. The count is of the
 * club's games he missed through injury or illness while on its roster, as the export gives it. */
export function pickedLine(option: TeammateOption, surname: string): string {
  if (option.missed === 0) return "has not missed a game through injury or illness this season, so there is nothing to compare yet.";
  const missed = `has missed ${plural(option.missed, "game")} through injury or illness this season.`;
  return option.hasRow
    ? `${missed} His row is marked below where he shares the court with ${surname}.`
    : `${missed} He has not shared enough minutes with ${surname} to show a row.`;
}

export function emptyLine(surname: string): string {
  return `Not enough shared minutes yet. A teammate appears here after 40 minutes on the court with ${surname} and 40 without.`;
}
