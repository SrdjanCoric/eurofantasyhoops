import type { Metadata } from "next";
import CoachTable from "@/components/CoachTable";
import FoldPage from "@/components/FoldPage";
import PricesPage from "@/components/PricesPage";
import { coachRows } from "@/lib/coaches";
import { imageSrc } from "@/lib/images";
import { readMemberFile } from "@/lib/open-data";
import { pricesAsOf, pricesLead, pricesPageProps } from "@/lib/prices";
import { coveredRounds } from "@/lib/projections";
import { PRICES, pageMetadata } from "@/lib/page-meta";
import { readSiteData, type PricesData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PRICES);

/**
 * /prices/: the price radar (likely price moves while predictions are shown, else measured prices and the break-even), open to everyone:
 * member/prices.json is drawn into the built page. The Coaches section below it comes from public data, so it shows without the price data.
 */
export default function PricesRoute() {
  const data = readSiteData();
  const prices = readMemberFile<PricesData>("prices.json");
  return (
    <FoldPage kind="prices" className="stack prices">
      <PricesPage
        lead={pricesLead(coveredRounds(data)[0] ?? null)}
        asOf={pricesAsOf(data.status.prices_as_of)}
        data={prices && pricesPageProps(data, prices, (file) => imageSrc(file))}
      />
      <CoachTable rows={coachRows(data, (file) => imageSrc(file))} />
    </FoldPage>
  );
}
