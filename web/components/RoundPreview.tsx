import RoundPreviewCard from "@/components/RoundPreviewCard";
import { imageSrc } from "@/lib/images";
import { roundPreviewProps } from "@/lib/round-preview";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's round preview card, built from the site data. Runs at build time only. */
export default function RoundPreview() {
  return <RoundPreviewCard {...roundPreviewProps(readSiteData(), (file) => imageSrc(file))} />;
}
