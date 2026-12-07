// The round preview's cards "For players", "Absences" and "Key games": data, wording and phone
// summaries. Who is picked, which clubs and players are listed, which games are key and every order
// come from member/round-picks.json and round-preview.json as `elfantasy site-data` computed them; this
// module only looks players and clubs up and writes values out.
import { STATUSES } from "@/lib/injury-card";
import { appliesText } from "@/lib/injury-note";
import type { InjuryStatus, RoundPick, RoundPicksData, RoundPreviewAbsence, SiteData } from "@/lib/site-data";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";
import { clubInSentence } from "@/lib/club-in-sentence";
import { percentSign } from "@/lib/format-language";
import { localPath } from "@/lib/language";

/** A club as the cards show it; the same shape as the page's other clubs. */
export type CardClub = { code: string; name: string; abbr: string; crest: string | null };

export type Pick = {
  code: string;
  href: string;
  name: string;
  club: CardClub;
  /** "<position> · vs <opponent>" at home, "<position> · @ <opponent>" away. */
  meta: string;
  /** List 1's difficulty circle; null in the other lists. */
  level: number | null;
  value: string;
  caption: string;
  /** List 1's gap colour: "up" green, "down" red; null in the other lists. */
  tone: "up" | "down" | null;
};

export type PickList = { id: string; title: string; about: string; picks: Pick[]; summary: string };

export type AbsenceLine = { code: string; href: string; name: string; status: string; style: string; applies: string };
export type AbsenceClub = { club: CardClub; players: AbsenceLine[]; summary: string };

export type KeyGame = { id: string; note: string };

export type PreviewCards = {
  /** Null without `picks`: the card is then drawn locked. */
  picks: PickList[] | null;
  absences: AbsenceClub[];
  absencesSummary: string;
  /** injuries.json updated_at; the card says how long ago in the browser. */
  injuriesUpdatedAt: string | null;
  keyGames: KeyGame[];
};

export const NO_PICKS = t("roundPreview.noPicks");
export const NO_ABSENCES = t("roundPreview.noAbsences");

const STATUS = new Map(STATUSES.map((s) => [s.key, s]));

/** "+12%", "-4%" or "0%"; "+12 %" in Spanish. */
export const pctText = (pct: number) => `${pct > 0 ? "+" : ""}${pct}${percentSign()}`;


const outCount = (statuses: InjuryStatus[]) => statuses.filter((s) => s === "out").length;
const withOut = (text: string, out: number) => (out > 0 ? t("roundPreview.withOut", { text, out }) : text);

/** The people the pick lists name. */
export type PickPerson = { code: string; slug: string; name: string; surname: string };

/** Looks a player up by league code; the round preview never names one players.json does not hold. */
function lookUp<P extends PickPerson>(people: P[]): (code: string) => P {
  const byCode = new Map(people.map((p) => [p.code, p]));
  return (code) => {
    const p = byCode.get(code);
    if (!p) throw new Error(`the round preview names player ${code}, whom players.json does not hold`);
    return p;
  };
}

/** The card "For players": its three lists from `picks` (member/round-picks.json). `ranked` is the number of clubs. */
export function pickLists(people: PickPerson[], picks: RoundPicksData, club: (code: string) => CardClub, ranked: number): PickList[] {
  const player = lookUp(people);
  const pick = (row: RoundPick, value: string, caption: string, extra: Partial<Pick> = {}): Pick => {
    const p = player(row.player_code);
    const opponent = club(row.opponent).name;
    return {
      code: p.code,
      href: localPath(`/player/${p.slug}/`),
      name: p.name,
      club: club(row.club),
      meta: t("roundPreview.pickMeta", { position: row.position, game: t(row.home ? "game.vs" : "roundPreview.atSign", { club: row.home ? clubInSentence(opponent) : opponent }) }),
      level: null,
      value,
      caption,
      tone: null,
      ...extra,
    };
  };
  const summary = (rows: RoundPick[], shown: (i: number) => string) =>
    rows.length === 0 ? t("roundPreview.noPicksShort") : t("roundPreview.pickSummary", { name: player(rows[0].player_code).surname, value: shown(0) });

  return [
    {
      id: "pv-pick-difficulty",
      title: t("roundPreview.picks.difficulty"),
      about: t("roundPreview.picks.difficultyAbout"),
      picks: picks.difficulty.map((r) =>
        pick(r, pctText(r.pct), t("roundPreview.vsAverage"), { level: r.level, tone: r.pct < 0 ? "down" : "up" }),
      ),
      summary: summary(picks.difficulty, (i) => String(picks.difficulty[i].level)),
    },
    {
      id: "pv-pick-defence",
      title: t("roundPreview.picks.defence"),
      about: t("roundPreview.picks.defenceAbout"),
      picks: picks.defence.map((r) => pick(r, numberText(r.value, 1), t("roundPreview.rankOf", { rank: r.rank, ranked }))),
      summary: summary(picks.defence, (i) => numberText(picks.defence[i].value, 1)),
    },
    {
      id: "pv-pick-value",
      title: t("roundPreview.picks.value"),
      about: t("roundPreview.picks.valueAbout"),
      picks: picks.value.map((r) => pick(r, numberText(r.value, 2), t("roundPreview.credits", { credits: numberText(r.price, 1) }))),
      summary: summary(picks.value, (i) => numberText(picks.value[i].value, 2)),
    },
  ];
}

/** The three cards' contents, from the checked data and `picks` (member/round-picks.json, never read at build time). `club` looks a league code up as the page shows it. */
export function previewCards(data: SiteData, picks: RoundPicksData | null, club: (code: string) => CardClub): PreviewCards {
  const player = lookUp(data.players);
  const { round, key_games, absences } = data.roundPreview;
  const lists = picks && pickLists(data.players, picks, club, data.clubs.length);

  const cards = absences.map((c): AbsenceClub => {
    const listed = c.players.map((a): AbsenceLine => {
      const p = player(a.player_code);
      const status = STATUS.get(a.status)!;
      return { code: p.code, href: localPath(`/player/${p.slug}/`), name: p.name, status: status.label, style: status.style, applies: appliesText({ kind: a.applies, round: round ?? 0 }) };
    });
    const out = outCount(c.players.map((a) => a.status));
    return { club: club(c.club), players: listed, summary: listed.length === 0 ? t("roundPreview.noAbsencesShort") : withOut(t("roundPreview.listed", { count: listed.length }), out) };
  });
  const everyone = absences.flatMap((c) => c.players);
  const withSomeone = absences.filter((c) => c.players.length > 0).length;

  return {
    picks: lists,
    absences: cards,
    absencesSummary: withOut(t("roundPreview.listedAt", { players: everyone.length, count: withSomeone }), outCount(everyone.map((a) => a.status))),
    injuriesUpdatedAt: data.injuries.updated_at,
    keyGames: key_games.map((k) => ({
      id: k.id,
      note: k.top_eight
        ? t("roundPreview.keyTopEight", { margin: numberText(k.expected_margin, 1) })
        : t("roundPreview.keyMargin", { margin: numberText(k.expected_margin, 1) }),
    })),
  };
}
