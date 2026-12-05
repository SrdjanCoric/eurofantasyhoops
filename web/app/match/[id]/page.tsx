import type { Metadata } from "next";
import { notFound } from "next/navigation";
import MatchPage from "@/components/MatchPage";
import { readBoxScore } from "@/lib/box-scores";
import { imageSrc } from "@/lib/images";
import { matchPageProps } from "@/lib/match-page";
import { readMemberFile } from "@/lib/open-data";
import { matchMeta, pageMetadata } from "@/lib/page-meta";
import { readSiteData, type GameProjectionsData } from "@/lib/site-data";

type Params = { params: Promise<{ id: string }> };

/** Only the games in games.json get a page. */
export const dynamicParams = false;

/** The address is the game's id as games.json writes it: /match/E2026-141/. */
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return readSiteData().games.map((g) => ({ id: g.id }));
}

async function props({ params }: Params) {
  const { id } = await params;
  const found = matchPageProps(readSiteData(), id, (file) => imageSrc(file), (gid) => readBoxScore(gid), readMemberFile<GameProjectionsData>("game-projections.json"));
  if (!found) notFound();
  return found;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const meta = matchMeta(readSiteData(), (await params).id);
  if (!meta) notFound();
  return pageMetadata(meta);
}

/** /match/<season>-<game code>/: one game's page, built from the site data at build time, the game projection (while predictions show) included. */
export default async function MatchRoute(route: Params) {
  return <MatchPage {...await props(route)} />;
}
