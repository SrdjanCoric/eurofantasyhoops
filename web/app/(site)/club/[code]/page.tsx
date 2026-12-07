import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ClubPage from "@/components/ClubPage";
import JsonLd from "@/components/JsonLd";
import { clubPageProps } from "@/lib/club-page";
import { imageSrc } from "@/lib/images";
import { clubMeta, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";
import { clubJsonLd } from "@/lib/structured-data";

type Params = { params: Promise<{ code: string }> };

/** Only the clubs in clubs.json get a page. */
export const dynamicParams = false;

/** The address uses the league club code in lower case: /club/bas/. */
export async function generateStaticParams(): Promise<{ code: string }[]> {
  return readSiteData().clubs.map((c) => ({ code: c.code.toLowerCase() }));
}

async function props({ params }: Params) {
  const { code } = await params;
  const found = code === code.toLowerCase() ? clubPageProps(readSiteData(), code.toUpperCase(), (file) => imageSrc(file)) : null;
  if (!found) notFound();
  return found;
}

export async function generateMetadata(route: Params): Promise<Metadata> {
  await props(route);
  return pageMetadata(clubMeta(readSiteData(), (await route.params).code.toUpperCase())!);
}

/** /club/<code>/: one club's page, built from the site data at build time. */
export default async function ClubRoute(route: Params) {
  const page = await props(route);
  return (
    <>
      <ClubPage {...page} />
      <JsonLd data={clubJsonLd(readSiteData(), (await route.params).code.toUpperCase())!} />
    </>
  );
}
