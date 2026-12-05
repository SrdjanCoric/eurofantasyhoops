import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import { ProjectionsBlock } from "@/components/MemberBlocks";
import { blockAccess } from "@/lib/access-levels";
import { imageSrc } from "@/lib/images";
import { projectionsSource } from "@/lib/member-context";
import { coveredRounds, projectionsIntro } from "@/lib/projections";
import { PROJECTIONS, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PROJECTIONS);

/** /projections/: expected fantasy points for the next three rounds, built locked: member/projections.json is never read here, only fetched in the browser. */
export default function ProjectionsRoute() {
  const data = readSiteData();
  return (
    <FoldPage kind="projections" className="stack projections">
      <ProjectionsBlock
        lock={{ access: blockAccess("projections"), path: "/projections/" }}
        intro={projectionsIntro(coveredRounds(data))}
        source={projectionsSource(data, (file) => imageSrc(file))}
      />
    </FoldPage>
  );
}
