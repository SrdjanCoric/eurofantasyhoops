import { SUPPORT_URL } from "@/lib/social";
import { t, textParts } from "@/lib/text";
import TextParts from "./TextParts";

/**
 * One quiet line after useful content: "Did this help your team? Support the site." Plain text on
 * the page, no card or icon. Shown on the injuries page and the round preview only, once on each.
 */
export default function SupportLine() {
  const link = (
    <a className="support-link" href={SUPPORT_URL} target="_blank" rel="noopener">
      {t("site.support")}
    </a>
  );
  return (
    <p className="support-line">
      <TextParts parts={textParts("site.supportLine", { link })} />
    </p>
  );
}
