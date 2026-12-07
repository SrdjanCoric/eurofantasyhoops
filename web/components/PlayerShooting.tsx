import CollapsibleSection from "@/components/CollapsibleSection";
import Tiles from "@/components/Tiles";
import type { ShootingCardProps } from "@/lib/player-cards";
import { t } from "@/lib/text";

/** The player page's "Shooting percentages" card. A collapsible section on a phone, closed at first. */
export default function PlayerShooting({ tiles, summary }: ShootingCardProps) {
  return (
    <CollapsibleSection
      id="pl-shooting"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("player.shooting")} <span className="r">{t("player.shootingSub")}</span>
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
