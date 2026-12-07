"use client";

import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import Hint from "@/components/Hint";
import { useTipoffZone } from "@/components/TipoffTime";
import type { ClubPageProps, UpcomingRow } from "@/lib/club-page";
import { CET_ZONE, centralEuropeanName, formatClock, formatDate } from "@/lib/fixtures";
import { SHOW_PREDICTIONS } from "@/lib/predictions";
import { AS_WRITTEN, t, textParts } from "@/lib/text";
import { clubInSentence } from "@/lib/club-in-sentence";
import TextParts from "@/components/TextParts";
import { localPath } from "@/lib/language";

const matchHref = (id: string) => localPath(`/match/${id}/`);

/** "10 Dec 19:00"; the date only when the hour is not confirmed; "TBC" with no date. */
function tipoff(row: UpcomingRow, zone: string | undefined): string {
  if (row.date === null) return t("club.tbc");
  const day = formatDate(row.date, zone);
  return row.hourConfirmed ? t("changes.when", { day, time: formatClock(row.date, zone) }) : day;
}

function zoneLabel(rows: UpcomingRow[], zone: string | undefined): string {
  if (zone !== CET_ZONE) return t("club.timesLocal");
  const first = rows.find((r) => r.date !== null)?.date;
  return t("club.timesAre", { zone: first ? centralEuropeanName(first) : "CET" });
}

function upcomingSummary(rows: UpcomingRow[], zone: string | undefined): string {
  const next = rows[0];
  if (!next) return t("club.noGamesLeft");
  return t(next.away ? "club.nextAway" : "club.nextHome", { club: clubInSentence(next.opponent.name), time: tipoff(next, zone) });
}

function Upcoming({ rows }: { rows: UpcomingRow[] }) {
  const zone = useTipoffZone();
  return (
    <CollapsibleSection
      id="cl-upcoming"
      starts="open"
      summary={upcomingSummary(rows, zone)}
      title={t("club.upcoming")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{zoneLabel(rows, zone)}</span>}
      className="card tall up"
    >
      {rows.length === 0 ? (
        <p className="empty-line">{t("club.noGamesLeftSentence")}</p>
      ) : (
        <div className="list">
          {rows.map((r) => (
            <a className="lr" href={matchHref(r.id)} key={r.id}>
              <ClubCrest abbreviation={r.opponent.abbreviation} src={r.opponent.crest} size="md" />
              <span className="who2">
                <span className="nm">{r.away ? t("roundPreview.atSign", { club: r.opponent.name }) : r.opponent.name}</span>
                <span className="mt">
                  {r.arena === null ? (
                    t("round.short", { round: r.round })
                  ) : (
                    <TextParts parts={textParts("club.roundAt", { round: r.round, arena: <span {...{ [AS_WRITTEN]: "" }}>{r.arena}</span> })} />
                  )}
                </span>
              </span>
              <span className="val">{tipoff(r, zone)}</span>
              {SHOW_PREDICTIONS && r.level !== null && <span className={`fdr f${r.level}`}>{r.level}</span>}
            </a>
          ))}
        </div>
      )}
      {SHOW_PREDICTIONS && (
        <div className="legend cl-legend">
          {t("roundPreview.legendLevel")}
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className={`fdr round f${n}`}>
              {n}
            </span>
          ))}
          <span>{t("roundPreview.legendScale")}</span>
        </div>
      )}
    </CollapsibleSection>
  );
}

function Form({ bars, summary }: ClubPageProps["form"]) {
  return (
    <CollapsibleSection
      id="cl-form"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("club.form")} <span className="r">{t("club.lastN", { count: 10 })}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      className="card"
    >
      {bars.length === 0 ? (
        <p className="empty-line">{t("club.noGamesSentence")}</p>
      ) : (
        <div className="fbars">
          {bars.map((b) => (
            <a key={b.id} className={b.win ? "fb w" : "fb"} href={matchHref(b.id)} title={b.title}>
              <span>
                {b.own}
                <br />
                {b.theirs}
              </span>
              <i />
              <span className="rd">{t(b.away ? "club.formRoundAway" : "round.short", { round: b.round })}</span>
              <ClubCrest abbreviation={b.opponent.abbreviation} src={b.opponent.crest} size="sm" />
            </a>
          ))}
        </div>
      )}
      <div className="legend cl-legend">
        <span>
          <i className="win" />
          {t("club.win")}
        </span>
        <span>
          <i className="loss" />
          {t("club.loss")}
        </span>
        <span>{t("club.awayKey")}</span>
      </div>
    </CollapsibleSection>
  );
}

function Leaders({ rows, summary, minimum }: ClubPageProps["leaders"]) {
  return (
    <CollapsibleSection
      id="cl-leaders"
      starts="closed"
      summary={summary}
      title={t("club.leaders")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{minimum}</span>}
      className="card"
    >
      <div className="list gap leaders">
        {rows.map((r) => {
          if (r.players.length === 0) {
            return (
              <div className="lr sunk" key={r.label}>
                <span className="nm">
                  <span className="k">{r.label}</span> · {r.value}
                </span>
              </div>
            );
          }
          const value = (
            <span className="val">
              <span className="pirchip">{r.value}</span>
            </span>
          );
          if (r.players.length === 1) {
            const [player] = r.players;
            return (
              <a className="lr sunk" href={player.href} key={r.label}>
                <span className="nm">
                  <span className="k">{r.label}</span> · {player.name}
                </span>
                {value}
              </a>
            );
          }
          // Players exactly level all lead: one row, each name its own link.
          return (
            <div className="lr sunk" key={r.label}>
              <span className="nm">
                <span className="k">{r.label}</span> ·{" "}
                {r.players.map((p, i) => (
                  <span key={p.href}>
                    {i > 0 && " / "}
                    <a href={p.href}>{p.name}</a>
                  </span>
                ))}
              </span>
              {value}
            </div>
          );
        })}
      </div>
    </CollapsibleSection>
  );
}

function Ratings({ tiles, summary }: ClubPageProps["ratings"]) {
  return (
    <CollapsibleSection
      id="cl-ratings"
      starts="closed"
      summary={summary}
      title={t("club.teamRatings")}
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("club.rankInLeague")}</span>}
      className="card wide"
    >
      <div className="tiles c4">
        {tiles.map((tile) => (
          <div className="tile" key={tile.label}>
            <b className="acc">{tile.value}</b>
            <span>
              <Hint text={tile.title}>{tile.label}</Hint>
            </span>
          </div>
        ))}
      </div>
      <p className="foot">{t("club.ratingsFoot")}</p>
    </CollapsibleSection>
  );
}

function TeamPir({ tiles, summary }: ClubPageProps["teamPir"]) {
  return (
    <CollapsibleSection
      id="cl-pir"
      starts="closed"
      summary={summary}
      title={
        <>
          {t("club.teamPir")} <span className="r">{t("club.perGame")}</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("club.rankAmongClubs")}</span>}
      className="card full"
    >
      <div className="tiles c5">
        {tiles.map((tile) => (
          <div className="tile" key={tile.label}>
            <b className="acc">{tile.value}</b>
            <span>{tile.label}</span>
          </div>
        ))}
      </div>
      <p className="foot">{t("club.pirFoot")}</p>
    </CollapsibleSection>
  );
}

/** The Overview tab's grid: Upcoming games tall on the left, Form and Club leaders beside it, Team ratings under those two, Team PIR full width below. */
export default function ClubOverview({
  upcoming,
  form,
  leaders,
  ratings,
  teamPir,
}: Pick<ClubPageProps, "upcoming" | "form" | "leaders" | "ratings" | "teamPir">) {
  return (
    <div className="ovgrid">
      <Upcoming rows={upcoming} />
      <Form {...form} />
      <Leaders {...leaders} />
      <Ratings {...ratings} />
      <TeamPir {...teamPir} />
    </div>
  );
}
