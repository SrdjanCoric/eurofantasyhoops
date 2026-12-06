import type { Metadata } from "next";
import TeamCardMaker from "@/components/TeamCardMaker";
import { TEAM_CARD_METADATA } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";
import { teamCardData } from "@/lib/team-card";

export const metadata: Metadata = TEAM_CARD_METADATA;

/** /admin/team-card/: team pictures for X posts, from the players, prices and next games of the last build. */
export default function TeamCardRoute() {
  return <TeamCardMaker {...teamCardData(readSiteData())} />;
}
