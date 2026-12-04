import FoldPage from "@/components/FoldPage";
import SeasonStatus from "@/components/SeasonStatus";
import Standings from "@/components/Standings";

export default function Home() {
  return (
    <>
      <SeasonStatus />
      <FoldPage kind="dashboard" foldAll>
        <div className="grid topgrid">
          <Standings />
        </div>
      </FoldPage>
    </>
  );
}
