import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import { PricesBlock } from "@/components/MemberBlocks";
import { blockAccess } from "@/lib/access-levels";
import { imageSrc } from "@/lib/images";
import { pricesSource } from "@/lib/member-context";
import { pricesLead } from "@/lib/prices";
import { coveredRounds } from "@/lib/projections";
import { PRICES, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PRICES);

/** /prices/: the price radar (likely price moves while predictions are shown, else measured prices and the break-even), built locked: member/prices.json is never read here, only fetched in the browser. */
export default function PricesRoute() {
  const data = readSiteData();
  return (
    <FoldPage kind="prices" className="stack prices">
      <PricesBlock
        lock={{ access: blockAccess("price-radar"), path: "/prices/" }}
        lead={pricesLead(coveredRounds(data)[0] ?? null)}
        source={pricesSource(data, (file) => imageSrc(file))}
      />
    </FoldPage>
  );
}
