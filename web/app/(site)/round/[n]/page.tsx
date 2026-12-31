import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PastRoundRoute from "@/components/PastRoundRoute";
import RoundPreview, { FutureRoundRoute, previewMetadata } from "@/components/RoundPreviewRoute";
import { futureRoundMeta, pageMetadata, pastRoundMeta } from "@/lib/page-meta";
import { roundParams } from "@/lib/round-pages";
import { readSiteData } from "@/lib/site-data";

type Params = { params: Promise<{ n: string }> };

/** Only finished rounds, the preview round and the rounds after it get a page (with neither, a placeholder the build deletes; see lib/round-pages). */
export const dynamicParams = false;

export async function generateStaticParams(): Promise<{ n: string }[]> {
  return roundParams();
}

/** Which page /round/<n>/ is: a finished round's, the preview, a later round's, or not found. */
async function page({ params }: Params): Promise<{ past: number } | { future: number } | "preview"> {
  const { n } = await params;
  const data = readSiteData();
  if (n === String(data.roundPreview.round)) return "preview";
  const round = Number(n);
  if (/^\d+$/.test(n) && pastRoundMeta(data, round) !== null) return { past: round };
  if (/^\d+$/.test(n) && futureRoundMeta(data, round) !== null) return { future: round };
  notFound();
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  const which = await page(props);
  if (which === "preview") return previewMetadata();
  const data = readSiteData();
  return pageMetadata("past" in which ? pastRoundMeta(data, which.past)! : futureRoundMeta(data, which.future)!);
}

/** /round/<n>/: a finished round's results, or the preview of round n, the same page /round-preview/ shows, or the games of a round after it. */
export default async function RoundRoute(props: Params) {
  const which = await page(props);
  if (which === "preview") return <RoundPreview />;
  return "past" in which ? <PastRoundRoute round={which.past} /> : <FutureRoundRoute round={which.future} />;
}
