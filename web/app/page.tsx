import FoldPage from "@/components/FoldPage";
import { RoundInNumbers, RoundStack } from "@/components/RoundCards";
import SeasonStatus from "@/components/SeasonStatus";
import Standings from "@/components/Standings";

export default function Home() {
  return (
    <>
      <SeasonStatus />
      <FoldPage kind="dashboard" foldAll>
        <div className="grid topgrid">
          <RoundStack />
          <Standings />
          <RoundInNumbers />
        </div>
      </FoldPage>
    </>
  );
}
