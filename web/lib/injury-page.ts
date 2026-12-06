// The injury page's data and wording. Rows come from injury-page.json, each joined to its
// injuries.json entry (status, note, source, club), players.json (name, page, photo) and
// clubs.json (short name, abbreviation, crest); this module only looks them up, formats,
// groups and counts them.
import { nameKey } from "@/lib/all-players";
import { statusPill } from "@/lib/injury-card";
import { newsLookups, type NewsFeed, type NewsLookups } from "@/lib/news-strip";
import { smallPhoto } from "@/lib/player-image";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { playerHref } from "@/lib/round-cards";
import type { InjuryPageRow as DataRow, InjuryStatus, SiteData } from "@/lib/site-data";
import { clubHref } from "@/lib/standings";
import { numberText } from "@/lib/minus";

/** The site's own address, for naming the host of a source that is one of the site's pages. */
const SITE = "https://eurofantasyhoops.com/";
const DASH = "—";
/** On a phone the main list shows this many players until "Show all" is pressed. */
export const PHONE_CAP = 20;

export const INTRO = "Players who may miss their next game. Each line links to its source.";
/** Opens the "What each status means" card. */
export const LIST_RULE = "A player drops off the list when his return date passes. A player who is fit is not on it.";
export const NOBODY_LISTED = "No players are listed right now.";
export const NO_REASON = "Reason not disclosed.";
/** What Return and Misses mean, counted only from what the linked source says. */
export const MISSES_KEY =
  'Return and Misses count only from what the linked source says. Misses is the number of rounds the player is expected to sit out; a range such as 3–5 comes from a source that gives a range, "5+" means at least 5, and "?" means the source gives no return date or round.';
export const FOOTNOTE = SHOW_PREDICTIONS
  ? `Price is in credits. Next game shows the opponent, home (H) or away (A), and difficulty from 1 (easiest) to 5 (hardest). ${MISSES_KEY} Click a column heading to sort.`
  : `Price is in credits. Next game shows the opponent, home (H) or away (A). ${MISSES_KEY} Click a column heading to sort.`;
export const COLLAPSED_TITLE = "Not in the last squad, no injury reported";
export const COLUMNS = ["Player", "Club", "Pos", "Price", "Status", "Injury", "Return", "Misses", "Next game", "PIR"];

/** The six statuses in the "What each status means" card's order, with the mock-up's meanings. */
export const MEANINGS: { key: InjuryStatus; meaning: string }[] = [
  { key: "expected", meaning: "Expected to play, but not confirmed." },
  { key: "gtd", meaning: "The call is made just before the game." },
  { key: "not_in_squad", meaning: "Was not in the squad for the last round played. The reason is unknown. This is not injury information." },
  { key: "doubtful", meaning: "Unlikely to play, but there is a chance." },
  { key: "out", meaning: "Will not play." },
  { key: "unknown", meaning: "The status is unclear or not known yet." },
];
/** The statuses and their meanings on one line, for a list of absences away from the injury page. */
export const STATUS_KEY = MEANINGS.map((m) => `${statusPill(m.key).label}: ${m.meaning}`).join(" ");
export const STATUSES_SUMMARY = "Expected · game-time decision · not in squad · doubtful · out · uncertain";
export const ABOUT =
  'Each row comes from a club announcement or a press report, linked as its source. "Not in squad" only means the player was left out of the squad in the last round played.';
export const ABOUT_SUMMARY = "Sources and what “not in squad” means";

export const OUT_NEXT_ROUND = new Set<InjuryStatus>(["out", "doubtful", "not_in_squad"]);
export const QUESTIONABLE = new Set<InjuryStatus>(["expected", "gtd"]);
/** What the header's two counts and the matching quick views take in, by status. */
export const GROUPS_LINE =
  "Out next round and the Next round view count Out, Doubtful and Not in squad. Questionable counts Expected and Game-time decision.";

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
  note: string;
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
  aboutSummary: string;
  /** news.json for the Changes tab: every item, with the players and clubs they name. */
  news: { feed: NewsFeed; lookups: NewsLookups };
};

/** "5 minutes ago", "2 hours ago", "3 days ago"; under a minute counts as one minute. */
export function timeAgo(iso: string, now: number): string {
  const minutes = Math.max(1, Math.floor((now - Date.parse(iso)) / 60_000));
  const say = new Intl.RelativeTimeFormat("en", { numeric: "always" });
  if (minutes < 60) return say.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return say.format(-hours, "hour");
  return say.format(-Math.floor(hours / 24), "day");
}

/** The host a source link names: "basketnews.com"; a site page names the site. */
export function host(url: string): string {
  return new URL(url, SITE).hostname.replace(/^www\./, "");
}

const oneDecimal = (value: number | null) => (value === null ? DASH : numberText(value, 1));

const AFTER_LAST = "After last game";

/** "R18", "R19–R21", "R21+", "By R28", "After last game", "Season over" or a dash. */
export function backText(first: DataRow["return"], last: DataRow["return_to"]): string {
  if (first === "season_over") return "Season over";
  if (first === "after_last_game") return AFTER_LAST;
  if (first === null) return typeof last === "number" ? `By R${last}` : DASH;
  if (last === "open") return `R${first}+`;
  if (last === "after_last_game") return `R${first}–${AFTER_LAST.toLowerCase()}`;
  return last === null ? `R${first}` : `R${first}–R${last}`;
}

/** "2", "3–5", "5+", "Up to 12", "?" or a dash. */
export function missesText(fewest: DataRow["misses"], most: DataRow["misses_to"]): string {
  if (fewest === null) return DASH;
  if (fewest === "unknown") return typeof most === "number" ? `Up to ${most}` : "?";
  if (most === "open") return `${fewest}+`;
  return most === null ? String(fewest) : `${fewest}–${most}`;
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
      note: e.note || NO_REASON,
      source: e.source.url === null ? null : { href: e.source.url, host: host(e.source.url) },
      back: backText(r.return, r.return_to),
      misses: missesText(r.misses, r.misses_to),
      missesValue: missesValue(r.misses, r.misses_to),
      next:
        next === null
          ? null
          : {
              label: `${opponent} (${next.home ? "H" : "A"})`,
              href: `/match/${data.meta.season}-${next.game_code}/`,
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
    aboutSummary: ABOUT_SUMMARY,
    news: { feed: { generated_at: data.news.generated_at, items: data.news.items }, lookups: newsLookups(data, image) },
  };
}
