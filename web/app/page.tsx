import AllPlayers from "@/components/AllPlayers";
import DomesticLeagues from "@/components/DomesticLeagues";
import FoldPage from "@/components/FoldPage";
import InjuryReport from "@/components/InjuryReport";
import { RoundInNumbers, RoundStack } from "@/components/RoundCards";
import RoundPreview from "@/components/RoundPreview";
import SeasonStatus from "@/components/SeasonStatus";
import Standings from "@/components/Standings";
import ValueBoard from "@/components/ValueBoard";

export default function Home() {
  return (
    <>
      <SeasonStatus />
      <FoldPage kind="dashboard" foldAll>
        <div className="grid topgrid">
          <RoundPreview />
          <RoundStack />
          <InjuryReport />
          <Standings />
        </div>
        <div className="grid">
          <ValueBoard />
          <RoundInNumbers />
        </div>
        <AllPlayers belowFilters={<DomesticLeagues />} />
      </FoldPage>
    </>
  );
}
