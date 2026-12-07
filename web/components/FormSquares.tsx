import type { GameResult } from "@/lib/site-data";
import { resultLetter } from "@/lib/standings";

/** One square per game, W or L, oldest first; `title` says which games they are. */
export default function FormSquares({ results, title }: { results: GameResult[]; title?: string }) {
  return (
    <span className="form" title={title}>
      {results.map((r, i) => (
        <i key={i} className={r === "W" ? "w" : "l"}>
          {resultLetter(r)}
        </i>
      ))}
    </span>
  );
}
