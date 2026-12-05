import type { Metadata } from "next";
import ComparePage from "@/components/ComparePage";
import FoldPage from "@/components/FoldPage";
import { comparePageProps } from "@/lib/compare";
import { imageSrc } from "@/lib/images";
import { COMPARE, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(COMPARE);

/** /compare/: up to four players side by side. The built page is the empty state; the address fills it. */
export default function CompareRoute() {
  return (
    <FoldPage kind="compare" className="stack compare">
      <ComparePage {...comparePageProps(readSiteData(), (file) => imageSrc(file))} />
    </FoldPage>
  );
}
