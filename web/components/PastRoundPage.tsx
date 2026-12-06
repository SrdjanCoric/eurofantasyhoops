import { Fragment } from "react";
import ClubCrest from "@/components/ClubCrest";
import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import RoundNav from "@/components/RoundNav";
import { NO_WINNER, NOT_PLAYED, noPrices, type PastRoundPageProps, type ResultGame } from "@/lib/past-round-page";

function ResultRow({ game }: { game: ResultGame }) {
  return (
    <a className="gm" href={`/match/${game.id}/`}>
      <span className="side">
        <ClubCrest abbreviation={game.home.abbr} src={game.home.crest} size="md" />
        <span className="nm">{game.home.name}</span>
      </span>
      <span className="mid">
        {game.score ? <b className="score">{`${game.score[0]}–${game.score[1]}`}</b> : <span>{NOT_PLAYED}</span>}
        {game.score && <small>Final</small>}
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
        <div className="eyebrow">EuroLeague · Results</div>
        <h1 className="h1">{`Round ${round} results`}</h1>
        <RoundNav {...nav} />
      </section>
      <CollapsibleSection {...section("rd-results", "Results", summaries.results)} className="card pv-games">
        <div className="list gap">
          {games.map((g) => (
            <ResultRow key={g.id} game={g} />
          ))}
        </div>
      </CollapsibleSection>
      <CollapsibleSection {...section("rd-top", "Top fantasy scorers", summaries.top)} className="card rd-top">
        <div className="list">
          {topScorers.map((p, i) => (
            <a key={p.href} className="lr" href={p.href}>
              <span className="rk">{i + 1}</span>
              <PlayerPhoto name={p.name} src={p.photo} />
              <span className="txt">
                <span className="nm">{p.name}</span>
                <span className="mt">{p.club}</span>
              </span>
              <span className="val">
                <b>{p.fantasyPoints}</b> fantasy pts · {p.pir} PIR
              </span>
            </a>
          ))}
        </div>
      </CollapsibleSection>
      <CollapsibleSection {...section("rd-awards", "Round awards", summaries.awards)} className="card rd-awards">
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
        <p className="foot">The meanings are our reading of the box scores, not official rules.</p>
      </CollapsibleSection>
      <CollapsibleSection {...section("rd-value", "Fantasy points per credit", summaries.value)} className="card rd-value">
        {value === null ? (
          <p className="empty-line">{noPrices(round)}</p>
        ) : (
          <div className="list">
            {value.map((p, i) => (
              <a key={p.href} className="lr" href={p.href}>
                <span className="rk">{i + 1}</span>
                <PlayerPhoto name={p.name} src={p.photo} />
                <span className="txt">
                  <span className="nm">{p.name}</span>
                  <span className="mt">{p.club}</span>
                </span>
                <span className="val mt">{p.credits} cr</span>
                <span className="valnum">{p.ratio}</span>
              </a>
            ))}
          </div>
        )}
        <p className="foot">Fantasy points in the round for each credit of his price at its start; players with 15 or more minutes.</p>
      </CollapsibleSection>
    </>
  );
}
