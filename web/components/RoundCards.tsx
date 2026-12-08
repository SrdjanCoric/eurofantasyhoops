import { PlayerOfRoundCard, RoundInNumbersCard, SeasonBestCard } from "@/components/RoundCardViews";
import LatestVideo from "@/components/LatestVideo";
import SeasonLeaders from "@/components/SeasonLeaders";
import { imageSrc } from "@/lib/images";
import { roundCardsProps } from "@/lib/round-cards";
import { readSiteData } from "@/lib/site-data";

const props = () => roundCardsProps(readSiteData(), (file) => imageSrc(file));

/** The dashboard's second column: Player of the round, Latest video, Highest PIR this season, Season leaders. Runs at build time only. */
export function RoundStack() {
  const p = props();
  return (
    <div className="stack s3">
      <PlayerOfRoundCard {...p} />
      <LatestVideo />
      <SeasonBestCard {...p} />
      <SeasonLeaders />
    </div>
  );
}

/** The dashboard's "Round in numbers" card, built from the site data. Runs at build time only. */
export function RoundInNumbers() {
  return <RoundInNumbersCard {...props()} />;
}
