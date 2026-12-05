import type { ClubPageProps } from "@/lib/club-page";
import ClubFactors from "./ClubFactors";
import ClubHeader from "./ClubHeader";
import ClubInjuries from "./ClubInjuries";
import ClubOverview from "./ClubOverview";
import ClubRoster from "./ClubRoster";
import ClubSchedule from "./ClubSchedule";
import ClubStandings from "./ClubStandings";
import ClubTabs from "./ClubTabs";
import ClubTeamRatings from "./ClubTeamRatings";
import FoldPage from "./FoldPage";

/** One club's page: the back link, the header band, then the tab bar over the Overview, Standings and Ratings tabs. */
export default function ClubPage({ header, upcoming, form, leaders, ratings, roster, standings, teamRatings, factors, schedule, injuries }: ClubPageProps) {
  return (
    <FoldPage
      kind="club"
      foldAll
      className="stack"
      backlink={
        <a className="backlink" href="/">
          ← Back to standings
        </a>
      }
    >
      <ClubHeader {...header} />
      <ClubTabs
        overview={
          <>
            <ClubOverview upcoming={upcoming} form={form} leaders={leaders} ratings={ratings} />
            <ClubInjuries {...injuries} />
            <ClubRoster {...roster} />
          </>
        }
        standings={<ClubStandings {...standings} />}
        ratings={
          <>
            <div className="grid cl-rgrid">
              <ClubTeamRatings {...teamRatings} />
              <ClubSchedule {...schedule} />
            </div>
            <ClubFactors {...factors} />
          </>
        }
      />
    </FoldPage>
  );
}
