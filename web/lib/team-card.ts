// The Team Card Maker's data and rules: who can be picked, what a pick fills in, the example team,
// and the totals and checks the form shows. The page reads the site data at build time; nothing
// here runs a fetch.
import { nameKey } from "./all-players.ts";
import type { Game, SiteData } from "./site-data.ts";

/** One slot of the form, every field as the owner can edit it. `pos` is G, F, C, "" (unknown) or HC. */
export type Slot = { name: string; pos: string; no: string; club: string; cr: string; next: string };
export type Group = "S" | "X" | "B" | "HC";
/** The whole form: card text, captain (index into S, -1 for none) and the eleven slots. */
export type TeamCard = { title: string; kicker: string; budget: string; cap: number } & Record<Group, Slot[]>;
/** One entry of a pick list: its label ("Full Name (CLUB)"), its hint and the slot it fills in. */
export type PickOption = { label: string; hint: string; slot: Slot };
export type TeamCardData = { players: PickOption[]; coaches: PickOption[]; example: TeamCard; asOf: string };

const POSITION = { Guard: "G", Forward: "F", Center: "C" } as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The reference's example team: its names, clubs and the values kept when a name is not in the data. */
const REFERENCE_EXAMPLE: TeamCard = {
  title: "100-credit team",
  kicker: "Round 16",
  budget: "100",
  cap: 4,
  S: [
    { name: "Nunn", pos: "G", no: "25", club: "PAN", cr: "14.9", next: "@ BES" },
    { name: "Feliz", pos: "G", no: "24", club: "MAD", cr: "10.0", next: "@ PRS" },
    { name: "Tubelis", pos: "F", no: "10", club: "ZAL", cr: "13.5", next: "vs DUB" },
    { name: "Grigonis", pos: "F", no: "40", club: "ZAL", cr: "8.0", next: "vs DUB" },
    { name: "Diarra", pos: "C", no: "31", club: "VIR", cr: "12.9", next: "vs TEL" },
  ],
  X: [{ name: "Madar", pos: "G", no: "26", club: "TEL", cr: "10.6", next: "@ VIR" }],
  B: [
    { name: "Wilbekin", pos: "G", no: "12", club: "BES", cr: "9.5", next: "vs PAN" },
    { name: "Diop", pos: "C", no: "6", club: "MIL", cr: "5.2", next: "vs MUN" },
    { name: "Procida", pos: "F", no: "9", club: "MAD", cr: "5.2", next: "@ PRS" },
    { name: "Davidovac", pos: "F", no: "7", club: "RED", cr: "4.7", next: "@ PAM" },
  ],
  HC: [{ name: "Lefevre", pos: "HC", no: "", club: "PRS", cr: "5.3", next: "vs MAD" }],
};

const creditsText = (credits: number | null) => (credits === null ? "" : credits.toFixed(1));
const priceHint = (credits: number | null) => (credits === null ? "no price" : `${credits.toFixed(1)} cr`);

/** A coach's name on the card: the name without its leading initials ("T. Parker" → "Parker"). */
export function coachSurname(name: string): string {
  return name.replace(/^(?:\p{L}\.\s*)+/u, "").trim() || name;
}

/** "vs XXX" or "@ XXX" for each club: while a round is in progress, its game in that round, played or
 * not; otherwise (and for a club with no game in that round) its earliest unplayed, dated game from the
 * round on. */
function nextGames(games: Game[], nextRound: number | null, inProgress = false): Map<string, string> {
  const next = new Map<string, string>();
  if (nextRound === null) return next;
  if (inProgress) {
    for (const g of games.filter((x) => x.round === nextRound)) {
      if (!next.has(g.home)) next.set(g.home, `vs ${g.away}`);
      if (!next.has(g.away)) next.set(g.away, `@ ${g.home}`);
    }
  }
  const upcoming = games
    .filter((g) => !g.played && g.date !== null && g.round >= nextRound)
    .sort((a, b) => Date.parse(a.date!) - Date.parse(b.date!) || a.game_code - b.game_code);
  for (const g of upcoming) {
    if (!next.has(g.home)) next.set(g.home, `vs ${g.away}`);
    if (!next.has(g.away)) next.set(g.away, `@ ${g.home}`);
  }
  return next;
}

/** "5 Dec 2026": the day an ISO time falls on in UTC. */
function utcDay(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Everything the page needs from the site data: the pick lists, the example team and the prices' date. */
export function teamCardData(data: SiteData): TeamCardData {
  // While a round is in progress the card stays on it; between rounds it looks to the next one.
  const round = data.status.current_round ?? data.status.next_round;
  const next = nextGames(data.games, round, data.status.current_round != null);
  // players.json holds every price in the game's current-round data, games played or not.
  const credits = new Map(data.players.map((p) => [p.code, p.credits]));
  const players = [...data.players]
    .sort((a, b) => (nameKey(a.name) < nameKey(b.name) ? -1 : nameKey(a.name) > nameKey(b.name) ? 1 : 0))
    .map((p): PickOption => {
      const pos = p.position === null ? "" : POSITION[p.position];
      const cr = credits.get(p.code) ?? null;
      return {
        label: `${p.name} (${p.club})`,
        hint: `${pos || "–"} · ${priceHint(cr)}`,
        // A player who has left his club (players.json `left_club_on`) has none of its games.
        slot: { name: p.surname, pos, no: p.shirt_number ?? "", club: p.club, cr: creditsText(cr), next: p.left_club_on === null ? (next.get(p.club) ?? "") : "" },
      };
    });
  const coaches = data.coaches.flatMap((c): PickOption[] =>
    c.name === null
      ? []
      : [
          {
            label: `${c.name} (${c.club})`,
            hint: `Coach · ${priceHint(c.credits)}`,
            slot: { name: coachSurname(c.name), pos: "HC", no: "", club: c.club, cr: creditsText(c.credits), next: next.get(c.club) ?? "" },
          },
        ],
  );
  const refill = (slot: Slot, options: PickOption[]): Slot => ({
    ...(options.find((o) => o.slot.club === slot.club && nameKey(o.slot.name) === nameKey(slot.name))?.slot ?? slot),
  });
  const example: TeamCard = {
    ...REFERENCE_EXAMPLE,
    kicker: round === null ? "" : `Round ${round}`,
    S: REFERENCE_EXAMPLE.S.map((s) => refill(s, players)),
    X: REFERENCE_EXAMPLE.X.map((s) => refill(s, players)),
    B: REFERENCE_EXAMPLE.B.map((s) => refill(s, players)),
    HC: REFERENCE_EXAMPLE.HC.map((s) => refill(s, coaches)),
  };
  return { players, coaches, example, asOf: utcDay(data.meta.generated_at) };
}

/** The browser storage key the form is saved under, as in the reference. */
export const STORAGE_KEY = "efh-team-card-v2";
/** How many slots each group holds: five starters, the sixth man, four on the bench, the coach. */
export const GROUP_SIZES: Record<Group, number> = { S: 5, X: 1, B: 4, HC: 1 };
const GROUPS = Object.keys(GROUP_SIZES) as Group[];

/** An empty slot; a player slot starts at G, as in the reference. */
export const emptySlot = (group: Group): Slot => ({ name: "", pos: group === "HC" ? "HC" : "G", no: "", club: "", cr: "", next: "" });

/** The form after "Empty everything". */
export function emptyCard(): TeamCard {
  const groups = Object.fromEntries(GROUPS.map((g) => [g, Array.from({ length: GROUP_SIZES[g] }, () => emptySlot(g))]));
  return { title: "", kicker: "", budget: "", cap: -1, ...(groups as Record<Group, Slot[]>) };
}

/** A title of the form "<number>-credit team" (any case, "credits" too): the number follows the budget. */
const CREDIT_TITLE = /^\s*\d+(?:[.,]\d+)?(-credits?\s+team)\s*$/i;

/**
 * The card with its title in step with its budget: a "<number>-credit team" title takes the budget's
 * number ("105-credit team" for a budget of 105). A custom title, or an empty budget, is left alone.
 */
export function syncTitle(card: TeamCard): TeamCard {
  const match = CREDIT_TITLE.exec(card.title);
  const budget = card.budget.trim();
  if (!match || budget === "" || creditsValue(budget) === null) return card;
  const title = `${budget}${match[1]}`;
  return title === card.title ? card : { ...card, title };
}

/** A credits or budget field as a number ("4,5" reads as 4.5), or null when it is empty or not a number. */
export function creditsValue(text: string): number | null {
  const t = text.trim();
  return /^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(t) ? Number(t.replace(",", ".")) : null;
}

export const allSlots = (card: TeamCard): Slot[] => GROUPS.flatMap((g) => card[g]);

export type CardTotals = { used: number; budget: number | null; left: number | null; filled: number; over: boolean; warnings: string[] };

/** Credits used (all eleven slots), the budget and credits left (null with no budget), slots filled and the warnings. */
export function cardTotals(card: TeamCard): CardTotals {
  const slots = allSlots(card);
  const used = slots.reduce((sum, s) => sum + (creditsValue(s.cr) ?? 0), 0);
  const budget = creditsValue(card.budget);
  const left = budget === null ? null : budget - used;
  const over = left !== null && left < -0.001;
  const warnings: string[] = [];
  if (over) warnings.push("The team costs more than the budget.");
  if (card.cap < 0 || !card.S[card.cap]?.name) warnings.push("No captain is picked.");
  const counts = positionCounts(card);
  for (const pos of ["G", "F", "C"] as const) {
    if (counts[pos] > POSITION_CAP[pos]) warnings.push(`Too many ${POSITION_PLURAL[pos]}: ${counts[pos]} (the game allows ${POSITION_CAP[pos]}).`);
  }
  for (const name of duplicateNames(card)) warnings.push(`${name} is in the team twice.`);
  return { used, budget, left, filled: slots.filter((s) => s.name).length, over, warnings };
}

/** The fantasy game's squad limits: 4 guards, 4 forwards, 2 centers (and one head coach). */
export const POSITION_CAP = { G: 4, F: 4, C: 2 } as const;
const POSITION_PLURAL = { G: "guards", F: "forwards", C: "centers" } as const;

/** How many player slots (not the coach) hold a named player of each position. */
export function positionCounts(card: TeamCard): Record<"G" | "F" | "C", number> {
  const counts = { G: 0, F: 0, C: 0 };
  for (const g of ["S", "X", "B"] as const) {
    for (const s of card[g]) if (s.name.trim() && (s.pos === "G" || s.pos === "F" || s.pos === "C")) counts[s.pos] += 1;
  }
  return counts;
}

/** Player names (with club) that fill more than one player slot. */
export function duplicateNames(card: TeamCard): string[] {
  const seen = new Map<string, number>();
  for (const g of ["S", "X", "B"] as const) {
    for (const s of card[g]) {
      const key = `${s.name.trim().toLowerCase()}|${s.club.trim().toUpperCase()}`;
      if (s.name.trim()) seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  const out: string[] = [];
  for (const g of ["S", "X", "B"] as const) {
    for (const s of card[g]) {
      const key = `${s.name.trim().toLowerCase()}|${s.club.trim().toUpperCase()}`;
      if ((seen.get(key) ?? 0) > 1 && !out.includes(s.name.trim())) out.push(s.name.trim());
    }
  }
  return out;
}

/** "round-16-100-credit-team.png": round and title, lower case, each run of other characters one dash. */
export function fileName(card: TeamCard): string {
  const base = `${card.kicker}-${card.title}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${base || "team-card"}.png`;
}

const isSlot = (s: unknown): s is Slot =>
  typeof s === "object" && s !== null && ["name", "pos", "no", "club", "cr", "next"].every((k) => typeof (s as Record<string, unknown>)[k] === "string");

/** The saved form when it is a whole team (five starters and every other group full); otherwise the example. */
export function readSaved(raw: string | null, example: TeamCard): TeamCard {
  try {
    const saved: unknown = JSON.parse(raw ?? "");
    const card = saved as TeamCard;
    const whole =
      typeof saved === "object" &&
      saved !== null &&
      GROUPS.every((g) => Array.isArray(card[g]) && card[g].length === GROUP_SIZES[g] && card[g].every(isSlot)) &&
      ["title", "kicker", "budget"].every((k) => typeof (card as Record<string, unknown>)[k] === "string") &&
      Number.isInteger(card.cap);
    if (whole) return card;
  } catch {
    // Unreadable: fall through to the example.
  }
  return example;
}
