"use client";

import { useEffect, useRef } from "react";
import ClubCrest from "@/components/ClubCrest";
import { useScrollEdges } from "@/components/ScrollFade";
import { useTipoffZone } from "@/components/TipoffTime";
import { formatClock } from "@/lib/fixtures";
import { MISSING } from "@/lib/format-language";
import { scheduleDays, type ScheduleRound } from "@/lib/standings";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

/**
 * The standings card's fixture list: a round picker and the chosen round's games under day
 * headings. Times follow the fixtures strip: Central European time in the built page, the
 * visitor's own zone once loaded.
 */
export default function StandingsSchedule({
  rounds,
  round,
  onRound,
  shown,
}: {
  rounds: ScheduleRound[];
  round: number | null;
  onRound: (round: number) => void;
  shown: boolean;
}) {
  const zone = useTipoffZone();
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useScrollEdges(box);
  const at = rounds.findIndex((r) => r.round === round);
  const step = (by: number) => {
    const next = rounds[Math.min(Math.max(at + by, 0), rounds.length - 1)];
    if (next) onRound(next.round);
  };

  // A hidden list has no size, so the chosen round is brought into view once the tab is shown.
  useEffect(() => {
    const box = list.current;
    const chosen = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!shown || !box || !chosen) return;
    box.scrollLeft = chosen.offsetLeft - box.offsetLeft - box.clientWidth / 2 + chosen.offsetWidth / 2;
  }, [shown, round]);

  const days = scheduleDays(rounds[at]?.games ?? [], zone);
  return (
    <div className="fill scroll st-sched" hidden={!shown} ref={box}>
      <div className="rpick">
        <button type="button" aria-label={t("standings.earlier")} onClick={() => step(-1)}>
          ‹
        </button>
        <div className="rs" ref={list}>
          {rounds.map((r) => (
            <button key={r.round} type="button" aria-pressed={r.round === round} onClick={() => onRound(r.round)}>
              {t("round.short", { round: r.round })}
            </button>
          ))}
        </div>
        <button type="button" aria-label={t("standings.later")} onClick={() => step(1)}>
          ›
        </button>
      </div>
      <div className="list">
        {days.map(({ day, games }) => [
          <div key={`d-${day}`} className="sday">
            {day}
          </div>,
          ...games.map((g) => (
            <a key={g.id} className="lr sgame" href={localPath(`/match/${g.id}/`)}>
              <ClubCrest abbreviation={g.home.abbr} src={g.home.crest} />
              <span className="nm">{g.home.abbr}</span>
              <span className="mid">
                {g.score ? <b>{`${g.score[0]}–${g.score[1]}`}</b> : g.date === null ? MISSING : formatClock(g.date, zone)}
              </span>
              <span className="nm r">{g.away.abbr}</span>
              <ClubCrest abbreviation={g.away.abbr} src={g.away.crest} />
            </a>
          )),
        ])}
      </div>
    </div>
  );
}
