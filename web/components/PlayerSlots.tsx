import type { CSSProperties, ReactNode } from "react";

/**
 * The player page below the header band: each row's slots, left to right, with its width out of
 * 12 columns. A slot is named by the mock-up id of the card that fills it, which is also that
 * card's collapsible-section memory key.
 */
export const PLAYER_ROWS = [
  [["pl-fpts", 7], ["pl-price", 5]],
  [["pl-minutes", 3], ["pl-consistency", 3], ["pl-shooting", 3], ["pl-splits", 3]],
  [["pl-next", 5], ["pl-dvp", 3], ["pl-role", 4]],
  [["pl-games", 7], ["pl-records", 5]],
  [["pl-shotmap", 5], ["pl-stats", 4], ["pl-shotchoice", 3]],
  [["pl-averages", 6], ["pl-trend", 6]],
  [["pl-career", 12]],
  [["pl-awards", 12]],
  [["pl-opponents", 6], ["pl-domestic", 6]],
  [["pl-teammates", 12]],
] as const;

export type SlotId = (typeof PLAYER_ROWS)[number][number][0];

export type PlacedCard = { slot: SlotId; card: ReactNode };

/**
 * The rows that have a card, in the table's order whatever order the cards come in. A full row
 * uses the shared width classes; a row with an empty slot shares the row among its cards in
 * proportion to their widths (the stylesheet's `.grid.part`), and a row with no card is left out.
 */
export default function PlayerSlots({ cards }: { cards: PlacedCard[] }) {
  const bySlot = new Map(cards.map(({ slot, card }) => [slot as SlotId, card]));
  return PLAYER_ROWS.map((row) => {
    const filled = row.filter(([slot]) => bySlot.has(slot));
    if (filled.length === 0) return null;
    const full = filled.length === row.length;
    const cols = filled.reduce((sum, [, width]) => sum + width, 0);
    return (
      <div
        key={row[0][0]}
        className={full ? "grid eq" : "grid eq part"}
        style={full ? undefined : ({ "--cols": cols } as CSSProperties)}
      >
        {filled.map(([slot, width]) => (
          <div
            key={slot}
            className={full ? `slot s${width}` : "slot"}
            style={full ? undefined : ({ "--w": width } as CSSProperties)}
          >
            {bySlot.get(slot)}
          </div>
        ))}
      </div>
    );
  });
}
