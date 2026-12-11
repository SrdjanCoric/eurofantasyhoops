// The injury page's data and wording. Rows come from injury-page.json, each joined to its
// injuries.json entry (status, note, source, club), players.json (name, page, photo) and
// clubs.json (short name, abbreviation, crest); this module only looks them up, formats,
// groups and counts them.
import { SITE_LANG } from "@/lib/language";
import { nameKey } from "@/lib/all-players";
import { noteSentences, type NoteSentence } from "@/lib/injury-note";
import { timeAgoText, wholeText } from "@/lib/format-language";
import { newsLookups, type NewsFeed, type NewsLookups } from "@/lib/news-strip";
import { smallPhoto } from "@/lib/player-image";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { playerHref } from "@/lib/round-cards";
import type { InjuryPageRow as DataRow, InjuryStatus, SiteData } from "@/lib/site-data";
import { clubHref } from "@/lib/standings";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";
import { localPath, sourceHref } from "@/lib/language";

/** The site's own address, for naming the host of a source that is one of the site's pages. */
const SITE = "https://eurofantasyhoops.com/";
const DASH = "—";
/** On a phone the main list shows this many players until "Show all" is pressed. */
export const PHONE_CAP = 20;

export const INTRO = t("injuries.intro");
/** Opens the "What each status means" card. */
export const LIST_RULE = t("injuries.listRule");
export const NOBODY_LISTED = t("injuries.nobody");
export const COLLAPSED_TITLE = t("injuries.collapsed");
export const COLUMNS = ["Player", "Club", "Pos", "Price", "Status", "Injury", "Return", "Misses", "Next game", "PIR"] as const;
/** The headings as the page shows them, by column. */
export const COLUMN_LABELS: Record<(typeof COLUMNS)[number], string> = {
  Player: t("injuries.col.player"),
  Club: t("injuries.col.club"),
  Pos: t("injuries.col.pos"),
  Price: t("injuries.col.price"),
  Status: t("injuries.col.status"),
  Injury: t("injuries.col.injury"),
  Return: t("injuries.col.return"),
  Misses: t("injuries.col.misses"),
  "Next game": t("injuries.col.next"),
  PIR: "PIR",
};
/** The headings' hover (long-press on a phone) texts, by column. */
export const COLUMN_TITLES: Partial<Record<(typeof COLUMNS)[number], string>> = {
  Price: t("injuries.hint.price"),
  Return: t("injuries.hint.return"),
  Misses: t("injuries.hint.misses"),
  "Next game": SHOW_PREDICTIONS ? t("injuries.hint.nextPredicted") : t("injuries.hint.next"),
};

/** The six statuses in the "What each status means" card's order, with the mock-up's meanings. */
export const MEANINGS: { key: InjuryStatus; meaning: string }[] = [
  { key: "expected", meaning: t("injuries.meaning.expected") },
  { key: "gtd", meaning: t("injuries.meaning.gtd") },
  { key: "not_in_squad", meaning: t("injuries.meaning.notInSquad") },
  { key: "doubtful", meaning: t("injuries.meaning.doubtful") },
  { key: "out", meaning: t("injuries.meaning.out") },
  { key: "unknown", meaning: t("injuries.meaning.unknown") },
];
export const STATUSES_SUMMARY = t("injuries.statusesSummary");

export const OUT_NEXT_ROUND = new Set<InjuryStatus>(["out", "doubtful", "not_in_squad"]);
export const QUESTIONABLE = new Set<InjuryStatus>(["expected", "gtd"]);
/** What the header's two counts and the matching quick views take in, by status. */
export const GROUPS_LINE = t("injuries.groups");
export const GROUPS_LINE_IN_PROGRESS = t("injuries.groupsInProgress");

export type InjuryPageRow = {
  code: string;
  name: string;
  href: string;
  photo: string | null;
  /** The club's league code, which the club picker filters on. */
  club: string;
  /** clubs.json short_name, shown in small print under the name. */
  clubName: string;
  /** clubs.json fantasy_code, the abbreviation shown in the Club column. */
  clubAbbr: string;
  clubHref: string;
  crest: string | null;
  position: string;
  price: string;
  status: InjuryStatus;
  note: NoteSentence[];
  source: { href: string; host: string } | null;
  back: string;
  misses: string;
  /** The number Misses sorts by: the fewest rounds, or the most when only that is known; null for none. */
  missesValue: number | null;
  /** `level` is the difficulty chip, null while predictions are hidden; `date` the tip-off from games.json, null when not set. */
  next: { label: string; href: string; level: number | null; date: string | null } | null;
  pir: string;
};

export type InjuryClubGroup = { code: string; name: string; abbr: string; href: string; crest: string | null; rows: InjuryPageRow[] };

export type InjuryPageProps = {
  main: InjuryClubGroup[];
  collapsed: InjuryClubGroup[];
  counts: { listed: number; out: number; questionable: number };
  /** injuries.json updated_at; the page says how long ago in the browser. */
  updatedAt: string | null;
  /** Phone summary lines of the two cards, passed in so the built HTML carries them. */
  statusesSummary: string;
  /** news.json for the Changes tab: every item, with the players and clubs they name. */
  news: { feed: NewsFeed; lookups: NewsLookups };
  /** A round is in progress: "Likely to miss next round" reads "Likely to miss their next game". */
  inProgress: boolean;
};

/** "5 minutes ago", "2 hours ago", "3 days ago"; under a minute counts as one minute. */
export const timeAgo = (iso: string, now: number): string => timeAgoText(iso, now, SITE_LANG);

/** The host a source link names: "basketnews.com"; a site page names the site. */
export function host(url: string): string {
  return new URL(url, SITE).hostname.replace(/^www\./, "");
}

const oneDecimal = (value: number | null) => (value === null ? DASH : numberText(value, 1));



/** "R18", "R19–R21", "R21+", "By R28", "After last game", "Season over" or a dash. */
export function backText(first: DataRow["return"], last: DataRow["return_to"]): string {
  if (first === "season_over") return t("injuries.back.seasonOver");
  if (first === "after_last_game") return t("injuries.back.afterLast");
  if (first === null) return typeof last === "number" ? t("injuries.back.by", { round: last }) : DASH;
  if (last === "open") return t("injuries.back.from", { round: first });
  if (last === "after_last_game") return t("injuries.back.toAfterLast", { round: first });
  return last === null ? t("round.short", { round: first }) : t("injuries.back.range", { first, last });
}

/** "2", "3–5", "5+", "Up to 12", "?" or a dash. */
export function missesText(fewest: DataRow["misses"], most: DataRow["misses_to"]): string {
  if (fewest === null) return DASH;
  if (fewest === "unknown") return typeof most === "number" ? t("injuries.misses.upTo", { most }) : "?";
  if (most === "open") return t("injuries.misses.atLeast", { fewest });
  return most === null ? wholeText(fewest) : t("injuries.misses.range", { fewest, most });
}

function missesValue(fewest: DataRow["misses"], most: DataRow["misses_to"]): number | null {
  if (typeof fewest === "number") return fewest;
  return typeof most === "number" ? most : null;
}

const byKey = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function grouped(rows: (InjuryPageRow & { clubCode: string; surname: string })[], clubs: Map<string, InjuryClubGroup>): InjuryClubGroup[] {
  const groups = new Map<string, InjuryClubGroup>();
  const sorted = [...rows].sort((a, b) => byKey(nameKey(a.surname), nameKey(b.surname)) || byKey(nameKey(a.name), nameKey(b.name)));
  for (const { clubCode, surname: _, ...row } of sorted) {
    const group = groups.get(clubCode) ?? { ...clubs.get(clubCode)!, rows: [] };
    group.rows.push(row);
    groups.set(clubCode, group);
  }
  return [...groups.values()].sort((a, b) => byKey(nameKey(a.name), nameKey(b.name)));
}

/**
 * Everything the page shows, from the checked data. `image` turns a `photo_file` or `crest_file`
 * into the address the page shows, or null for the placeholder. Throws, failing the build, when a
 * row names a player, entry or club the other files do not hold.
 */
export function injuryPageProps(data: SiteData, image: (file: string | null) => string | null): InjuryPageProps {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const entries = new Map(data.injuries.entries.map((e) => [e.player_code, e]));
  const abbr = new Map(data.clubs.map((c) => [c.code, c.fantasy_code]));
  const tipoffs = new Map(data.games.map((g) => [g.id, g.date]));
  const clubs = new Map(
    data.clubs.map((c) => [c.code, { code: c.code, name: c.short_name, abbr: c.fantasy_code, href: clubHref(c.code), crest: image(c.crest_file), rows: [] }]),
  );

  const lists = { main: [] as Parameters<typeof grouped>[0], collapsed: [] as Parameters<typeof grouped>[0] };
  for (const r of data.injuryPage.rows) {
    const p = players.get(r.player_code);
    if (!p) throw new Error(`injury-page.json lists player ${r.player_code}, which players.json does not hold`);
    const e = entries.get(r.player_code);
    if (!e) throw new Error(`injury-page.json lists player ${r.player_code}, who has no entry in injuries.json`);
    const club = clubs.get(e.club);
    if (!club) throw new Error(`injuries.json gives player ${r.player_code} club ${e.club}, which clubs.json does not hold`);
    const next = r.next_game;
    const opponent = next === null ? null : abbr.get(next.opponent);
    if (next !== null && opponent === undefined) {
      throw new Error(`injury-page.json gives player ${r.player_code} opponent ${next.opponent}, which clubs.json does not hold`);
    }
    lists[r.list].push({
      clubCode: e.club,
      surname: p.surname,
      code: p.code,
      name: p.name,
      href: playerHref(p.slug),
      photo: smallPhoto(p, image),
      club: e.club,
      clubName: club.name,
      clubAbbr: club.abbr,
      clubHref: club.href,
      crest: club.crest,
      position: r.position ?? DASH,
      price: oneDecimal(r.credits),
      status: e.status,
      note: noteSentences(e.note_parts),
      source: e.source.url === null ? null : { href: sourceHref(e.source.url), host: host(e.source.url) },
      back: backText(r.return, r.return_to),
      misses: missesText(r.misses, r.misses_to),
      missesValue: missesValue(r.misses, r.misses_to),
      next:
        next === null
          ? null
          : {
              label: next.home ? t("game.home", { club: opponent! }) : t("game.away", { club: opponent! }),
              href: localPath(`/match/${data.meta.season}-${next.game_code}/`),
              level: SHOW_PREDICTIONS ? next.level : null,
              date: tipoffs.get(`${data.meta.season}-${next.game_code}`) ?? null,
            },
      pir: oneDecimal(r.pir),
    });
  }

  const all = [...lists.main, ...lists.collapsed];
  return {
    main: grouped(lists.main, clubs),
    collapsed: grouped(lists.collapsed, clubs),
    counts: {
      listed: all.length,
      out: all.filter((r) => OUT_NEXT_ROUND.has(r.status)).length,
      questionable: all.filter((r) => QUESTIONABLE.has(r.status)).length,
    },
    updatedAt: data.injuries.updated_at,
    statusesSummary: STATUSES_SUMMARY,
    news: { feed: { generated_at: data.news.generated_at, items: data.news.items }, lookups: newsLookups(data, image) },
    inProgress: data.status.current_round !== null,
  };
}
