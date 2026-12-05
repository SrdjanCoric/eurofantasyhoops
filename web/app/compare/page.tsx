import type { Metadata } from "next";
import ComparePage from "@/components/ComparePage";
import FoldPage from "@/components/FoldPage";
import { blockAccess } from "@/lib/access-levels";
import { COMPARE, pageMetadata } from "@/lib/page-meta";

export const metadata: Metadata = pageMetadata(COMPARE);

/** /compare/: up to four players side by side, built locked: member/compare.json is never read here. */
export default function CompareRoute() {
  return (
    <FoldPage kind="compare" className="stack compare">
      <ComparePage lock={{ access: blockAccess("compare"), path: "/compare/" }} data={null} />
    </FoldPage>
  );
}
