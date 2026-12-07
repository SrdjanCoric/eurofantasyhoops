import type { Metadata } from "next";
import { SITE_LANG } from "@/lib/language";
import TextParts from "@/components/TextParts";
import { longDateText } from "@/lib/format-language";
import { pageMetadata, PRIVACY } from "@/lib/page-meta";
import { t, textParts } from "@/lib/text";

export const metadata: Metadata = pageMetadata(PRIVACY);

const CONTACT = "privacy@eurofantasyhoops.com";
const CHANGED = "2026-12-05";

/**
 * /privacy/: what the site keeps and who else is involved, for the site as it runs with accounts
 * switched off: no sign-in, nothing collected, three choices kept in the visitor's own browser. A
 * change to what is kept or who is involved updates this page and its "Last changed" date, which is
 * written by hand so a rebuild does not make the policy look new.
 */
export default function PrivacyRoute() {
  return (
    <main id="main" className="stack textpage">
      <div className="pagehead">
        <div className="eyebrow">{t("page.site")}</div>
        <h1 className="h1">{t("meta.privacy.title")}</h1>
        <p className="small muted">
          <TextParts parts={textParts("privacy.changed", { day: <time dateTime={CHANGED}>{longDateText(`${CHANGED}T12:00:00Z`, SITE_LANG, "UTC")}</time> })} />
        </p>
      </div>

      <section className="card">
        <h2 className="h2">{t("privacy.short")}</h2>
        <p>{t("privacy.short.ads")}</p>
        <p>{t("privacy.short.accounts")}</p>
        <p>{t("privacy.short.open")}</p>
      </section>

      <section className="card">
        <h2 className="h2">{t("privacy.browser")}</h2>
        <p>{t("privacy.browser.kept")}</p>
        <p>{t("privacy.browser.cookies")}</p>
      </section>

      <section className="card">
        <h2 className="h2">{t("privacy.others")}</h2>
        <p>
          <TextParts parts={textParts("privacy.others.host", { host: <b>Cloudflare</b> })} />
        </p>
      </section>

      <section className="card">
        <h2 className="h2">{t("privacy.keep")}</h2>
        <p>{t("privacy.keep.nothing")}</p>
        <p>{t("privacy.keep.browser")}</p>
      </section>

      <section className="card">
        <h2 className="h2">{t("privacy.remove")}</h2>
        <p>{t("privacy.remove.star")}</p>
        <p>{t("privacy.remove.all")}</p>
      </section>

      <section className="card">
        <h2 className="h2">{t("privacy.contact")}</h2>
        <p>
          <TextParts parts={textParts("privacy.contact.text", { email: <a href={`mailto:${CONTACT}`}>{CONTACT}</a> })} />
        </p>
      </section>
    </main>
  );
}
