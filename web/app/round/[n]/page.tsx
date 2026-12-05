import type { Metadata } from "next";
import { notFound } from "next/navigation";
import RoundPreview, { previewMetadata } from "@/components/RoundPreviewRoute";
import { roundParams } from "@/lib/round-pages";
import { readSiteData } from "@/lib/site-data";

type Params = { params: Promise<{ n: string }> };

/** Only the preview round gets a page (with none, a placeholder the build deletes; see lib/round-pages). */
export const dynamicParams = false;

export async function generateStaticParams(): Promise<{ n: string }[]> {
  return roundParams();
}

async function checked({ params }: Params): Promise<void> {
  const { n } = await params;
  if (n !== String(readSiteData().roundPreview.round)) notFound();
}

export async function generateMetadata(props: Params): Promise<Metadata> {
  await checked(props);
  return previewMetadata();
}

/** /round/<n>/: the preview of round n, the same page /round-preview/ shows. */
export default async function RoundRoute(props: Params) {
  await checked(props);
  return <RoundPreview path={`/round/${(await props.params).n}/`} />;
}
