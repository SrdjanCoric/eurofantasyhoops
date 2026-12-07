import ArrowText from "@/components/ArrowText";
import type { LockProps } from "@/components/LockedBlock";
import type { MatchPageProps } from "@/lib/match-page";
import FoldPage from "./FoldPage";
import MatchComparison from "./MatchComparison";
import MatchFantasy from "./MatchFantasy";
import MatchHeadToHead from "./MatchHeadToHead";
import MatchHeader from "./MatchHeader";
import MatchOverview from "./MatchOverview";
import MatchTabs from "./MatchTabs";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** One game's page: the back link, the header card, then the tab bar over the Overview, Head to head, Comparison and (before the game) Fantasy tabs. The "Game projection" card is open to everyone unless `projectionLock` makes it a locked block (accounts on). */
export default function MatchPage({
  header,
  overview,
  headToHead,
  comparison,
  fantasy,
  projectionLock,
}: MatchPageProps & { projectionLock?: LockProps }) {
  return (
    <FoldPage
      kind="match"
      className="stack match"
      backlink={
        <a className="backlink" href={localPath("/")}>
          <ArrowText text={t("nav.back")} />
        </a>
      }
    >
      <MatchHeader {...header} />
      <MatchTabs
        overview={<MatchOverview {...overview} />}
        h2h={<MatchHeadToHead {...headToHead} />}
        compare={<MatchComparison {...comparison} projectionLock={projectionLock} />}
        fantasy={fantasy === null ? undefined : <MatchFantasy {...fantasy} />}
      />
    </FoldPage>
  );
}
