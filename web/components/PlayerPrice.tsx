import ChartCardBody from "@/components/ChartCardBody";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { ChartCardProps } from "@/lib/player-season";

/** The player page's "Price through the season" card. A collapsible section on a phone, closed at first. */
export default function PlayerPrice({ summary, ...body }: ChartCardProps) {
  return (
    <CollapsibleSection
      id="pl-price"
      starts="closed"
      summary={summary}
      title={
        <>
          Price through the season <span className="r">credits per round</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">regular season</span>}
      className="card"
    >
      <ChartCardBody {...body} />
    </CollapsibleSection>
  );
}
