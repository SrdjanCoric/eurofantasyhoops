import ArrowText from "@/components/ArrowText";
import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import RoundPreviewPage from "@/components/RoundPreviewPage";
import { imageSrc } from "@/lib/images";
import { readMemberFile } from "@/lib/open-data";
import { pageMetadata, roundMeta } from "@/lib/page-meta";
import { roundNav } from "@/lib/round-pages";
import { futureRoundPageProps, roundPreviewPageProps, type RoundPreviewPageProps } from "@/lib/round-preview-page";
import { readSiteData, type RoundPicksData } from "@/lib/site-data";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** The preview round's own address, or /round-preview/ when no round is scheduled. */
export function previewMetadata(): Metadata {
  return pageMetadata(roundMeta(readSiteData()));
}

/** The round pages' frame around `props`. */
function Shell(props: RoundPreviewPageProps) {
  return (
    <FoldPage
      kind="round"
      className="stack"
      foldAll={props.round !== null}
      backlink={
        <a className="backlink" href={localPath("/")}>
          <ArrowText text={t("nav.back")} />
        </a>
      }
    >
      <RoundPreviewPage {...props} nav={roundNav(readSiteData(), props.round)} />
    </FoldPage>
  );
}

const image = (file: string | null) => imageSrc(file);

/** The round preview, as /round-preview/ and /round/<n>/ both show it, built from the site data with "For players" open to everyone. */
export default function RoundPreviewRoute() {
  return <Shell {...roundPreviewPageProps(readSiteData(), image, readMemberFile<RoundPicksData>("round-picks.json"))} />;
}

/** /round/<n>/ for a round after the preview round: its games, tip-off times and venues. */
export function FutureRoundRoute({ round }: { round: number }) {
  return <Shell {...futureRoundPageProps(readSiteData(), image, round)} />;
}
