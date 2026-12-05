import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import RoundPreviewPage from "@/components/RoundPreviewPage";
import { blockAccess } from "@/lib/access-levels";
import { imageSrc } from "@/lib/images";
import { picksSource } from "@/lib/member-context";
import { pageMetadata, roundMeta } from "@/lib/page-meta";
import { roundPreviewPageProps } from "@/lib/round-preview-page";
import { readSiteData } from "@/lib/site-data";

/** The preview round's own address, or /round-preview/ when no round is scheduled. */
export function previewMetadata(): Metadata {
  return pageMetadata(roundMeta(readSiteData()));
}

/** The round preview, as /round-preview/ and /round/<n>/ (its `path`) both show it, built from the site data with "For players" locked until the browser fetches it. */
export default function RoundPreviewRoute({ path }: { path: string }) {
  const data = readSiteData();
  const image = (file: string | null) => imageSrc(file);
  const props = roundPreviewPageProps(data, image, null);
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
      <RoundPreviewPage {...props} picksLock={{ access: blockAccess("round-picks"), path }} picksSource={picksSource(data, image)} />
    </FoldPage>
  );
}
