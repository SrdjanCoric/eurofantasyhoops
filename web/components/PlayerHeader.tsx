import type { PlayerHeaderProps } from "@/lib/player-page";
import ClubCrest from "./ClubCrest";
import PlayerCard from "./PlayerCard";

/** The orange band at the top of the player page: the trading card, the name row and the fact tiles. */
export default function PlayerHeader({ name, clubName, clubAbbreviation, crest, position, facts, card }: PlayerHeaderProps) {
  return (
    <section className="phero pband" aria-label="Player summary">
      <PlayerCard {...card} />
      <div className="info">
        <div className="name">
          <h1>{name}</h1>
          <span className="club">
            <ClubCrest abbreviation={clubAbbreviation} src={crest} />
            {clubName}
          </span>
          <span className="pos">{position}</span>
        </div>
        <div className="facts">
          {facts.map(({ label, value, wide }) => (
            <div key={label} className={wide ? "fact wide" : "fact"}>
              <b>{value}</b>
              <span>{label}</span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
