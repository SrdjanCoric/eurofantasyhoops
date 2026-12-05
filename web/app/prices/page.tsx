import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import PricesPage from "@/components/PricesPage";
import { imageSrc } from "@/lib/images";
import { pricesPageProps } from "@/lib/prices";
import { PRICES, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(PRICES);

/** /prices/: who is likely to cost more or less after the next round, built from member/prices.json. */
export default function PricesRoute() {
  return (
    <FoldPage kind="prices" className="stack prices">
      <PricesPage {...pricesPageProps(readSiteData(), (file) => imageSrc(file))} />
    </FoldPage>
  );
}
