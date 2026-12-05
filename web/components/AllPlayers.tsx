import type { ReactNode } from "react";
import AllPlayersTable from "@/components/AllPlayersTable";
import { allPlayersProps } from "@/lib/all-players";
import { imageSrc } from "@/lib/images";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's "All players" section, built from the site data, with `belowFilters` between its filter card and its heading. Runs at build time only. */
export default function AllPlayers({ belowFilters }: { belowFilters?: ReactNode }) {
  return <AllPlayersTable {...allPlayersProps(readSiteData(), (file) => imageSrc(file))} belowFilters={belowFilters} />;
}
