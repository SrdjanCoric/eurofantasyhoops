"use client";

import { useState, type ReactNode } from "react";
import { LockTag, MemberLock, NO_DATA, type Backdrop, type LockProps } from "@/components/LockedBlock";
import NameWords from "@/components/NameWords";
import PlayerPhoto from "@/components/PlayerPhoto";
import type { LockLevel } from "@/lib/access";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import { NO_SHARED_MINUTES, PICK_PROMPT, pickedLine, type TeammatesProps } from "@/lib/teammates";
import { t } from "@/lib/text";

const TONE = { up: "up-t", down: "dn-t" } as const;
const HEADS = [t("club.col.min"), "PTS", "REB", "AST", "PIR"];

const BACKDROP: Backdrop = { headings: [t("mates.col.mate"), ...HEADS, ...HEADS, t("mates.col.change")] };

/**
 * The player page's "With and without teammates" card: his numbers per 40 minutes with and without
 * each teammate, and the "When injured" picker that marks a teammate's row. Never folded. Without
 * `lock` (accounts off) it is open to everyone: `data` is drawn in the built page, and null means the
 * export has no on/off file for him. With `lock` it is a locked block: its numbers come only from
 * `data` handed to it in the browser, and without them `view` says what shows. With `surname`, a
 * player without data gets the "not enough shared minutes" line.
 */
export default function PlayerTeammates({
  lock,
  data,
  view = SIGNED_OUT_VIEW,
  surname,
}: {
  lock?: LockProps;
  data: TeammatesProps | null;
  view?: MemberView;
  surname?: string;
}) {
  const level = lock?.access.level;
  const title = (
    <h2 className="ct">
      {t("mates.title")} <span className="r">{t("mates.sub")}</span>
      <LockTag lock={lock} />
    </h2>
  );
  if (!data) {
    const empty = surname ? <p className="empty-line">{NO_SHARED_MINUTES}</p> : undefined;
    return (
      <section className="card pl-teammates" data-access={level}>
        <div className="ch">{title}</div>
        {lock ? <MemberLock {...lock} backdrop={BACKDROP} view={view} empty={empty} /> : (empty ?? <p className="empty-line">{NO_DATA}</p>)}
      </section>
    );
  }
  return <TeammatesBody title={title} level={level} {...data} />;
}

function TeammatesBody({
  title,
  level,
  countLine,
  rows,
  options,
  footnote,
}: TeammatesProps & { title: ReactNode; level: LockLevel | undefined }) {
  const [picked, setPicked] = useState("");
  const option = options.find((o) => o.code === picked) ?? null;
  return (
    <section className="card pl-teammates" data-access={level}>
      <div className="ch">
        {title}
        <label className="lab wo-pick">
          {t("mates.whenInjured")}
          <select className="sel" value={picked} onChange={(e) => setPicked(e.target.value)}>
            <option value="">{PICK_PROMPT}</option>
            {options.map((o) => (
              <option key={o.code} value={o.code}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="inline-meta">{countLine}</p>
      <p className="inline-meta wo-note" aria-live="polite">
        {option && (
          <>
            <b>{option.name}</b> {pickedLine(option)}
          </>
        )}
      </p>
      {rows.length === 0 ? (
        <p className="empty-line">{NO_SHARED_MINUTES}</p>
      ) : (
        <div className="tw">
          <table className="dt plain" data-nosort="">
            <thead>
              <tr>
                <td className="grp" />
                <td className="grp" colSpan={5}>
                  {t("mates.together")}
                </td>
                <td className="grp split" colSpan={5}>
                  {t("mates.without")}
                </td>
                <td className="grp" />
              </tr>
              <tr>
                <th>{t("mates.col.mate")}</th>
                {HEADS.map((h) => (
                  <th key={`t-${h}`}>{h}</th>
                ))}
                {HEADS.map((h, i) => (
                  <th key={`w-${h}`} className={i === 0 ? "split" : undefined}>
                    {h}
                  </th>
                ))}
                <th>{t("mates.col.change")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code} className={r.code === picked ? "pick" : undefined}>
                  <td>
                    <span className="who">
                      <PlayerPhoto name={r.name} src={r.photo} />
                      <a href={r.href}>
                        <NameWords name={r.name} />
                      </a>
                    </span>
                  </td>
                  {r.together.map((v, i) => (
                    <td key={`t-${i}`}>{v}</td>
                  ))}
                  {r.without.map((v, i) => (
                    <td key={`w-${i}`} className={i === 0 ? "split" : undefined}>
                      {v}
                    </td>
                  ))}
                  <td>
                    <b className={r.change.tone ? TONE[r.change.tone] : undefined}>{r.change.text}</b>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="foot">{footnote}</p>
    </section>
  );
}
