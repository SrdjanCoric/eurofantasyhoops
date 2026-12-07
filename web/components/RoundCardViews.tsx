import CollapsibleSection from "@/components/CollapsibleSection";
import PlayerPhoto from "@/components/PlayerPhoto";
import { NO_ROUND, NO_SEASON_BEST, oneDecimal, type RoundCardsProps } from "@/lib/round-cards";
import { whole } from "@/lib/minus";
import { t } from "@/lib/text";

// A round number is shown only beside a pick: the cards have no round to name without one.
const roundTag = (round: number | null, style?: React.CSSProperties) =>
  round === null ? null : (
    <span className="r" style={style}>
      {t("round.short", { round })}
    </span>
  );

/** The dashboard's coloured "Player of the round" card, linked to his page. */
export function PlayerOfRoundCard({ round, playerOfRound: p }: RoundCardsProps) {
  const heading = (
    <h2 className="ct">
      {`${t("rounds.playerOfRound")} `}
      {p && roundTag(round, { color: "inherit" })}
    </h2>
  );
  if (!p) {
    return (
      <div className="hero">
        {heading}
        <p className="empty-line">{NO_ROUND}</p>
      </div>
    );
  }
  return (
    <a className="hero" href={p.href}>
      {heading}
      <div className="body">
        <PlayerPhoto name={p.name} src={p.photo} size="sq" />
        <div className="txt">
          <div className="nm cut">{p.name}</div>
          <div className="sub">{p.clubLine}</div>
        </div>
        <div className="big">
          {whole(p.pir)}
          <small>PIR</small>
        </div>
      </div>
    </a>
  );
}

/** The dashboard's "Highest PIR this season" card: PIR per game, linked to his page. */
export function SeasonBestCard({ seasonBest: p }: RoundCardsProps) {
  const head = (
    <div className="ch">
      <h2 className="ct">{t("rounds.seasonBest")}</h2>
      <span className="cs">{p ? t("rounds.perGameMin", { minimum: p.minimum }) : t("rounds.perGame")}</span>
    </div>
  );
  if (!p) {
    return (
      <div className="card season-best">
        {head}
        <p className="empty-line">{NO_SEASON_BEST}</p>
      </div>
    );
  }
  return (
    <a className="card season-best" href={p.href}>
      {head}
      <div className="pick">
        <PlayerPhoto name={p.name} src={p.photo} size="sq" />
        <div className="txt">
          <div className="h2 cut">{p.name}</div>
          <div className="small muted">{p.clubLine}</div>
        </div>
        <div className="bignum">
          {oneDecimal(p.pirAvg)}
          <small>PIR</small>
        </div>
      </div>
    </a>
  );
}

/** The dashboard's "Round in numbers" card: the surprise, then the top five. A collapsible section on a phone. */
export function RoundInNumbersCard({ round, top, surprise, summary }: RoundCardsProps) {
  const played = top.length > 0;
  return (
    <CollapsibleSection
      id="dash-round"
      starts="closed"
      summary={summary}
      title={
        <>
          {`${t("rounds.inNumbers")} `}
          {played && roundTag(round)}
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={<span className="cs">{t("rounds.topFive")}</span>}
      className="card s6"
    >
      {!played && <p className="empty-line">{NO_ROUND}</p>}
      {played && surprise && (
        <div className="pick surprise">
          <PlayerPhoto name={surprise.name} src={surprise.photo} size="sq" />
          <div className="txt">
            <div className="h2 cut">{surprise.name}</div>
            <div className="small muted">{t("rounds.surprise", { club: surprise.abbr })}</div>
            <div className="small up-t">{t("rounds.aboveAverage", { delta: oneDecimal(surprise.delta) })}</div>
            <div className="small muted surprise-min">{surprise.minimum}</div>
          </div>
          <div className="bignum">
            {whole(surprise.pir)}
            <small>PIR</small>
          </div>
        </div>
      )}
      {played && (
        <div className="list">
          {top.map((r) => (
            <a key={r.href} className="lr" href={r.href}>
              <span className="rk">{r.rank}</span>
              <PlayerPhoto name={r.name} src={r.photo} />
              <span className="nm">{r.name}</span>
              <span className="val mt">
                {t("rounds.boxLine", { points: r.points, rebounds: r.rebounds, assists: r.assists })}
              </span>
              <span className="val big">{whole(r.pir)}</span>
            </a>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}
