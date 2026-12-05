import type { MatchPageProps } from "@/lib/match-page";
import FoldPage from "./FoldPage";
import MatchHeadToHead from "./MatchHeadToHead";
import MatchHeader from "./MatchHeader";
import MatchOverview from "./MatchOverview";
import MatchTabs from "./MatchTabs";

/** One game's page: the back link, the header card, then the tab bar over the Overview and Head to head tabs. */
export default function MatchPage({ header, overview, headToHead }: MatchPageProps) {
  return (
    <FoldPage
      kind="match"
      className="stack match"
      backlink={
        <a className="backlink" href="/">
          ← Back to dashboard
        </a>
      }
    >
      <MatchHeader {...header} />
      <MatchTabs overview={<MatchOverview {...overview} />} h2h={<MatchHeadToHead {...headToHead} />} />
    </FoldPage>
  );
}
