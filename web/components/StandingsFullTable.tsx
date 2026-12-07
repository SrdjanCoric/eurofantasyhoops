"use client";

import { useEffect, useRef, useState } from "react";
import ClubCrest from "@/components/ClubCrest";
import FormSquares from "@/components/FormSquares";
import Hint from "@/components/Hint";
import { oneDecimal } from "@/lib/fixtures";
import type { OverallRow } from "@/lib/site-data";
import {
  diffText,
  pctText,
  countText,
  recordText,
  sortRows,
  streakText,
  zoneClass,
  type CardRow,
  type FullColumn,
} from "@/lib/standings";
import { t } from "@/lib/text";

const COLUMNS: { key: FullColumn; label: string; title?: string }[] = [
  { key: "team", label: t("standings.team") },
  { key: "w", label: t("standings.w") },
  { key: "l", label: t("standings.l") },
  { key: "pct", label: t("standings.pct") },
  { key: "home", label: t("standings.homeCol") },
  { key: "away", label: t("standings.awayCol") },
  { key: "pf", label: t("standings.pf"), title: t("standings.pfTitle") },
  { key: "pa", label: t("standings.pa"), title: t("standings.paTitle") },
  { key: "diff", label: t("standings.diff"), title: t("standings.diffTitle") },
  { key: "streak", label: t("standings.streak") },
  { key: "form", label: t("standings.form") },
];

type Sort = { column: FullColumn; direction: "descending" | "ascending" } | null;

function diffClass(diff: number | null) {
  if (diff === null || diff === 0) return undefined;
  return diff > 0 ? "up-t" : "dn-t";
}

/**
 * The "Full table" pop-up: every overall number for every club, sortable by any column. It is in
 * the built page, closed; it closes with its Close button, the Escape key or a click outside it.
 */
export default function StandingsFullTable({
  rows,
  afterRound,
  open,
  onClose,
}: {
  rows: CardRow<OverallRow>[];
  afterRound: number | null;
  open: boolean;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sort, setSort] = useState<Sort>(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      if (typeof d.showModal === "function") d.showModal();
      else d.setAttribute("open", "");
    } else if (!open && d.open) {
      if (typeof d.close === "function") d.close();
      else d.removeAttribute("open");
    }
  }, [open]);

  // Browsers close a modal dialog on Escape themselves; this also covers one opened without showModal.
  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const press = (column: FullColumn) =>
    setSort((s) => ({
      column,
      direction: s?.column === column && s.direction === "descending" ? "ascending" : "descending",
    }));
  const shown = sort ? sortRows(rows, sort.column, sort.direction) : rows;

  return (
    <dialog
      className="modal"
      ref={dialog}
      aria-labelledby="ft-title"
      onClose={onClose}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className="ch tight">
        <h2 className="ct" id="ft-title">
          {t("standings.fullTable")}
          {afterRound !== null && (
            <>
              {" "}
              <span className="r">{t("standings.afterRound", { round: afterRound })}</span>
            </>
          )}
        </h2>
        <button className="btn sm ghost" type="button" onClick={onClose}>
          {t("standings.close")}
        </button>
      </div>
      <div className="tw scroll ftw">
        <table className="dt plain compact">
          <thead>
            <tr>
              {COLUMNS.map(({ key, label, title }) => (
                <th
                  key={key}
                  aria-sort={sort?.column === key ? sort.direction : undefined}
                  onClick={() => press(key)}
                >
                  <Hint text={title} sortable>
                    {label}
                  </Hint>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.club} className={zoneClass(r.position)}>
                <td>
                  <span className="who">
                    <span className="rk">{r.position}</span>
                    <ClubCrest abbreviation={r.team.abbr} src={r.team.crest} />
                    {r.team.name}
                  </span>
                </td>
                <td>{countText(r.wins)}</td>
                <td>{countText(r.losses)}</td>
                <td>
                  <b>{pctText(r.pct)}</b>
                </td>
                <td>{recordText(r.home_record)}</td>
                <td>{recordText(r.away_record)}</td>
                <td>{oneDecimal(r.points_for_avg)}</td>
                <td>{oneDecimal(r.points_against_avg)}</td>
                <td>
                  <span className={diffClass(r.diff_avg)}>{diffText(r.diff_avg)}</span>
                </td>
                <td>{streakText(r.streak)}</td>
                <td>
                  <FormSquares results={r.form} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </dialog>
  );
}
