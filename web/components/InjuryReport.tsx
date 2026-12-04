import InjuryCard from "@/components/InjuryCard";
import { imageSrc } from "@/lib/images";
import { injuryCardProps } from "@/lib/injury-card";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's injury card, built from the site data. Runs at build time only. */
export default function InjuryReport() {
  return <InjuryCard {...injuryCardProps(readSiteData(), (file) => imageSrc(file))} />;
}
