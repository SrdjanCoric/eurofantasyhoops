import type { GameResult } from "@/lib/site-data";

/** One square per game, W or L, oldest first. */
export default function FormSquares({ results }: { results: GameResult[] }) {
  return (
    <span className="form">
      {results.map((r, i) => (
        <i key={i} className={r === "W" ? "w" : "l"}>
          {r}
        </i>
      ))}
    </span>
  );
}
