import { Fragment } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import RoundNav from "@/components/RoundNav";
import { NO_WINNER, NOT_PLAYED, noPrices, type PastRoundPageProps, type ResultGame } from "@/lib/past-round-page";
import { t, textParts } from "@/lib/text";
import TextParts from "@/components/TextParts";
import { localPath } from "@/lib/language";

function ResultRow({ game }: { game: ResultGame }) {
  return (
    <a className="gm" href={localPath(`/match/${game.id}/`)}>
      <span className="side">
        <ClubCrest abbreviation={game.home.abbr} src={game.home.crest} size="md" />
        <span className="nm">{game.home.name}</span>
      </span>
      <span className="mid">
        {game.score ? <b className="score">{`${game.score[0]}–${game.score[1]}`}</b> : <span>{NOT_PLAYED}</span>}
        {game.score && <small>{t("pastRound.final")}</small>}
      </span>
      <span className="side r">
        <span className="nm">{game.away.name}</span>
        <ClubCrest abbreviation={game.away.abbr} src={game.away.crest} size="md" />
      </span>
    </a>
  );
}

const section = (id: string, title: string, summary: string) => ({
  id,
  title,
  summary,
  starts: "open" as const,
  titleClassName: "ct",
  headClassName: "ch",
});

/** A finished round's page: results, top fantasy scorers, round awards and fantasy points per credit. */
export default function PastRoundPage({ round, nav, games, topScorers, awards, value, summaries }: PastRoundPageProps) {
  return (
    <>
      <section className="card pv-title">
        <div className="eyebrow">{t("pastRound.eyebrow")}</div>
        <h1 className="h1">{t("pastRound.title", { round })}</h1>
        <RoundNav {...nav} />
      </section>
      <CollapsibleSection {...section("rd-results", t("pastRound.results"), summaries.results)} className="card pv-games">
        <div className="list gap">
          {games.map((g) => (
            <ResultRow key={g.id} game={g} />
          ))}
        </div>
      </CollapsibleSection>
      <CollapsibleSection {...section("rd-top", t("pastRound.top"), summaries.top)} className="card rd-top">
        <div className="list">
          {topScorers.map((p) => (
            <a key={p.href} className="lr" href={p.href}>
              <span className="rk">{p.rank}</span>
              <PlayerPhoto name={p.name} src={p.photo} />
              <span className="txt">
                <span className="nm">{p.name}</span>
                <span className="mt">{p.club}</span>
              </span>
              <span className="val">
                <TextParts parts={textParts("pastRound.scorer", { points: <b>{p.fantasyPoints}</b>, pir: p.pir })} />
              </span>
            </a>
          ))}
        </div>
      </CollapsibleSection>
      <CollapsibleSection {...section("rd-awards", t("awards.title"), summaries.awards)} className="card rd-awards">
        <div className="list">
          {awards.map((a) => (
            <div key={a.name} className="award">
              <span className="aw-name">
                {a.name}
                <small>{a.meaning}</small>
              </span>
              <span className="aw-win">
                {a.winners.length === 0
                  ? NO_WINNER
                  : a.winners.map((w, i) => (
                      <Fragment key={w.href}>
                        {i > 0 && ", "}
                        <a href={w.href}>{w.name}</a>
                      </Fragment>
                    ))}
              </span>
              {a.value !== null && <span className="chipv">{a.value}</span>}
            </div>
          ))}
        </div>
        <p className="foot">{t("pastRound.awardsFoot")}</p>
      </CollapsibleSection>
      <CollapsibleSection {...section("rd-value", t("stat.fantasyPerCredit"), summaries.value)} className="card rd-value">
        {value === null ? (
          <p className="empty-line">{noPrices(round)}</p>
        ) : (
          <div className="list">
            {value.map((p) => (
              <a key={p.href} className="lr" href={p.href}>
                <span className="rk">{p.rank}</span>
                <PlayerPhoto name={p.name} src={p.photo} />
                <span className="txt">
                  <span className="nm">{p.name}</span>
                  <span className="mt">{p.club}</span>
                </span>
                <span className="val mt">{t("roundPreview.credits", { credits: p.credits })}</span>
                <span className="valnum">{p.ratio}</span>
              </a>
            ))}
          </div>
        )}
        <p className="foot">{t("pastRound.valueFoot", { minutes: 15 })}</p>
      </CollapsibleSection>
    </>
  );
}
