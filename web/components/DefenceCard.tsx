import DefenceCardView from "@/components/DefenceCardView";
import { defenceCardProps } from "@/lib/defence-vs-position";
import { imageSrc } from "@/lib/images";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's "Defence vs position" card, built from the site data. Runs at build time only. */
export default function DefenceCard() {
  return <DefenceCardView {...defenceCardProps(readSiteData(), (file) => imageSrc(file))} />;
}
