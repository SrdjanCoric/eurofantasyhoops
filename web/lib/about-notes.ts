// The longer explanations that page notes used to carry. Pages keep one short line each; every
// sentence that defined a term, a formula, a rank direction or an edge case lives here instead, so
// no fact leaves the site. The About page shows one section per note, under the id a page links to.
import { statusPill } from "@/lib/injury-card";
import { MEANINGS } from "@/lib/injury-page";

export type AboutNote = { id: string; title: string; sentences: string[] };

export const ABOUT_NOTES: AboutNote[] = [
  {
    id: "dvp-table",
    title: "Defence vs position table (dashboard)",
    sentences: [
      "PIR per game from the games played.",
      "PIR scored is what the club's own players make; PIR allowed is what all its opponents make, and the vs columns what opposing guards, forwards and centers make.",
      "Rank 1 is the highest, so in PIR allowed and the vs columns it is the weakest defence.",
    ],
  },
  {
    id: "dvp-card",
    title: "Defence vs position card (dashboard)",
    sentences: ["Rank 1 allows the most PIR to that position, the weakest defence.", "Club totals per game, from the games played."],
  },
  {
    id: "glossary",
    title: "Short names in the players table",
    sentences: ["Numbers are per-game averages unless it says otherwise."],
  },
  {
    id: "price-table",
    title: "Price table",
    sentences: [
      "Break-even = the fantasy points he needs in his next game to hold his price.",
      "Score more and the price goes up.",
      "Score less and it goes down.",
      "Any = he is at the lowest price, 4.0 credits, so he holds it whatever he does.",
      "Last-4 average = his average fantasy points over his last four games.",
      "— in Break-even = he is out or his club has no game next round, so there is no break-even.",
    ],
  },
  {
    id: "injury-statuses",
    title: "Injury statuses",
    sentences: MEANINGS.map((m) => `${statusPill(m.key).label}: ${m.meaning}`),
  },
  {
    id: "absences",
    title: "Absences (round preview and match pages)",
    sentences: ["Collected from club announcements and press reports."],
  },
  {
    id: "injury-report",
    title: "Injury report",
    sentences: [
      "Out next round and the Next round view count Out, Doubtful and Not in squad.",
      "Questionable counts Expected and Game-time decision.",
      "Price is in credits.",
      "Next game shows the opponent, home (H) or away (A).",
      "Return and Misses count only from what the linked source says.",
      'Misses is the number of rounds the player is expected to sit out; a range such as 3–5 comes from a source that gives a range, "5+" means at least 5, and "?" means the source gives no return date or round.',
      "A player who is fit is not on it.",
      "The status is shown as the source reported it.",
      '"Not in squad" only means the player was left out of the squad in the last round played.',
    ],
  },
  {
    id: "player-seasons",
    title: "Seasons table (player page)",
    sentences: [
      "Averages per game played.",
      "A season with two clubs gets one row per club.",
      "The season with a dot is still being played, so its row will change.",
      "The table starts at the first EuroLeague season the site has loaded.",
    ],
  },
  {
    id: "team-pir",
    title: "Team PIR (club page)",
    sentences: [
      "PIR its players make, PIR all its opponents make, and PIR opposing guards, forwards and centers make, per game played.",
      "Rank 1 is the highest: for what it allows, the weakest defence.",
    ],
  },
  {
    id: "team-ratings",
    title: "Team ratings (club page)",
    sentences: [
      "Offence and defence are points per game with overtime included.",
      "Pace is the number of possessions per game, calculated from the official team totals of the box scores.",
    ],
  },
  {
    id: "club-roster",
    title: "Roster (club page)",
    sentences: ["GP = games played.", "TS% = true shooting, which counts twos, threes and free throws together."],
  },
  {
    id: "team-factors",
    title: "Rebounds, fouls and free throws (club page)",
    sentences: [
      "eFG% = shooting percentage that gives extra weight to threes.",
      "TOV% = share of possessions that end in a turnover.",
      "OREB% and DREB% = share of available offensive and defensive rebounds the team gets.",
      "FT rate = free throws attempted per field-goal attempt.",
      '"Opp." = what opponents do against the team.',
    ],
  },
  {
    id: "match-advanced",
    title: "Advanced stats (match page)",
    sentences: [
      "Ratings are points per 100 possessions.",
      "eFG% gives extra weight to threes.",
      "TOV% is the share of possessions lost to turnovers.",
      "OREB% and DREB% are the share of available rebounds taken.",
    ],
  },
  {
    id: "match-dvp",
    title: "Defence vs position (match page)",
    sentences: [
      "Club totals per game: everything opposing guards, forwards and centers score.",
      "Rank 1 allows the most, the weakest defence, as in the defence-vs-position table.",
    ],
  },
  {
    id: "box-scores",
    title: "Box scores (match page)",
    sentences: [
      "Team is the league's team total: it also counts rebounds and turnovers credited to the team and fouls on the bench.",
      "Fantasy pts are the fantasy game's own scores.",
    ],
  },
  {
    id: "head-to-head",
    title: "Head to head (match page)",
    sentences: [
      "Fantasy pts: the fantasy game's own scores this season.",
      "Earlier seasons have none, so their points are worked out from the box score with the game's rule: PIR, plus 10% in a win.",
      "GP = games played against this opponent.",
      "Fantasy pts = fantasy points per game.",
    ],
  },
  {
    id: "match-fantasy",
    title: "Fantasy tab (match page)",
    sentences: [
      "Fantasy pts = fantasy points per game.",
      "Defence vs position: fantasy points the opponent allows to that position (#1 is the weakest defence).",
    ],
  },
  {
    id: "round-value",
    title: "Fantasy points per credit (round page)",
    sentences: ["Fantasy points in the round for each credit of his price at its start; players with 15 or more minutes."],
  },
  {
    id: "shot-zones",
    title: "Shot zones (player page)",
    sentences: [
      "Free throws are left out.",
      "Shots with no court position recorded are in no zone.",
      "The big number is points per shot from that zone.",
      "The bars rank him (0–100) against players with 20 or more shots from there.",
      "Payoff ranks are pulled toward the league average when the sample is small.",
    ],
  },
  {
    id: "shot-situations",
    title: "Shot situations (player page)",
    sentences: [
      "One basket can count in two rows (a fast break after a steal, say), so the rows add up to more than his total.",
      "Free throws are left out.",
    ],
  },
  {
    id: "teammates",
    title: "With and without teammates (player page)",
    sentences: [
      "A player's numbers per 40 minutes, split by whether each teammate was on the court with him.",
      "Worked out from the play-by-play record.",
      "A game is left out when its play-by-play record is incomplete.",
      "A teammate appears here after 40 minutes on the court with him and 40 without.",
    ],
  },
  {
    id: "player-comparison",
    title: "Player comparison",
    sentences: [
      "The best value in each row is highlighted.",
      "For credits and turnovers, lower is better.",
      "Consistency = how far his PIR swings from game to game (±, its standard deviation); it needs 5 games.",
    ],
  },
];
