import type { LockProps } from "@/components/LockedBlock";
import type { MatchPageProps } from "@/lib/match-page";
import FoldPage from "./FoldPage";
import MatchComparison from "./MatchComparison";
import { MatchComparisonBlock } from "./MemberBlocks";
import MatchFantasy from "./MatchFantasy";
import MatchHeadToHead from "./MatchHeadToHead";
import MatchHeader from "./MatchHeader";
import MatchOverview from "./MatchOverview";
import MatchTabs from "./MatchTabs";

/** One game's page: the back link, the header card, then the tab bar over the Overview, Head to head, Comparison and (before the game) Fantasy tabs. `projectionLock` places the locked "Game projection" card, which asks for its numbers in the browser when `gameId` is given. */
export default function MatchPage({
  header,
  overview,
  headToHead,
  comparison,
  fantasy,
  projectionLock,
  gameId,
}: MatchPageProps & { projectionLock: LockProps; gameId?: string }) {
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
      <MatchTabs
        overview={<MatchOverview {...overview} />}
        h2h={<MatchHeadToHead {...headToHead} />}
        compare={
          gameId ? (
            <MatchComparisonBlock comparison={comparison} projectionLock={projectionLock} gameId={gameId} />
          ) : (
            <MatchComparison {...comparison} projectionLock={projectionLock} />
          )
        }
        fantasy={fantasy === null ? undefined : <MatchFantasy {...fantasy} />}
      />
    </FoldPage>
  );
}
