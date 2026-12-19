// The longer explanations that page notes used to carry. Pages keep one short line each; every
// sentence that defined a term, a formula, a rank direction or an edge case lives here instead, so
// no fact leaves the site. The About page shows one section per note, under the id a page links to.
import { statusPill } from "@/lib/injury-card";
import { MEANINGS } from "@/lib/injury-page";
import { t } from "@/lib/text";
import { LOCALE, SITE_LANG } from "@/lib/language";

/** A status's meaning after the colon: Spanish and Greek start it in lower case ("Baja: no jugará.", "Εκτός: δεν θα παίξει."). */
const afterColon = (meaning: string) =>
  SITE_LANG === "es" || SITE_LANG === "el" ? meaning.charAt(0).toLocaleLowerCase(LOCALE[SITE_LANG]) + meaning.slice(1) : meaning;

export type AboutNote = { id: string; title: string; sentences: string[] };

export const ABOUT_NOTES: AboutNote[] = [
  {
    id: "dvp-table",
    title: t("about.note.dvpTable.title"),
    sentences: [
      t("about.note.dvpTable.1"),
      t("about.note.dvpTable.2"),
      t("about.note.dvpTable.3"),
      t("about.note.dvpTable.4"),
    ],
  },
  {
    id: "dvp-card",
    title: t("about.note.dvpCard.title"),
    sentences: [t("about.note.dvpCard.1"), t("about.note.dvpCard.2")],
  },
  {
    id: "glossary",
    title: t("about.note.glossary.title"),
    sentences: [t("about.note.glossary.1")],
  },
  {
    id: "price-table",
    title: t("about.note.priceTable.title"),
    sentences: [
      t("about.note.priceTable.1"),
      t("about.note.priceTable.2"),
      t("about.note.priceTable.3"),
      t("about.note.priceTable.4"),
      t("about.note.priceTable.5"),
      t("about.note.priceTable.6"),
    ],
  },
  {
    id: "injury-statuses",
    title: t("about.note.injuryStatuses.title"),
    sentences: MEANINGS.map((m) => t("about.note.statusMeaning", { label: statusPill(m.key).label, meaning: afterColon(m.meaning) })),
  },
  {
    id: "absences",
    title: t("about.note.absences.title"),
    sentences: [t("about.note.absences.1")],
  },
  {
    id: "injury-report",
    title: t("about.note.injuryReport.title"),
    sentences: [
      t("about.note.injuryReport.1"),
      t("about.note.injuryReport.2"),
      t("about.note.injuryReport.3"),
      t("about.note.injuryReport.4"),
      t("about.note.injuryReport.5"),
      t("about.note.injuryReport.6"),
      t("about.note.injuryReport.7"),
      t("about.note.injuryReport.8"),
      t("about.note.injuryReport.9"),
    ],
  },
  {
    id: "player-seasons",
    title: t("about.note.playerSeasons.title"),
    sentences: [
      t("about.note.playerSeasons.1"),
      t("about.note.playerSeasons.2"),
      t("about.note.playerSeasons.3"),
      t("about.note.playerSeasons.4"),
    ],
  },
  {
    id: "team-pir",
    title: t("about.note.teamPir.title"),
    sentences: [t("about.note.teamPir.1"), t("about.note.teamPir.2")],
  },
  {
    id: "team-ratings",
    title: t("about.note.teamRatings.title"),
    sentences: [t("about.note.teamRatings.1"), t("about.note.teamRatings.2")],
  },
  {
    id: "club-roster",
    title: t("about.note.clubRoster.title"),
    sentences: [t("about.note.clubRoster.1"), t("about.note.clubRoster.2")],
  },
  {
    id: "team-factors",
    title: t("about.note.teamFactors.title"),
    sentences: [
      t("about.note.teamFactors.1"),
      t("about.note.teamFactors.2"),
      t("about.note.teamFactors.3"),
      t("about.note.teamFactors.4"),
      t("about.note.teamFactors.5"),
    ],
  },
  {
    id: "match-advanced",
    title: t("about.note.matchAdvanced.title"),
    sentences: [
      t("about.note.matchAdvanced.1"),
      t("about.note.matchAdvanced.2"),
      t("about.note.matchAdvanced.3"),
      t("about.note.matchAdvanced.4"),
    ],
  },
  {
    id: "match-dvp",
    title: t("about.note.matchDvp.title"),
    sentences: [t("about.note.matchDvp.1"), t("about.note.matchDvp.2")],
  },
  {
    id: "box-scores",
    title: t("about.note.boxScores.title"),
    sentences: [t("about.note.boxScores.1"), t("about.note.boxScores.2")],
  },
  {
    id: "head-to-head",
    title: t("about.note.headToHead.title"),
    sentences: [
      t("about.note.headToHead.1"),
      t("about.note.headToHead.2"),
      t("about.note.headToHead.3"),
      t("about.note.headToHead.4"),
    ],
  },
  {
    id: "match-fantasy",
    title: t("about.note.matchFantasy.title"),
    sentences: [t("about.note.matchFantasy.1"), t("about.note.matchFantasy.2")],
  },
  {
    id: "round-value",
    title: t("about.note.roundValue.title"),
    sentences: [t("about.note.roundValue.1")],
  },
  {
    id: "shot-zones",
    title: t("about.note.shotZones.title"),
    sentences: [
      t("about.note.shotZones.1"),
      t("about.note.shotZones.2"),
      t("about.note.shotZones.3"),
      t("about.note.shotZones.4"),
      t("about.note.shotZones.5"),
    ],
  },
  {
    id: "shot-situations",
    title: t("about.note.shotSituations.title"),
    sentences: [t("about.note.shotSituations.1"), t("about.note.shotSituations.2")],
  },
  {
    id: "teammates",
    title: t("about.note.teammates.title"),
    sentences: [
      t("about.note.teammates.1"),
      t("about.note.teammates.2"),
      t("about.note.teammates.3"),
      t("about.note.teammates.4"),
    ],
  },
  {
    id: "player-comparison",
    title: t("about.note.playerComparison.title"),
    sentences: [
      t("about.note.playerComparison.1"),
      t("about.note.playerComparison.2"),
      t("about.note.playerComparison.3"),
    ],
  },
];
