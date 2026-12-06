import AllPlayersTable from "@/components/AllPlayersTable";
import { allPlayersProps } from "@/lib/all-players";
import { imageSrc } from "@/lib/images";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's "All players" section, built from the site data. Runs at build time only. */
export default function AllPlayers() {
  return <AllPlayersTable {...allPlayersProps(readSiteData(), (file) => imageSrc(file))} />;
}
