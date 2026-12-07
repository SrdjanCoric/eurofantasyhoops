// The dashboard glossary under the all-players table: every short name the table uses in both of
// its views, in our own words. The text lives in the text list (lib/text-en.ts), not in the data
// files. Next 5 and the difficulty levels are described only while predictions are shown.

import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { t, type TextKey } from "@/lib/text";

/** One entry: the short name as the table shows it, one or two sentences, and its formula if any. */
export type GlossaryEntry = { name: string; text: string; formula?: string };
export type GlossaryGroup = { heading: string; entries: GlossaryEntry[] };

export const GLOSSARY_INTRO = t("glossary.intro");

export const GLOSSARY_OWN = SHOW_PREDICTIONS ? t("glossary.ownPredictions") : t("glossary.own");

/** The entries' ids in the text list: `gloss.<id>` is the name, `.text` the explanation, `.formula` the formula if any. */
type EntryId = { [K in TextKey]: K extends `gloss.${infer I}.text` ? I : never }[TextKey];
type FormulaId = { [K in TextKey]: K extends `gloss.${infer I}.formula` ? I : never }[TextKey];
const FORMULAS = new Set<string>(["val", "pps", "p2", "p3", "ftp", "ts", "efg", "diff"] satisfies FormulaId[]);

const entry = (id: EntryId): GlossaryEntry => ({
  name: t(`gloss.${id}`),
  text: t(`gloss.${id}.text`),
  ...(FORMULAS.has(id) ? { formula: t(`gloss.${id}.formula` as `gloss.${FormulaId}.formula`) } : {}),
});

type Heading = "glossary.fantasy" | "glossary.box" | "glossary.shooting" | "glossary.analysis";

const GROUPS: [heading: Heading, ids: EntryId[]][] = [
  ["glossary.fantasy", ["pos", "cr", "fpt", "f3", "f5", "val", "v5", "f30", "own", "next", "status"]],
  ["glossary.box", ["gp", "min", "pir", "pts", "reb", "oreb", "dreb", "ast", "stl", "blk", "to", "pf", "fd", "sl3"]],
  ["glossary.shooting", ["pps", "m2", "a2", "p2", "m3", "a3", "p3", "ftm", "fta", "ftp", "ts", "efg"]],
  ["glossary.analysis", ["sched", "odb", "minl3", "dl3", "fpi", "usg", "diff", "x1", "x15", "minp", "maxp", "spr", "abv"]],
];

const IDS = new Set<string>(GROUPS.flatMap(([, ids]) => ids));

/** The glossary's explanation of the short name with id `id` (a table column's key), if it has one. */
export const glossaryLine = (id: string): string | undefined => (IDS.has(id) ? t(`gloss.${id as EntryId}.text`) : undefined);

/** The glossary as shown: without Next 5 while predictions are hidden. */
export const GLOSSARY: GlossaryGroup[] = GROUPS.map(([heading, ids]) => ({
  heading: t(heading),
  entries: ids.filter((id) => SHOW_PREDICTIONS || id !== "sched").map(entry),
}));
