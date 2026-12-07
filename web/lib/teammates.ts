// The player page's "With and without teammates" card: member/onoff/<slug>.json turned into the
// table rows, the "When injured" picker and its line. Every number is computed and rounded by the
// Python export; this module only names, orders and formats.
import { smallPhoto } from "@/lib/player-image";
import type { OnOffFile, OnOffSide, Player, SiteData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";
import { seasonLabelText } from "@/lib/format-language";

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

export const PICK_PROMPT = t("mates.pick");

const collator = new Intl.Collator("en", { sensitivity: "base" });

function sideCells(minutes: number, side: OnOffSide): string[] {
  return [String(minutes), ...[side.points, side.rebounds, side.assists, side.pir].map((v) => numberText(v, 1))];
}

function change(value: number): TeammateRow["change"] {
  if (value > 0) return { text: `+${numberText(value, 1)}`, tone: "up" };
  if (value < 0) return { text: numberText(value, 1), tone: "down" };
  return { text: numberText(0, 1), tone: null };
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
      href: localPath(`/player/${p.slug}/`),
      photo: smallPhoto(p, image),
      together: sideCells(row.minutes_together, row.together),
      without: sideCells(row.minutes_without, row.without),
      change: change(row.pir_change),
    };
  });
  const rank = new Map(file.rows.map((row, i) => [row.player_code, i]));
  const options = file.teammates
    .map((mate) => {
      const name = player(mate.player_code).name;
      return {
        code: mate.player_code,
        name,
        missed: mate.games_missed,
        label: t("mates.option", { name, missed: mate.games_missed, count: mate.games_missed }),
        hasRow: rank.has(mate.player_code),
      };
    })
    .sort((a, b) => (rank.get(a.code) ?? Infinity) - (rank.get(b.code) ?? Infinity) || collator.compare(a.name, b.name));

  return {
    surname,
    countLine: t("mates.countLine", { mates: t("mates.count", { count: rows.length }), season: seasonLabelText(data.meta.season_label) }),
    rows,
    options,
    footnote:
      file.games_excluded > 0
        ? t("mates.excluded", { games: t("club.games", { count: file.games_excluded }) })
        : t("mates.source"),
  };
}

/** What follows the picked teammate's bold name in the line under the heading. The count is of the
 * club's games he missed through injury or illness while on its roster, as the export gives it. */
export function pickedLine(option: TeammateOption): string {
  if (option.missed === 0) return t("mates.missedNone");
  const games = t("club.games", { count: option.missed });
  return t(option.hasRow ? "mates.missedRow" : "mates.missedFew", { games });
}

export const NO_SHARED_MINUTES = t("mates.noShared");
