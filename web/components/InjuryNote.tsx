import { Fragment } from "react";
import type { NoteSentence } from "@/lib/injury-note";
import { AS_WRITTEN } from "@/lib/text";

const asWritten = { [AS_WRITTEN]: "" };

/** An injury note's sentences, the owner's note and the source's wording marked as written. */
export default function InjuryNote({ sentences }: { sentences: NoteSentence[] }) {
  return sentences.map((sentence, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      {sentence.map((piece, j) =>
        typeof piece === "string" ? (
          <Fragment key={j}>{piece}</Fragment>
        ) : (
          <span key={j} {...asWritten}>
            {piece.written}
          </span>
        ),
      )}
    </Fragment>
  ));
}
