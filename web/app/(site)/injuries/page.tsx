import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import InjuryPage from "@/components/InjuryPage";
import { imageSrc } from "@/lib/images";
import { injuryPageProps } from "@/lib/injury-page";
import { INJURIES, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";

export const metadata: Metadata = pageMetadata(INJURIES);

/** /injuries/: the full injury report, built from the site data at build time. */
export default function InjuriesRoute() {
  return (
    <FoldPage
      kind="injuries"
      className="stack"
      backlink={
        <a className="backlink" href="/">
          ← Back to dashboard
        </a>
      }
    >
      <InjuryPage {...injuryPageProps(readSiteData(), (file) => imageSrc(file))} />
    </FoldPage>
  );
}
