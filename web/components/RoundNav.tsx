import ArrowText from "@/components/ArrowText";
import type { RoundNav as Links } from "@/lib/round-pages";
import { t } from "@/lib/text";

/** "← Round n−1" and "Round n+1 →" under a round page's heading; nothing when neither exists. */
export default function RoundNav({ prev, next }: Links) {
  if (prev === null && next === null) return null;
  return (
    <nav className="roundnav" aria-label={t("roundNav.label")}>
      {prev && (
        <a className="backlink" href={prev.href}>
          <ArrowText text={t("roundNav.prev", { round: prev.round })} />
        </a>
      )}
      {next && (
        <a className="backlink fwd" href={next.href}>
          <ArrowText text={t("roundNav.next", { round: next.round })} />
        </a>
      )}
    </nav>
  );
}
