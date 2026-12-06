import DomesticDashboard from "@/components/DomesticDashboard";
import { dashboardDomesticProps } from "@/lib/domestic";
import { imageSrc } from "@/lib/images";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's "Domestic leagues between rounds" card, built from the site data, or nothing when no league is covered. Runs at build time only. */
export default function DomesticLeagues() {
  const props = dashboardDomesticProps(readSiteData(), (file) => imageSrc(file));
  return props && <DomesticDashboard {...props} />;
}
