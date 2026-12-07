/** How long the mouse rests on a label before its hint opens. */
export const HINT_DELAY_MS = 300;

/** Space between the hint and its label, and the least space kept between the hint and the screen edge. */
const GAP = 8;
const EDGE = 8;

type Box = { top: number; bottom: number; left: number; right: number };
type Size = { width: number; height: number };

/**
 * Where an open hint goes, in screen coordinates: above the label, centred on it, or below it when
 * there is no room above; moved sideways as far as needed to stay inside the screen.
 */
export function placeHint(label: Box, tip: Size, screenWidth: number): { top: number; left: number; side: "above" | "below" } {
  const above = label.top - GAP - tip.height;
  const side = above >= EDGE ? "above" : "below";
  const centre = (label.left + label.right) / 2 - tip.width / 2;
  const left = Math.max(EDGE, Math.min(centre, screenWidth - EDGE - tip.width));
  return { top: side === "above" ? above : label.bottom + GAP, left, side };
}
