"use client";

import ArrowText from "@/components/ArrowText";
import { useEffect, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import { AccessTag, MemberLock, type Backdrop, type LockProps } from "@/components/LockedBlock";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import { timeAgo } from "@/lib/injury-page";
import { NO_ABSENCES, NO_PICKS, type AbsenceClub, type Pick, type PickList } from "@/lib/round-preview-cards";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

function PickRow({ pick }: { pick: Pick }) {
  const value = (
    <span className="pv">
      <b className={pick.tone === null ? undefined : pick.tone === "up" ? "up-t" : "dn-t"}>{pick.value}</b>
      <small>{pick.caption}</small>
    </span>
  );
  return (
    <a className="lr sunk pk" href={pick.href}>
      <ClubCrest abbreviation={pick.club.abbr} src={pick.club.crest} />
      <span className="who2">
        <span className="nm">{pick.name}</span>
        <span className="mt">{pick.meta}</span>
      </span>
      {pick.level !== null && (
        <span className="pk-level">
          <span className={`fdr round f${pick.level}`}>{pick.level}</span>
        </span>
      )}
      {value}
    </a>
  );
}

const PICKS_BACKDROP: Backdrop = { headings: [t("roundPreview.picks.difficulty"), t("roundPreview.picks.defence"), t("roundPreview.picks.value")] };

/**
 * The card "For players": three pick lists side by side, each a collapsible section on a phone.
 * Without `lock` (accounts off) it is open to everyone: `lists` are drawn in the built page, and null
 * means there are no picks. With `lock` its lists come only from `lists` handed to it in the browser;
 * without them `view` says what shows.
 */
export function PicksCard({ lock, lists, view = SIGNED_OUT_VIEW }: { lock?: LockProps; lists: PickList[] | null; view?: MemberView }) {
  const none = <p className="pk-none">{NO_PICKS}</p>;
  return (
    <section className="card" data-access={lock?.access.level}>
      <div className="ch">
        <h2 className="ct">{t("roundPreview.forPlayers")}</h2>
        {lock && <AccessTag level={lock.access.level} />}
      </div>
      {lists ? <PickLists lists={lists} /> : lock ? <MemberLock {...lock} backdrop={PICKS_BACKDROP} view={view} empty={none} /> : none}
    </section>
  );
}

function PickLists({ lists }: { lists: PickList[] }) {
  return (
    <div className="picks">
      {lists.map((list) => (
        <CollapsibleSection key={list.id} id={list.id} as="div" starts="closed" summary={list.summary} title={list.title} titleLevel={3}>
          <p>{list.about}</p>
          {list.picks.length === 0 ? (
            <p className="pk-none">{NO_PICKS}</p>
          ) : (
            <div className="list gap">
              {list.picks.map((p) => (
                <PickRow key={p.code} pick={p} />
              ))}
            </div>
          )}
        </CollapsibleSection>
      ))}
    </div>
  );
}

/** "Updated … ago", worked out after load so a page built hours ago does not claim to be fresh. */
function useUpdated(iso: string | null): string | null {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => setText(iso === null ? null : timeAgo(iso, Date.now())), [iso]);
  return text;
}

/** The card "Absences": one small card per club of the round with its listed players. */
export function AbsencesCard({ clubs, summary, updatedAt }: { clubs: AbsenceClub[]; summary: string; updatedAt: string | null }) {
  const updated = useUpdated(updatedAt);
  return (
    <CollapsibleSection
      id="pv-absences"
      starts="closed"
      summary={summary}
      title={t("roundPreview.absences")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={
        <a className="backlink" href={localPath("/injuries/")}>
          <ArrowText text={t("roundPreview.fullReport")} />
        </a>
      }
      className="card pv-absences"
    >
      <div className="absgrid">
        {clubs.map((c) => (
          <CollapsibleSection
            key={c.club.code}
            id={`pv-abs-${c.club.code.toLowerCase()}`}
            as="div"
            starts="closed"
            summary={c.summary}
            titleLevel={3}
            title={
              <a href={localPath(`/club/${c.club.code.toLowerCase()}/`)}>
                <ClubCrest abbreviation={c.club.abbr} src={c.club.crest} />
                {c.club.name}
              </a>
            }
            className="abscard"
          >
            {c.players.length === 0 ? (
              <p className="ab-none">{NO_ABSENCES}</p>
            ) : (
              c.players.map((p) => (
                <div className="ab" key={p.code}>
                  <a href={p.href}>{p.name}</a>
                  <span className={`stt ${p.style}`}>{p.status}</span>
                  <span className="mt">{p.applies}</span>
                </div>
              ))
            )}
          </CollapsibleSection>
        ))}
      </div>
      {updated && <p className="foot">{t("injuries.updated", { ago: updated })}</p>}
    </CollapsibleSection>
  );
}
