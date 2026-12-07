import ArrowText from "@/components/ArrowText";
import type { ClubPageProps } from "@/lib/club-page";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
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
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** One club's page: the back link, the header band, the tab bar over the Overview, Standings and Ratings tabs. "Schedule strength" shows only while predictions are shown. */
export default function ClubPage({ header, upcoming, form, leaders, ratings, teamPir, roster, standings, teamRatings, factors, schedule, injuries }: ClubPageProps) {
  return (
    <FoldPage
      kind="club"
      foldAll
      className="stack"
      backlink={
        <a className="backlink" href={localPath("/")}>
          <ArrowText text={t("nav.back")} />
        </a>
      }
    >
      <ClubHeader {...header} />
      <ClubTabs
        overview={
          <>
            <ClubOverview upcoming={upcoming} form={form} leaders={leaders} ratings={ratings} teamPir={teamPir} />
            <ClubInjuries {...injuries} />
            <ClubRoster {...roster} />
          </>
        }
        standings={<ClubStandings {...standings} />}
        ratings={
          <>
            <div className="grid cl-rgrid">
              <ClubTeamRatings {...teamRatings} />
              {SHOW_PREDICTIONS && <ClubSchedule {...schedule} />}
            </div>
            <ClubFactors {...factors} />
          </>
        }
      />
    </FoldPage>
  );
}
