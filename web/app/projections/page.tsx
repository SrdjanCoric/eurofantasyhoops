import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import ProjectionsPage from "@/components/ProjectionsPage";
import { imageSrc } from "@/lib/images";
import { projectionsPageProps } from "@/lib/projections";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = {
  title: "Expected points | Euro Fantasy Hoops",
};

/** /projections/: expected fantasy points for the next three rounds, built from member/projections.json. */
export default function ProjectionsRoute() {
  return (
    <FoldPage kind="projections" className="stack projections">
      <ProjectionsPage {...projectionsPageProps(readSiteData(), (file) => imageSrc(file))} />
    </FoldPage>
  );
}
