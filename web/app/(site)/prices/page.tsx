import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import PricesPage from "@/components/PricesPage";
import { imageSrc } from "@/lib/images";
import { readMemberFile } from "@/lib/open-data";
import { pricesLead, pricesPageProps } from "@/lib/prices";
import { coveredRounds } from "@/lib/projections";
import { PRICES, pageMetadata } from "@/lib/page-meta";
import { readSiteData, type PricesData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PRICES);

/** /prices/: the price radar (likely price moves while predictions are shown, else measured prices and the break-even), open to everyone: member/prices.json is drawn into the built page. */
export default function PricesRoute() {
  const data = readSiteData();
  const prices = readMemberFile<PricesData>("prices.json");
  return (
    <FoldPage kind="prices" className="stack prices">
      <PricesPage lead={pricesLead(coveredRounds(data)[0] ?? null)} data={prices && pricesPageProps(data, prices, (file) => imageSrc(file))} />
    </FoldPage>
  );
}
