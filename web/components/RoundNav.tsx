import type { RoundNav as Links } from "@/lib/round-pages";

/** "← Round n−1" and "Round n+1 →" under a round page's heading; nothing when neither exists. */
export default function RoundNav({ prev, next }: Links) {
  if (prev === null && next === null) return null;
  return (
    <nav className="roundnav" aria-label="Rounds">
      {prev && (
        <a className="backlink" href={prev.href}>
          ← Round {prev.round}
        </a>
      )}
      {next && (
        <a className="backlink fwd" href={next.href}>
          Round {next.round} →
        </a>
      )}
    </nav>
  );
}
