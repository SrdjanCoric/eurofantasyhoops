import CollapsibleSection from "@/components/CollapsibleSection";
import Tiles from "@/components/Tiles";
import type { MinutesCardProps } from "@/lib/player-cards";

const CHIP = { up: "cs up-t", down: "cs dn-t" } as const;

/** The player page's "Role minutes trend" card. A collapsible section on a phone, closed at first. */
export default function PlayerMinutes({ tiles, chip, summary }: MinutesCardProps) {
  return (
    <CollapsibleSection
      id="pl-minutes"
      starts="closed"
      summary={summary}
      title={
        <>
          Role <span className="r">minutes trend</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={chip === null ? undefined : <span className={chip.tone ? CHIP[chip.tone] : "cs"}>{chip.text}</span>}
      className="card"
    >
      <Tiles tiles={tiles} />
    </CollapsibleSection>
  );
}
