import type { ClubPageProps } from "@/lib/club-page";
import ClubHeader from "./ClubHeader";
import ClubOverview from "./ClubOverview";
import ClubRoster from "./ClubRoster";
import FoldPage from "./FoldPage";

/** One club's page: the back link, the header band, the tab bar, then the Overview tab's cards. */
export default function ClubPage({ header, upcoming, form, leaders, ratings, roster }: ClubPageProps) {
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
      <div className="rowbar">
        <div className="seg" role="group" aria-label="Club sections">
          <button type="button" aria-pressed="true">
            Overview
          </button>
        </div>
      </div>
      <div className="stack" id="tab-overview">
        <ClubOverview upcoming={upcoming} form={form} leaders={leaders} ratings={ratings} />
        <ClubRoster {...roster} />
      </div>
    </FoldPage>
  );
}
