"use client";

import ArrowText from "@/components/ArrowText";
import { useRef, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import InjuryNote from "@/components/InjuryNote";
import PlayerPhoto from "@/components/PlayerPhoto";
import { useScrollEdges } from "@/components/ScrollFade";
import { usePhone } from "@/lib/fold";
import { NOBODY_LISTED, STATUSES, type InjuryCardProps, type InjuryOption } from "@/lib/injury-card";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

const PILL = new Map(STATUSES.map((s) => [s.key, s]));

/** "Doubtful (5)" without its count, for a box too narrow to show it. */
const withoutCount = (label: string) => label.replace(/ \(\d+\)$/, "");

/** `bare` leaves the counts out of the option labels. */
function Picker({ label, options, value, onChange, bare = false }: { label: string; options: InjuryOption[]; value: string; onChange: (v: string) => void; bare?: boolean }) {
  return (
    <select className="sel" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {bare ? withoutCount(o.label) : o.label}
        </option>
      ))}
    </select>
  );
}

/**
 * The dashboard's "Injury report" card: every listed player, a count, and status and club
 * pickers that filter in the browser. A collapsible section on a phone.
 */
export default function InjuryCard({ rows, statusOptions, clubOptions, summary }: InjuryCardProps) {
  const phone = usePhone();
  const [status, setStatus] = useState("");
  const [club, setClub] = useState("");
  const list = useRef<HTMLDivElement>(null);
  useScrollEdges(list);
  const shown = rows.filter((r) => (!status || r.status === status) && (!club || r.club === club));

  const choose = (set: (v: string) => void) => (v: string) => {
    set(v);
    if (list.current) list.current.scrollTop = 0;
  };

  return (
    <CollapsibleSection
      id="inj-card"
      starts="open"
      summary={summary}
      title={t("injury.title")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cnt">{shown.length}</span>}
      className="card s3 fillcard inj-card"
    >
      <div className="filters injsel">
        {/* On a phone the half-width box cuts "All statuses (121)"; the counts are left out there. */}
        <Picker label={t("injury.status")} options={statusOptions} value={status} onChange={choose(setStatus)} bare={phone} />
        <Picker label={t("injury.club")} options={clubOptions} value={club} onChange={choose(setClub)} />
      </div>
      <div className="list scroll fill" ref={list}>
        {shown.map((r) => {
          const pill = PILL.get(r.status)!;
          return (
            <div key={r.code} className="lr inj-row" data-code={r.code}>
              <PlayerPhoto name={r.name} src={r.photo} size="lg" />
              <div className="inj-who">
                <div className="inj-name">
                  {r.name}
                  {r.position && (
                    <>
                      {" "}
                      <span className="mt">{r.position}</span>
                    </>
                  )}
                </div>
                <div className="inj-note small muted">
                  <InjuryNote sentences={r.note} />
                </div>
                <span className={`pill ${pill.style}`}>{pill.label}</span>
              </div>
              <ClubCrest abbreviation={r.club} src={r.crest} />
            </div>
          );
        })}
        {shown.length === 0 && <p className="empty">{rows.length === 0 ? NOBODY_LISTED : t("injury.noMatch")}</p>}
      </div>
      <p className="inj-more">
        <a className="backlink" href={localPath("/injuries/")}>
          <ArrowText text={t("injury.full")} />
        </a>
      </p>
    </CollapsibleSection>
  );
}
