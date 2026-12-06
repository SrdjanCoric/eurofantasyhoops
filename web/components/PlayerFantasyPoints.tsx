import ChartCardBody from "@/components/ChartCardBody";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { ChartCardProps } from "@/lib/player-season";

/** The player page's "Fantasy points per round" card. A collapsible section on a phone, open at first. */
export default function PlayerFantasyPoints({ summary, ...body }: ChartCardProps) {
  return (
    <CollapsibleSection
      id="pl-fpts"
      starts="open"
      summary={summary}
      title={
        <>
          Fantasy points <span className="r">per round</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">the fantasy game&apos;s own scores</span>}
      className="card"
    >
      <ChartCardBody {...body} />
    </CollapsibleSection>
  );
}
