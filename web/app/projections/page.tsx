import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import ProjectionsPage from "@/components/ProjectionsPage";
import { blockAccess } from "@/lib/access-levels";
import { coveredRounds, projectionsIntro } from "@/lib/projections";
import { PROJECTIONS, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PROJECTIONS);

/** /projections/: expected fantasy points for the next three rounds, built locked: member/projections.json is never read here. */
export default function ProjectionsRoute() {
  return (
    <FoldPage kind="projections" className="stack projections">
      <ProjectionsPage
        lock={{ access: blockAccess("projections"), path: "/projections/" }}
        intro={projectionsIntro(coveredRounds(readSiteData()))}
        data={null}
      />
    </FoldPage>
  );
}
