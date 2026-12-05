import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import ProjectionsPage from "@/components/ProjectionsPage";
import { imageSrc } from "@/lib/images";
import { readMemberFile } from "@/lib/open-data";
import { coveredRounds, projectionsIntro, projectionsPageProps } from "@/lib/projections";
import { PROJECTIONS, pageMetadata } from "@/lib/page-meta";
import { readSiteData, type ProjectionsData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PROJECTIONS);

/** /projections/: expected fantasy points for the next three rounds, open to everyone: member/projections.json is drawn into the built page. */
export default function ProjectionsRoute() {
  const data = readSiteData();
  const projections = readMemberFile<ProjectionsData>("projections.json");
  return (
    <FoldPage kind="projections" className="stack projections">
      <ProjectionsPage
        intro={projectionsIntro(coveredRounds(data))}
        data={projections && projectionsPageProps(data, projections, (file) => imageSrc(file))}
      />
    </FoldPage>
  );
}
