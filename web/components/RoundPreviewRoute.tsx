import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import RoundPreviewPage from "@/components/RoundPreviewPage";
import { imageSrc } from "@/lib/images";
import { pageMetadata, roundMeta } from "@/lib/page-meta";
import { roundPreviewPageProps } from "@/lib/round-preview-page";
import { readSiteData } from "@/lib/site-data";

/** The preview round's own address, or /round-preview/ when no round is scheduled. */
export function previewMetadata(): Metadata {
  return pageMetadata(roundMeta(readSiteData()));
}

/** The round preview, as /round-preview/ and /round/<n>/ both show it, built from the site data. */
export default function RoundPreviewRoute() {
  const props = roundPreviewPageProps(readSiteData(), (file) => imageSrc(file));
  return (
    <FoldPage
      kind="round"
      className="stack"
      foldAll={props.round !== null}
      backlink={
        <a className="backlink" href="/">
          ← Back to dashboard
        </a>
      }
    >
      <RoundPreviewPage {...props} />
    </FoldPage>
  );
}
