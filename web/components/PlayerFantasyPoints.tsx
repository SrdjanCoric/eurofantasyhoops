import ChartCardBody from "@/components/ChartCardBody";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { ChartCardProps } from "@/lib/player-season";
import { t } from "@/lib/text";

/** The player page's "Fantasy points per round" card. A collapsible section on a phone, open at first. */
export default function PlayerFantasyPoints({ summary, ...body }: ChartCardProps) {
  return (
    <CollapsibleSection
      id="pl-fpts"
      starts="open"
      summary={summary}
      title={
        <>
          {t("player.fantasy")} <span className="r">{t("player.perRound")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("player.fantasyHead")}</span>}
      className="card"
    >
      <ChartCardBody {...body} />
    </CollapsibleSection>
  );
}
