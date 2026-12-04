import StandingsCard from "@/components/StandingsCard";
import { imageSrc } from "@/lib/images";
import { readSiteData } from "@/lib/site-data";
import { standingsCardProps } from "@/lib/standings";

/** The dashboard's standings card, built from the site data. Runs at build time only. */
export default function Standings() {
  return <StandingsCard {...standingsCardProps(readSiteData(), (file) => imageSrc(file))} />;
}
