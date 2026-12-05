import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import { CompareBlock } from "@/components/MemberBlocks";
import { blockAccess } from "@/lib/access-levels";
import { imageSrc } from "@/lib/images";
import { compareSource } from "@/lib/member-context";
import { COMPARE, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(COMPARE);

/** /compare/: up to four players side by side, built locked: member/compare.json is never read here, only fetched in the browser. */
export default function CompareRoute() {
  return (
    <FoldPage kind="compare" className="stack compare">
      <CompareBlock lock={{ access: blockAccess("compare"), path: "/compare/" }} source={compareSource(readSiteData(), (file) => imageSrc(file))} />
    </FoldPage>
  );
}
