// The /account/ page's rules: which followed players get a row and in what order, and how the
// sign-in details read. Everything about a player comes from the public data the all-players table
// uses; everything about the visitor comes from his own session and accounts row after load.
import type { Plan } from "./access";
import { nameKey } from "./all-players";
import { smallPhoto } from "./player-image";
import { playerHref } from "./round-cards";
import type { SiteData } from "./site-data";
import { numberText } from "@/lib/minus";

/** One player the visitor may follow, as his row on the account page shows him. */
export type FollowPlayer = {
  code: string;
  name: string;
  /** The name without capitals or accents, for the tie order. */
  nameKey: string;
  href: string;
  photo: string | null;
  /** The first letter of the `position` field of players.json, or null with none. */
  position: string | null;
  /** The club's shown abbreviation (clubs.json fantasy_code). */
  abbr: string;
  crest: string | null;
  credits: number | null;
};

/**
 * Every player of the all-players table, as the account page needs him. `image` turns a
 * `photo_file` or `crest_file` into the address the page shows, or null for the placeholder.
 */
export function followPlayers(data: SiteData, image: (file: string | null) => string | null): FollowPlayer[] {
  const players = new Map(data.players.map((p) => [p.code, p]));
  const clubs = new Map(data.clubs.map((c) => [c.code, c]));
  return data.allPlayers.players.flatMap((row): FollowPlayer[] => {
    const player = players.get(row.code);
    const club = clubs.get(row.club);
    if (!player || !club) return [];
    return [
      {
        code: row.code,
        name: player.name,
        nameKey: nameKey(player.name),
        href: playerHref(player.slug),
        photo: smallPhoto(player, image),
        position: player.position === null ? null : player.position[0],
        abbr: club.fantasy_code,
        crest: image(club.crest_file),
        credits: row.credits,
      },
    ];
  });
}

const byName = (a: FollowPlayer, b: FollowPlayer) => (a.nameKey < b.nameKey ? -1 : a.nameKey > b.nameKey ? 1 : 0);

/**
 * The rows of the followed list: the followed codes that name a player in the data (a code with
 * none, a player who left the league, gets no row), by credits high to low, players without a
 * price last, ties by name A to Z.
 */
export function followedRows(players: FollowPlayer[], codes: string[]): FollowPlayer[] {
  const followed = new Set(codes);
  return players
    .filter((p) => followed.has(p.code))
    .sort((a, b) => {
      if (a.credits === null || b.credits === null) return a.credits === b.credits ? byName(a, b) : a.credits === null ? 1 : -1;
      return b.credits - a.credits || byName(a, b);
    });
}

/** "20.1 credits", or a dash for a player without a price. */
export const creditsText = (credits: number | null) => (credits === null ? "–" : `${numberText(credits, 1)} credits`);

/** One way the current session was proven, as the client library reads it from the session (its "amr" claim). */
export type SignInStep = { method: string; timestamp?: number };

/**
 * How the current session was signed in: "Google" when its newest step came from Google (the
 * site's only OAuth provider), otherwise "Email sign-in link" (the link and the 6-digit code are
 * the same sign-in). With no step to go by, the account's first sign-in provider decides.
 */
export function signInMethod(steps: SignInStep[], provider: string | undefined): "Google" | "Email sign-in link" {
  const newest = [...steps].sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))[0];
  const google = newest === undefined ? provider === "google" : newest.method === "oauth";
  return google ? "Google" : "Email sign-in link";
}

/** "2 October 2026" in the visitor's own time zone, or a dash without a date. */
export function memberSince(iso: string | null): string {
  if (iso === null) return "–";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "–";
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

/** The Plan row: "Free" with its note, "Paid" alone, or a dash when the plan is not known. */
export function planLine(plan: Plan | null): { value: string; note: string | null } {
  if (plan === "free") return { value: "Free", note: "everything is included" };
  if (plan === "paid") return { value: "Paid", note: null };
  return { value: "–", note: null };
}
