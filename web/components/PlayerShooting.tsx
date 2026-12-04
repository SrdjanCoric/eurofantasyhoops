import CollapsibleSection from "@/components/CollapsibleSection";
import Tiles from "@/components/Tiles";
import type { ShootingCardProps } from "@/lib/player-cards";

/** The player page's "Shooting percentages" card. A collapsible section on a phone, closed at first. */
export default function PlayerShooting({ tiles, summary }: ShootingCardProps) {
  return (
    <CollapsibleSection
      id="pl-shooting"
      starts="closed"
      summary={summary}
      title={
        <>
          Shooting <span className="r">percentages</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card"
    >
      <Tiles tiles={tiles} />
    </CollapsibleSection>
  );
}
