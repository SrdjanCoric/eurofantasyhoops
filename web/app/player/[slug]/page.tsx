import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { playerCards } from "@/components/PlayerCards";
import PlayerPage from "@/components/PlayerPage";
import { imageSrc } from "@/lib/images";
import { playerPageProps } from "@/lib/player-page";
import { readSiteData } from "@/lib/site-data";

type Params = { params: Promise<{ slug: string }> };

/** Only players in players.json get a page. */
export const dynamicParams = false;

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return readSiteData().players.map((p) => ({ slug: p.slug }));
}

async function props({ params }: Params) {
  const { slug } = await params;
  const found = playerPageProps(readSiteData(), slug, (file) => imageSrc(file));
  if (!found) notFound();
  return found;
}

export async function generateMetadata(route: Params): Promise<Metadata> {
  const { header } = await props(route);
  return { title: `${header.name} fantasy stats, price and form | Euro Fantasy Hoops` };
}

/** /player/<slug>/: one player's page, built from the site data at build time. */
export default async function PlayerRoute(route: Params) {
  const page = await props(route);
  return <PlayerPage {...page} cards={playerCards(page)} />;
}
