import type { PlayerHeaderProps } from "@/lib/player-page";
import ClubCrest from "./ClubCrest";
import NameWords, { longestWord } from "./NameWords";
import PlayerCard from "./PlayerCard";

/** A word this long ("Papanikolaou") would not fit the phone name box at the full size. */
const LONG_WORD = 11;

/**
 * The orange band at the top of the player page: the trading card, the name row and the fact tiles.
 * The name wraps only between words; one with a long word is marked so the phone sets it a size smaller.
 */
export default function PlayerHeader({ name, clubName, left, clubAbbreviation, crest, position, facts, card }: PlayerHeaderProps) {
  const long = longestWord(name) >= LONG_WORD;
  return (
    <section className="phero pband" aria-label="Player summary">
      <PlayerCard {...card} />
      <div className="info">
        <div className="name">
          <h1 title={name} data-long={long ? "" : undefined}>
            <NameWords name={name} />
          </h1>
          <span className="club">
            <ClubCrest abbreviation={clubAbbreviation} src={crest} />
            {clubName}
            {left && <small className="left-club">left</small>}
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
