import RisingMinutesCard from "@/components/RisingMinutesCard";
import { imageSrc } from "@/lib/images";
import { risingMinutesProps } from "@/lib/rising-minutes";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's Rising minutes card, built from the site data. Runs at build time only. */
export default function RisingMinutes() {
  return <RisingMinutesCard {...risingMinutesProps(readSiteData(), (file) => imageSrc(file))} />;
}
