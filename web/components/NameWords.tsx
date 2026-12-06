import { Fragment } from "react";

/** The letters in a name's longest word ("Papanikolaou" 12), for a caller that steps its font down for a long word. */
export const longestWord = (name: string) => Math.max(0, ...name.split(/[\s-]+/).map((word) => word.length));

/** The soft hyphen: a break the browser takes only when the word must break, showing a "-" there. */
export const SOFT_HYPHEN = "­";

/** `word` with a soft hyphen near its middle when it has at least `from` letters: "Rogkavo­poulos". */
export function splitLong(word: string, from: number): string {
  if (word.replace(/-$/, "").length < from) return word;
  const at = Math.ceil(word.replace(/-$/, "").length / 2);
  return `${word.slice(0, at)}${SOFT_HYPHEN}${word.slice(at)}`;
}

/**
 * A name written word by word, so a narrow box wraps it only between words or after a hyphen
 * ("Miller-" / "McIntyre"), never inside a word. Each word is its own `.nw` box: one still too
 * wide for the box ends in "…" (the stylesheet), so the caller puts the full name in a `title`.
 * The words sit in one `.nws` span, so a flex row around the name (photo and name) puts its gap
 * only beside the name, never between "Miller-" and "McIntyre". With `split`, a word of that many
 * letters or more may also break near its middle, with a hyphen ("Rogkavo-" / "poulos").
 */
export default function NameWords({ name, split }: { name: string; split?: number }) {
  const words = name.split(/\s+/).filter(Boolean);
  return (
    <span className="nws">
      {words.map((word, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {word.split(/(?<=-)/).map((part, j) => (
            <Fragment key={j}>
              {j > 0 && <wbr />}
              <span className="nw">{split === undefined ? part : splitLong(part, split)}</span>
            </Fragment>
          ))}
        </Fragment>
      ))}
    </span>
  );
}
