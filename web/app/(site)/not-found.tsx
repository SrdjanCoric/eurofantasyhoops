import type { Metadata } from "next";
import { NOT_FOUND_METADATA } from "@/lib/page-meta";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

export const metadata: Metadata = NOT_FOUND_METADATA;

const LINKS = [
  [t("nav.dashboard"), "/"],
  [t("nav.roundPreview"), "/round-preview/"],
  [t("injury.title"), "/injuries/"],
];

/** Any unknown address: written to 404.html at the top of the build, which the host serves with a 404 status. */
export default function NotFound() {
  return (
    <main id="main" className="stack">
      <section className="card">
        <h1 className="h1">{t("notFound.title")}</h1>
        <p>{t("notFound.text")}</p>
        <p>
          {LINKS.map(([label, href], i) => (
            <span key={href}>
              {i > 0 && " · "}
              <a href={localPath(href)}>{label}</a>
            </span>
          ))}
        </p>
      </section>
    </main>
  );
}
