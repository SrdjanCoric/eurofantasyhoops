import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import PricesPage from "@/components/PricesPage";
import { blockAccess } from "@/lib/access-levels";
import { pricesLead } from "@/lib/prices";
import { coveredRounds } from "@/lib/projections";
import { PRICES, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PRICES);

/** /prices/: who is likely to cost more or less after the next round, built locked: member/prices.json is never read here. */
export default function PricesRoute() {
  return (
    <FoldPage kind="prices" className="stack prices">
      <PricesPage
        lock={{ access: blockAccess("price-radar"), path: "/prices/" }}
        lead={pricesLead(coveredRounds(readSiteData())[0] ?? null)}
        data={null}
      />
    </FoldPage>
  );
}
