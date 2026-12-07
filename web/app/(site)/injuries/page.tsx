import type { Metadata } from "next";
import FoldPage from "@/components/FoldPage";
import InjuryPage from "@/components/InjuryPage";
import JsonLd from "@/components/JsonLd";
import { imageSrc } from "@/lib/images";
import { injuryPageProps } from "@/lib/injury-page";
import { injuriesMeta, pageMetadata } from "@/lib/page-meta";
import { readSiteData } from "@/lib/site-data";
import { injuriesJsonLd } from "@/lib/structured-data";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata(injuriesMeta(readSiteData()));
}

/** /injuries/: the full injury report, built from the site data at build time. */
export default function InjuriesRoute() {
  const data = readSiteData();
  return (
    <>
      <FoldPage
        kind="injuries"
        className="stack"
        backlink={
          <a className="backlink" href={localPath("/")}>
            {t("nav.back")}
          </a>
        }
      >
        <InjuryPage {...injuryPageProps(data, (file) => imageSrc(file))} />
      </FoldPage>
      <JsonLd data={injuriesJsonLd(data)} />
    </>
  );
}
