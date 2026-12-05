"use client";

import { useState, type ReactNode } from "react";
import { AccessTag, MemberLock, type Backdrop, type LockProps } from "@/components/LockedBlock";
import PlayerPhoto from "@/components/PlayerPhoto";
import type { LockLevel } from "@/lib/access";
import { SIGNED_OUT_VIEW, type MemberView } from "@/lib/member-state";
import { PICK_PROMPT, emptyLine, pickedLine, type TeammatesProps } from "@/lib/teammates";

const TONE = { up: "up-t", down: "dn-t" } as const;
const HEADS = ["Min", "PTS", "REB", "AST", "PIR"];

const BACKDROP: Backdrop = { headings: ["Teammate", ...HEADS, ...HEADS, "PIR change"] };

/**
 * The player page's "With and without teammates" card: his numbers per 40 minutes with and without
 * each teammate, and the "When injured" picker that marks a teammate's row. Never folded. Its numbers
 * come only from `data` handed to it in the browser; without them `view` says what shows, and
 * `surname` words its "no data" line.
 */
export default function PlayerTeammates({
  lock,
  data,
  view = SIGNED_OUT_VIEW,
  surname,
}: {
  lock: LockProps;
  data: TeammatesProps | null;
  view?: MemberView;
  surname?: string;
}) {
  const title = (
    <h2 className="ct">
      With and without teammates <AccessTag level={lock.access.level} />
    </h2>
  );
  if (!data) {
    return (
      <section className="card pl-teammates" data-access={lock.access.level}>
        <div className="ch">{title}</div>
        <MemberLock {...lock} backdrop={BACKDROP} view={view} empty={surname && <p className="empty-line">{emptyLine(surname)}</p>} />
      </section>
    );
  }
  return <TeammatesBody title={title} level={lock.access.level} {...data} />;
}

function TeammatesBody({
  title,
  level,
  surname,
  countLine,
  rows,
  options,
  footnote,
}: TeammatesProps & { title: ReactNode; level: LockLevel }) {
  const [picked, setPicked] = useState("");
  const option = options.find((o) => o.code === picked) ?? null;
  return (
    <section className="card pl-teammates" data-access={level}>
      <div className="ch">
        {title}
        <label className="lab wo-pick">
          When injured:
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
            <b>{option.name}</b> {pickedLine(option, surname)}
          </>
        )}
      </p>
      {rows.length === 0 ? (
        <p className="empty-line">{emptyLine(surname)}</p>
      ) : (
        <div className="tw">
          <table className="dt plain" data-nosort="">
            <thead>
              <tr>
                <td className="grp" />
                <td className="grp" colSpan={5}>
                  On court together
                </td>
                <td className="grp split" colSpan={5}>
                  Without him
                </td>
                <td className="grp" />
              </tr>
              <tr>
                <th>Teammate</th>
                {HEADS.map((h) => (
                  <th key={`t-${h}`}>{h}</th>
                ))}
                {HEADS.map((h, i) => (
                  <th key={`w-${h}`} className={i === 0 ? "split" : undefined}>
                    {h}
                  </th>
                ))}
                <th>PIR change</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.code} className={r.code === picked ? "pick" : undefined}>
                  <td>
                    <span className="who">
                      <PlayerPhoto name={r.name} src={r.photo} />
                      <a href={r.href}>{r.name}</a>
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
