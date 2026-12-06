import type { Metadata } from "next";
import ComparePage from "@/components/ComparePage";
import FoldPage from "@/components/FoldPage";
import { comparePageProps } from "@/lib/compare";
import { imageSrc } from "@/lib/images";
import { readMemberFile } from "@/lib/open-data";
import { COMPARE, pageMetadata } from "@/lib/page-meta";
import { readSiteData, type CompareData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(COMPARE);

/** /compare/: up to four players side by side, open to everyone: member/compare.json is drawn into the built page. */
export default function CompareRoute() {
  const data = readSiteData();
  const compare = readMemberFile<CompareData>("compare.json");
  return (
    <FoldPage kind="compare" className="stack compare">
      <ComparePage data={compare && comparePageProps(data, compare, (file) => imageSrc(file))} />
    </FoldPage>
  );
}
