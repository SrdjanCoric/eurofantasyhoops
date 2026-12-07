import type { Metadata } from "next";
import { notFound } from "next/navigation";
import JsonLd from "@/components/JsonLd";
import { playerCards } from "@/components/PlayerCards";
import PlayerPage from "@/components/PlayerPage";
import { imageSrc } from "@/lib/images";
import { readPlayerMemberFiles } from "@/lib/open-data";
import { pageMetadata, playerMeta } from "@/lib/page-meta";
import { playerPageProps } from "@/lib/player-page";
import { readSiteData } from "@/lib/site-data";
import { playerJsonLd } from "@/lib/structured-data";

type Params = { params: Promise<{ slug: string }> };

/** Only players in players.json get a page. */
export const dynamicParams = false;

export async function generateStaticParams(): Promise<{ slug: string }[]> {
  return readSiteData().players.map((p) => ({ slug: p.slug }));
}

async function props({ params }: Params) {
  const { slug } = await params;
  const found = playerPageProps(readSiteData(), slug, (file) => imageSrc(file), undefined, readPlayerMemberFiles(slug));
  if (!found) notFound();
  return found;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const meta = playerMeta(readSiteData(), (await params).slug);
  if (!meta) notFound();
  return pageMetadata(meta);
}

/** /player/<slug>/: one player's page, built from the site data at build time, his shot map, shot choice and on/off numbers included. */
export default async function PlayerRoute(route: Params) {
  const page = await props(route);
  return (
    <>
      <PlayerPage {...page} cards={playerCards(page)} />
      <JsonLd data={playerJsonLd(readSiteData(), (await route.params).slug)!} />
    </>
  );
}
