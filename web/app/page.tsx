import FoldPage from "@/components/FoldPage";
import SeasonStatus from "@/components/SeasonStatus";

export default function Home() {
  return (
    <>
      <SeasonStatus />
      <FoldPage kind="dashboard" foldAll />
    </>
  );
}
