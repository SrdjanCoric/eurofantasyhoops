"use client";

import ArrowText from "@/components/ArrowText";
import { useSyncExternalStore } from "react";
import CollapsibleSection from "@/components/CollapsibleSection";
import type { AbsenceHalf, MatchClub, MatchOverviewProps, OutlookHalf } from "@/lib/match-page";
import { updatedText } from "@/lib/match-page";
import ClubCrest from "./ClubCrest";
import MatchBoxScore from "./MatchBoxScore";
import MatchFinalScore from "./MatchFinalScore";
import { useTipoffZone } from "./TipoffTime";
import { t } from "@/lib/text";
import { localPath } from "@/lib/language";

function ClubTitle({ club }: { club: MatchClub }) {
  return (
    <h3>
      <ClubCrest abbreviation={club.abbr} src={club.crest} />
      {club.name}
    </h3>
  );
}

function Outlook({ half }: { half: OutlookHalf }) {
  return (
    <div>
      <ClubTitle club={half.club} />
      <div className="wc">
        {half.level !== null && <span className={`fdr f${half.level}`}>{half.level}</span>}
        <span>
          <b>{half.winChance}</b>
          <span>{t("match.winChance")}</span>
        </span>
        <span>
          <b className="acc">{half.margin}</b>
          <span>{t("match.expectedMargin")}</span>
        </span>
      </div>
    </div>
  );
}

function Absences({ half }: { half: AbsenceHalf }) {
  return (
    <div>
      <ClubTitle club={half.club} />
      {half.rows === null ? (
        <p className="ab-none">{t("match.absences.later")}</p>
      ) : half.rows.length === 0 ? (
        <p className="ab-none">{t("match.absences.none")}</p>
      ) : (
        half.rows.map((r) => (
          <div className="ab" key={r.code}>
            <a href={r.href}>{r.name}</a>
            {r.position !== "" && <span className="mt">{r.position}</span>}
            <span className={`pill soft ${r.pill.style}`}>{r.pill.label}</span>
            <span className="mt">{r.applies}</span>
          </div>
        ))
      )}
    </div>
  );
}

const never = () => () => {};

/**
 * Whether the visitor's clock has reached `tipoff`. False in the built page and during hydration:
 * only the visitor's clock can tell, so the built page always shows the before view.
 */
function useStarted(tipoff: string | null): boolean {
  const at = tipoff === null ? null : Date.parse(tipoff);
  return useSyncExternalStore(never, () => at !== null && Date.now() >= at, () => false);
}

/** The first card before the game: "Before the game", or "Game in progress" from the tip-off on. */
function FirstCard({ started }: { started: boolean }) {
  // Both take the same id, so the visitor's open or closed choice carries over.
  return started ? (
    <CollapsibleSection id="mt-before" starts="open" summary={t("match.inProgress")} title={t("match.inProgress")} titleClassName="ct" headClassName="ch" className="card">
      <p className="small muted mt-note">
        {t("match.inProgressNote")}
      </p>
    </CollapsibleSection>
  ) : (
    <CollapsibleSection id="mt-before" starts="open" summary={t("match.notPlayed")} title={t("match.before")} titleClassName="ct" headClassName="ch" className="card">
      <p className="small muted mt-note">
        {t("match.beforeNote")}
      </p>
    </CollapsibleSection>
  );
}

/** The after view: the Final score card, then each club's box score (home first) and the footnote. */
function AfterView({ finalScore, boxScores }: Extract<MatchOverviewProps, { state: "final" }>) {
  return (
    <>
      <MatchFinalScore {...finalScore} />
      <MatchBoxScore card={boxScores.home} />
      <MatchBoxScore card={boxScores.away} />
      <p className="foot">{t("match.boxFoot")}</p>
    </>
  );
}

/** The Overview tab: the three cards before the game (the first one the in-progress note from the tip-off on; "Difficulty and win chance" only while predictions are shown, when `outlook` is given), or the after view once it is final. */
export default function MatchOverview(props: MatchOverviewProps) {
  const zone = useTipoffZone();
  const started = useStarted(props.state === "scheduled" ? props.tipoff : null);
  if (props.state === "final") return <AfterView {...props} />;
  const { outlook, absences, updatedAt } = props;
  const updated = updatedText(updatedAt, zone);
  return (
    <>
      <FirstCard started={started} />
      {outlook !== null && (
        <CollapsibleSection
          id="mt-difficulty"
          starts="open"
          summary={outlook.summary}
          title={t("match.outlook")}
          titleClassName="ct"
          headClassName="ch"
          headExtra={<span className="cs">{t("match.outlookHead")}</span>}
          className="card"
        >
          <div className="two">
            <Outlook half={outlook.home} />
            <Outlook half={outlook.away} />
          </div>
        </CollapsibleSection>
      )}
      <CollapsibleSection
        id="mt-absences"
        starts="closed"
        summary={absences.summary}
        title={t("roundPreview.absences")}
        titleClassName="ct"
        headClassName="ch"
        headExtra={
          <a className="backlink" href={localPath("/injuries/")}>
            <ArrowText text={t("roundPreview.fullReport")} />
          </a>
        }
        className="card"
      >
        <div className="two">
          <Absences half={absences.home} />
          <Absences half={absences.away} />
        </div>
        {updated !== null && <p className="foot">{t("injuries.updated", { ago: updated })}</p>}
      </CollapsibleSection>
    </>
  );
}
