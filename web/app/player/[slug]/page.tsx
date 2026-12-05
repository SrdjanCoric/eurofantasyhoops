import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { playerCards } from "@/components/PlayerCards";
import PlayerPage from "@/components/PlayerPage";
import { blockAccess } from "@/lib/access-levels";
import { imageSrc } from "@/lib/images";
import { playerSources } from "@/lib/member-context";
import { pageMetadata, playerMeta } from "@/lib/page-meta";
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

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const meta = playerMeta(readSiteData(), (await params).slug);
  if (!meta) notFound();
  return pageMetadata(meta);
}

/** /player/<slug>/: one player's page, built from the site data at build time; its three locked cards are built locked and ask for their numbers in the browser. */
export default async function PlayerRoute(route: Params) {
  const page = await props(route);
  const { slug } = await route.params;
  const path = `/player/${slug}/`;
  const locks = {
    shotMap: { access: blockAccess("shot-map"), path },
    shotZones: { access: blockAccess("shot-zones"), path },
    withWithout: { access: blockAccess("with-without"), path },
  };
  const sources = playerSources(readSiteData(), slug, page.header.card.surname, (file) => imageSrc(file));
  return <PlayerPage {...page} cards={playerCards(page, locks, sources)} />;
}
