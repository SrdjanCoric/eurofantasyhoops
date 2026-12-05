// Who may see a locked block: the one place the rule lives. Imports nothing, so the pages, the build
// check and the function that serves locked data can all use it.

/** How much access a part of the site needs; anything access-levels.json does not list is public. */
export type Level = "public" | "member" | "paid";
/** The level of a locked block: access-levels.json never makes one of them public. */
export type LockLevel = Exclude<Level, "public">;
/** An account's plan. Everyone gets free at launch; paid is set later by a payment. */
export type Plan = "free" | "paid";

/** A visitor as the page knows him: signed out, or signed in with whatever plan his account holds. */
export type Visitor = { signedIn: false } | { signedIn: true; plan: unknown };
export const SIGNED_OUT: Visitor = { signedIn: false };

/** The locked blocks of the site, in the order access-levels.json lists them. */
export const BLOCK_IDS = [
  "compare",
  "projections",
  "price-radar",
  "round-picks",
  "shot-map",
  "shot-zones",
  "with-without",
  "game-projection",
] as const;
export type BlockId = (typeof BLOCK_IDS)[number];

/** What a page needs to draw a block's lock: its level and the words after "Sign in to see". */
export type BlockAccess = { level: LockLevel; label: string };

const RANK: Record<Level, number> = { public: 0, member: 1, paid: 2 };
/** The highest level each plan reaches. */
const REACH: Record<Plan, Level> = { free: "member", paid: "paid" };

export const isPlan = (plan: unknown): plan is Plan => plan === "free" || plan === "paid";

/** Whether the visitor may see a part with this level. A missing or unknown plan counts as signed out. */
export function canSee(level: Level, visitor: Visitor): boolean {
  if (level === "public") return true;
  if (!visitor.signedIn || !isPlan(visitor.plan)) return false;
  return RANK[REACH[visitor.plan]] >= RANK[level];
}

/** The higher of two levels: a file two blocks claim needs the stricter one. */
export function higherLevel<L extends Level>(a: L, b: L): L {
  return RANK[a] >= RANK[b] ? a : b;
}

/** The small tag beside a locked block's heading. */
export function tagText(level: LockLevel): string {
  return level === "paid" ? "Paid" : "Login";
}

/** The sign-in page, sending the visitor back to `path` afterwards. */
export function loginHref(path: string): string {
  return `/login/?next=${encodeURIComponent(path)}`;
}

export type LockMessage = { heading: string; line: string; signIn: boolean };

/** The words of the box over a locked block, for a visitor who may not see it. */
export function lockMessage({ level, label }: BlockAccess, visitor: Visitor): LockMessage {
  if (visitor.signedIn) {
    return { heading: "Not included in your plan", line: `${label.charAt(0).toUpperCase()}${label.slice(1)} needs a paid plan.`, signIn: false };
  }
  return { heading: `Sign in to see ${label}`, line: level === "paid" ? "Needs a paid plan." : "Free account. No payment.", signIn: true };
}
