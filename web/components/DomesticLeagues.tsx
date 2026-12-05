import DomesticDashboard from "@/components/DomesticDashboard";
import { dashboardDomesticProps } from "@/lib/domestic";
import { imageSrc } from "@/lib/images";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's "Domestic leagues between rounds" card, built from the site data. Runs at build time only. */
export default function DomesticLeagues() {
  return <DomesticDashboard {...dashboardDomesticProps(readSiteData(), (file) => imageSrc(file))} />;
}
