import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PastRoundRoute from "@/components/PastRoundRoute";
import RoundPreview, { previewMetadata } from "@/components/RoundPreviewRoute";
import { pageMetadata, pastRoundMeta } from "@/lib/page-meta";
import { roundParams } from "@/lib/round-pages";
import { readSiteData } from "@/lib/site-data";

type Params = { params: Promise<{ n: string }> };

/** Only finished rounds and the preview round get a page (with neither, a placeholder the build deletes; see lib/round-pages). */
export const dynamicParams = false;

export async function generateStaticParams(): Promise<{ n: string }[]> {
  return roundParams();
}

/** Which page /round/<n>/ is: a finished round's, the preview, or not found. */
async function page({ params }: Params): Promise<{ past: number } | "preview"> {
  const { n } = await params;
  const data = readSiteData();
  if (n === String(data.roundPreview.round)) return "preview";
  const round = Number(n);
  if (/^\d+$/.test(n) && pastRoundMeta(data, round) !== null) return { past: round };
  notFound();
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  const which = await page(props);
  return which === "preview" ? previewMetadata() : pageMetadata(pastRoundMeta(readSiteData(), which.past)!);
}

/** /round/<n>/: a finished round's results, or the preview of round n, the same page /round-preview/ shows. */
export default async function RoundRoute(props: Params) {
  const which = await page(props);
  return which === "preview" ? <RoundPreview /> : <PastRoundRoute round={which.past} />;
}
