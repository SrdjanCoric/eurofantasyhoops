import ChartCardBody from "@/components/ChartCardBody";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { PriceCardProps } from "@/lib/player-page";
import { t } from "@/lib/text";

/** The player page's "Price through the season" card, ending in the "Prices as of" line. A collapsible section on a phone, closed at first. */
export default function PlayerPrice({ summary, asOf, ...body }: PriceCardProps) {
  return (
    <CollapsibleSection
      id="pl-price"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("player.price")} <span className="r">{t("player.priceSub")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("player.regularSeason")}</span>}
      className="card"
    >
      <ChartCardBody {...body} />
      {asOf && <p className="foot asof">{asOf}</p>}
    </CollapsibleSection>
  );
}
