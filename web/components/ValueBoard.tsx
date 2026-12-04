import ValueBoardCard from "@/components/ValueBoardCard";
import { imageSrc } from "@/lib/images";
import { readSiteData } from "@/lib/site-data";
import { valueBoardProps } from "@/lib/value-board";

/** The dashboard's value board card, built from the site data. Runs at build time only. */
export default function ValueBoard() {
  return <ValueBoardCard {...valueBoardProps(readSiteData(), (file) => imageSrc(file))} />;
}
