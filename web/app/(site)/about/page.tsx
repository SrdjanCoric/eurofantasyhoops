import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ABOUT, pageMetadata } from "@/lib/page-meta";
import { SHOW_PREDICTIONS } from "@/lib/predictions";

export const metadata: Metadata = pageMetadata(ABOUT);

function Formula({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="formula" data-formula="">
      <div className="ch">
        <h3 className="h3">{title}</h3>
        <span className="tag-small">Our formula</span>
      </div>
      {children}
    </div>
  );
}

/**
 * /about/: where the data comes from and, in plain English, each rule of ours. Every threshold and
 * scale named here is the one the package uses; a change to a rule changes its paragraph here too.
 * The sections on difficulty, expected points, expected price changes and the game projection show
 * only while predictions are shown; otherwise the price rule is explained for the break-even alone.
 */
export default function AboutRoute() {
  return (
    <main id="main" className="stack textpage">
      <div className="pagehead">
        <div className="eyebrow">Site</div>
        <h1 className="h1">About the numbers</h1>
        <p className="small muted">Where the numbers come from, and how the ones we work out ourselves are made.</p>
      </div>

      <section className="card">
        <h2 className="h2">Where the data comes from</h2>
        <p>
          Games, box scores, players and clubs come from the EuroLeague&apos;s public data feed. Fantasy prices and ownership
          come from the EuroLeague Fantasy Challenge. Injury news comes from the sources each injury entry links to.
        </p>
        <p>
          The numbers are updated after every game day, and prices after each round. This site is not affiliated with the
          EuroLeague or the EuroLeague Fantasy Challenge.
        </p>
      </section>

      <section className="card">
        <h2 className="h2">Fantasy points</h2>
        <p>
          Fantasy points are the fantasy game&apos;s own score of each game a player plays, as the game publishes it after
          each round. Its rule is a player&apos;s PIR (the league&apos;s performance index rating, one number for his whole
          box-score line), plus 10% of its size when his team wins, but its scores sometimes differ from the league&apos;s box
          score by a point or two, and the game&apos;s figure is the one shown. Until the game has scored a game, we work that
          game&apos;s points out from the official box score with the same rule: 20 PIR in a win is 22 fantasy points, and
          &minus;5 PIR in a win is &minus;4.5. The game publishes scores for this season only, so the fantasy points of
          earlier seasons (on the match pages&apos; head-to-head cards) are always worked out this way.
        </p>
      </section>

      <section className="card">
        <h2 className="h2">Our own numbers</h2>
        <p>
          These are our own rules, not the league&apos;s or the fantasy game&apos;s. Each works only from games already
          played this season unless it says otherwise.
        </p>

        {SHOW_PREDICTIONS && (
          <>
            <Formula title="Difficulty for a club">
              <p>
                How hard a game is for a club, from 1 (easiest) to 5 (hardest). Each club has an Elo rating: a strength score
                that goes up after a win and down after a loss, more after an upset. We take the opponent&apos;s rating, add 100
                rating points when the opponent plays at home, and place it in a list of every club&apos;s rating both with and
                without those 100 points. Against the weakest fifth of that list the level is 1, against the strongest fifth it
                is 5. Beside it the site shows the club&apos;s chance to
                win from the same ratings, and the expected margin, counting 29 rating points as one point on the scoreboard.
              </p>
            </Formula>
            <Formula title="Difficulty for a position">
              <p>
                How many fantasy points a regular guard, forward or center can expect against an opponent, as a level from 1
                (easiest) to 5 (hardest). A regular is a player with 10 minutes or more in a game. We take the average fantasy
                points such players at that position have scored against the opponent, then add a home bonus at home or take it
                off away: half the league-wide gap between home and away games at that position. Every club&apos;s next five
                games at all three positions are put in order; the easiest fifth is 1 and the hardest fifth is 5. While no regular
                at that position has played the opponent yet, there is no level.
              </p>
            </Formula>
            <Formula title={"Player difficulty and “vs average”"}>
              <p>
                The level shown next to a player for each of his club&apos;s next five games. We measure how generous the
                opponent is: the fantasy points its opponents score per game, against what an average side scores in a game.
                &ldquo;vs average&rdquo; is that difference times 0.62, as a per cent: &ldquo;+12% vs average&rdquo; means the
                game should lift him about 12% above his own average. The 0.62 was measured on this season&apos;s games; venue,
                position and win chance were tested and did not help. Levels: 1 is +8% or more, 2 is +2% up to +8%, 3 is between
                &minus;3.5% and +2%, 4 is &minus;3.5% down to &minus;9%, and 5 is &minus;9% or lower. Where the site shows it in
                points, that per cent is applied to his own average for his current club. An opponent that has played fewer than
                3 games gets no level, and a player needs 3 games for his club before he gets the points.
              </p>
            </Formula>
          </>
        )}

        <Formula title="Defence vs position">
          <p>
            The fantasy points that opposing guards, forwards and centers score against a club per game: every opposing
            player at that position, whatever his minutes, added up over the season and divided by the club&apos;s games.
            Rank 1 gives up the most, so it is the softest defence for that position. The colours split the ranks into
            fifths: with 20 clubs, ranks 1 to 4 are the greenest and 17 to 20 the reddest.
          </p>
          <p>
            The dashboard card, the clubs table and the club page&apos;s Team PIR card use plain PIR instead, both what a
            club scores and what it allows. The match and player pages use fantasy points.
          </p>
        </Formula>

        <Formula title="Player roles">
          <p>
            The first role that fits, from his games this season. With fewer than 4 games, or under 9 minutes a game, he
            gets no role. <b>Go-to scorer</b>: usage of 23.5% or more and 15 points or more per 30 minutes.{" "}
            <b>Creator</b>: 4.3 assists or more per 30 minutes. <b>Inside scorer</b>: under 33% of his shots are threes, and
            he is a center or takes 5.5 rebounds or more per 30 minutes. <b>Shooter</b>: 40% or more of his shots are
            threes. Anyone else is a <b>Role player</b>. Usage is the share of his club&apos;s attacks he finishes while on
            court, where an attack finished is a shot, 0.44 of a free throw, or a turnover. The club&apos;s attacks come from its
            official box-score totals, so turnovers the league credits to the team count too.
          </p>
        </Formula>

        <Formula title="Consistency numbers">
          <p>
            Measured from his PIR in each game he played this season. <b>Min PIR</b> and <b>Max PIR</b> are his lowest and
            highest single game. <b>Spread</b> (±) is how far his PIR swings from game to game: its standard deviation
            over his games. <b>Above average</b> is the share of his games with a PIR above his season average. Spread and
            Above average need 5 games; with fewer than 5 games they show a dash. &ldquo;Small sample&rdquo; after a name
            marks a player with fewer than 8 games, whose averages can still move a lot.
          </p>
        </Formula>

        <Formula title="Round awards">
          <p>
            After each finished round, six awards go to the round&apos;s leader in one category, all clubs together:{" "}
            <b>MVP</b> (highest PIR), <b>On fire</b> (most points), <b>Guardian</b> (most steals plus blocks),{" "}
            <b>Conductor</b> (most assists), <b>Rebounder</b> (most rebounds) and <b>Best value</b> (most PIR per credit of
            his price going into the round, only for players with 15 minutes or more). Players exactly level all win it,
            so an award can be shared. The meanings are our reading of the box scores, not official rules.
          </p>
        </Formula>

        {SHOW_PREDICTIONS ? (
          <>
            <Formula title="Expected points for the next three rounds">
              <p>
                For each of the next three rounds: his recent minutes (each older game counts 0.7 times as much as the one after
                it) times his PIR per minute this season (pulled towards last season&apos;s rate, or his position&apos;s
                average, so a short hot streak is not taken for skill), times a factor for his team&apos;s chance to win, times
                his chance of being in the squad. Then the 10% win bonus is added, weighted by that chance to win. The opponent
                counts only through the win chance: on last season&apos;s games its defence predicted nothing more.
              </p>
              <p>
                Injuries: for the next game only, Doubtful counts as a 40% chance to play with 40% fewer minutes, and Expected
                as an 85% chance to play with 15% fewer minutes. When a regular (15 minutes or more) is newly Out, each fit
                player at his position gets 2 extra minutes. A player who is Out gets no
                number until his expected return; when the return is not known, the later rounds have no number either.
              </p>
            </Formula>
            <Formula title="Price radar: expected price changes">
              <p>
                The rule the fantasy game appears to use after a round: change = slope &times; (fantasy points &minus; k &times;
                price), rounded to 0.1 credits. A player who does not play while his club plays loses 0.1, and no price goes
                below 4.0. On every update we try every slope from 0.030 to 0.050 and every k from 0.90 to 1.30 against this
                season&apos;s real price changes, and keep the pair that gets the most of them exactly right. The radar shows
                numbers only when at least 300 changes are there to learn from and the rule gets at least 90% of them exactly
                right. The expected change uses his expected points for the next game; the break-even is the lowest score, in
                steps of 0.1, that keeps his price from falling. The game publishes no break-even and no price rule, so both
                are worked out from these past price changes.
              </p>
            </Formula>
          </>
        ) : (
          <Formula title="Price radar: break-even">
            <p>
              The rule the fantasy game appears to use after a round: change = slope &times; (fantasy points &minus; k &times;
              price), rounded to 0.1 credits. A player who does not play while his club plays loses 0.1, and no price goes
              below 4.0. On every update we try every slope from 0.030 to 0.050 and every k from 0.90 to 1.30 against this
              season&apos;s real price changes, and keep the pair that gets the most of them exactly right. The radar shows
              break-even scores only when at least 300 changes are there to learn from and the rule gets at least 90% of them
              exactly right. The break-even is the lowest score, in steps of 0.1, that keeps his price from falling. The game
              publishes no break-even and no price rule, so it is worked out from these past price changes.
            </p>
          </Formula>
        )}

        <Formula title="Team advanced numbers">
          <p>
            From the box scores, added up over the season first and divided once. The box scores do not count possessions,
            so we calculate them: possessions = shots + 0.44 &times; free throws &minus; offensive rebounds + turnovers,
            where shots are two- and three-point attempts and free throws are free-throw attempts. Pace is a
            club&apos;s possessions per game. Offensive rating is points scored per 100 possessions, defensive rating is
            points allowed per 100 opponent possessions, and net rating is the difference. eFG% is shooting percentage with
            a made three counted as one and a half makes. TOV% is the share of possessions that end in a turnover. OREB% and
            DREB% are the share of available offensive and defensive rebounds the club takes. The free-throw rate is free
            throws attempted per 100 shots. &ldquo;Opp.&rdquo; numbers are the same for the club&apos;s opponents. Rank 1
            is always the better end; pace has no better end. Totals are the league&apos;s official team totals, so rebounds
            and turnovers credited to the team and fouls on the bench count.
          </p>
        </Formula>

        {SHOW_PREDICTIONS && (
          <Formula title="Game projection">
            <p>
              For a game not yet played. Expected possessions are the average of the two clubs&apos; pace. Each side&apos;s
              points per 100 possessions are the average of its offensive rating and the other side&apos;s defensive rating,
              which gives the expected total. The expected margin is the one from the club difficulty above, so the score
              always agrees with the win chance on the page, and the total is split by that margin. Each side&apos;s expected
              fantasy points are the sum of its players&apos; expected points for this game.
            </p>
          </Formula>
        )}
      </section>

      <section className="card">
        <h2 className="h2">What these numbers are not</h2>
        {SHOW_PREDICTIONS ? (
          <p>
            They are estimates from the games played so far this season. They do not guarantee results: injuries, rotations
            and luck move every game.
          </p>
        ) : (
          <p>
            They describe the games played so far this season. They are not forecasts: injuries, rotations and luck move
            every game.
          </p>
        )}
      </section>
    </main>
  );
}
