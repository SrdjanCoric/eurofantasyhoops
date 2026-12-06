import type { Metadata } from "next";
import AllPlayers from "@/components/AllPlayers";
import DefenceCard from "@/components/DefenceCard";
import DomesticLeagues from "@/components/DomesticLeagues";
import FoldPage from "@/components/FoldPage";
import InjuryReport from "@/components/InjuryReport";
import LatestNews from "@/components/LatestNews";
import { RoundInNumbers, RoundStack } from "@/components/RoundCards";
import RisingMinutes from "@/components/RisingMinutes";
import RoundPreview from "@/components/RoundPreview";
import SeasonStatus from "@/components/SeasonStatus";
import Standings from "@/components/Standings";
import ValueBoard from "@/components/ValueBoard";
import { DASHBOARD, pageMetadata } from "@/lib/page-meta";

export const metadata: Metadata = pageMetadata(DASHBOARD);

export default function Home() {
  return (
    <>
      <LatestNews />
      <SeasonStatus />
      <FoldPage kind="dashboard" foldAll>
        {/* The mock-up draws no page heading; this one is read by screen readers and search engines only. */}
        <h1 className="sr-only">EuroLeague Fantasy Dashboard</h1>
        <div className="grid topgrid">
          <RoundPreview />
          <RoundStack />
          <InjuryReport />
          <Standings />
        </div>
        <div className="grid">
          <ValueBoard />
          <RoundInNumbers />
          <RisingMinutes />
          <DefenceCard />
        </div>
        <DomesticLeagues />
        <AllPlayers />
      </FoldPage>
    </>
  );
}
