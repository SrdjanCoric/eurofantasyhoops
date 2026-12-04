import SeasonLeadersCard from "@/components/SeasonLeadersCard";
import { imageSrc } from "@/lib/images";
import { leadersProps } from "@/lib/leaders";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's season leaders card, built from the site data. Runs at build time only. */
export default function SeasonLeaders() {
  return <SeasonLeadersCard {...leadersProps(readSiteData(), (file) => imageSrc(file))} />;
}
