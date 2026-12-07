import ArrowText from "@/components/ArrowText";
import FoldPage from "@/components/FoldPage";
import PastRoundPage from "@/components/PastRoundPage";
import { imageSrc } from "@/lib/images";
import { pastRoundPageProps } from "@/lib/past-round-page";
import { readSiteData } from "@/lib/site-data";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/** /round/<n>/ for a finished round, built from the site data. */
export default function PastRoundRoute({ round }: { round: number }) {
  const props = pastRoundPageProps(readSiteData(), round, (file) => imageSrc(file));
  return (
    <FoldPage
      kind="round"
      className="stack"
      foldAll
      backlink={
        <a className="backlink" href={localPath("/")}>
          <ArrowText text={t("nav.back")} />
        </a>
      }
    >
      <PastRoundPage {...props} />
    </FoldPage>
  );
}
