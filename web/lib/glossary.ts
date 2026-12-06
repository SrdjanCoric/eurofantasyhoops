// The dashboard glossary under the all-players table: every short name the table uses in both of
// its views, in our own words. The text lives here, not in the data files. Next 5 and the difficulty
// levels are described only while predictions are shown.

import { SHOW_PREDICTIONS } from "@/lib/predictions";

/** One entry: the short name as the table shows it, one or two sentences, and its formula if any. */
export type GlossaryEntry = { name: string; text: string; formula?: string };
export type GlossaryGroup = { heading: string; entries: GlossaryEntry[] };

export const GLOSSARY_INTRO =
  "Every short name used in the table above. Numbers are per-game averages unless it says otherwise.";

export const GLOSSARY_OWN = SHOW_PREDICTIONS
  ? "The roles, the difficulty levels 1 to 5, FPI and the hit rates are Euro Fantasy Hoops' own measures."
  : "The roles, FPI and the hit rates are Euro Fantasy Hoops' own measures.";

const ALL_GROUPS: GlossaryGroup[] = [
  {
    heading: "Fantasy and price",
    entries: [
      { name: "Pos", text: "Position: G guard, F forward, C center. It is the fantasy game's position where it has one." },
      { name: "Credits", text: "What the player costs in the fantasy game right now." },
      { name: "Fantasy pts", text: "Fantasy points per game: the fantasy game's own score of each of his games, averaged." },
      { name: "Last 3", text: "Fantasy points per game over his last three games played." },
      { name: "Last 5", text: "Fantasy points per game over his last five games played." },
      { name: "Fantasy pts/cr", text: "Fantasy points for each credit you spend on him.", formula: "Fantasy pts ÷ Credits" },
      { name: "Last 5 pts/cr", text: "Fantasy points per game over his last five games played, for each credit he costs now." },
      { name: "Fantasy pts/30", text: "Fantasy points for every 30 minutes on court this season. Shown from 8 games played." },
      { name: "Own %", text: "Share of fantasy squads that hold him this round." },
      { name: "Next game", text: "His club's next opponent (@ means away) and the day it plays. Squads lock day by day." },
      {
        name: "Out, Doubtful, Game-time decision",
        text: "His status on the injury list, shown after his name. A player who is Out stays in the table, faded.",
      },
      {
        name: "Role",
        text: "The filter groups players by how they play: creator, go-to scorer, shooter, inside scorer or role player.",
      },
    ],
  },
  {
    heading: "Box score, per game",
    entries: [
      { name: "GP", text: "Games played this season." },
      { name: "Min", text: "Minutes on court." },
      {
        name: "PIR",
        text: "The EuroLeague's rating. Good things (points, rebounds, assists, steals, blocks, fouls drawn) minus bad things (missed shots, turnovers, shots blocked, fouls).",
      },
      { name: "Points", text: "Points scored." },
      { name: "Reb", text: "All rebounds: offensive plus defensive." },
      { name: "OReb", text: "Rebounds after his own team misses." },
      { name: "DReb", text: "Rebounds after the other team misses." },
      { name: "Ast", text: "Assists." },
      { name: "Stl", text: "Steals." },
      { name: "Blk", text: "Shots he blocked." },
      { name: "TO", text: "Turnovers. Fewer is better." },
      { name: "PF", text: "Fouls he committed. Fewer is better." },
      { name: "FD", text: "Fouls drawn. They add to PIR and send him to the free-throw line." },
      { name: "Starts L3", text: "How many of his last three games he started, 0 to 3." },
    ],
  },
  {
    heading: "Shooting",
    entries: [
      {
        name: "PPS",
        text: "Points per shot from the field. A fair way to compare a three-point shooter with an inside scorer.",
        formula: "(2 × 2PM + 3 × 3PM) ÷ (2PA + 3PA)",
      },
      { name: "2PM", text: "Two-point shots made." },
      { name: "2PA", text: "Two-point shots tried." },
      { name: "2P%", text: "Share of two-point shots made.", formula: "2PM ÷ 2PA" },
      { name: "3PM", text: "Three-point shots made." },
      { name: "3PA", text: "Three-point shots tried." },
      { name: "3P%", text: "Share of three-point shots made.", formula: "3PM ÷ 3PA" },
      { name: "FTM", text: "Free throws made." },
      { name: "FTA", text: "Free throws tried." },
      { name: "FT%", text: "Share of free throws made.", formula: "FTM ÷ FTA" },
      {
        name: "TS%",
        text: "True shooting: one number for twos, threes and free throws together.",
        formula: "Points ÷ (2 × (2PA + 3PA + 0.44 × FTA))",
      },
      {
        name: "eFG%",
        text: "Field-goal percentage where a three counts as one and a half twos.",
        formula: "(2PM + 1.5 × 3PM) ÷ (2PA + 3PA)",
      },
    ],
  },
  {
    heading: "Fantasy analysis view",
    entries: [
      {
        name: "Next 5",
        text: "His club's next five opponents, coloured from 1 (easiest, green) to 5 (hardest, red) for this player, from how many fantasy points the opponent gives up compared with an average opponent. CAPITALS are home games, and sorting puts the easiest run first.",
      },
      {
        name: "Opp D",
        text: "Fantasy points a regular player (10 minutes or more) at his position scores against the next opponent, on average. Lower means a harder game.",
      },
      { name: "Min L3", text: "Minutes per game over his last three games." },
      { name: "Δ L3", text: "Last-three fantasy points minus his season average. Plus means he is heating up." },
      { name: "FPI", text: "Top-fifth score: a score he has beaten in about one game out of five this season. Not his highest score." },
      {
        name: "USG%",
        text: "Usage: the share of his club's attacks that end with his shot, free throws or turnover while he is on court.",
      },
      {
        name: "Diff",
        text: "Fantasy points minus price. Above zero means he returns more than he costs.",
        formula: "Fantasy pts − Credits",
      },
      { name: "Hit 1×", text: "Share of his games where his fantasy points reached his price." },
      { name: "Hit 1.5×", text: "Share of his games where his fantasy points reached one and a half times his price." },
    ],
  },
];

/** The glossary as shown: without Next 5 while predictions are hidden. */
export const GLOSSARY: GlossaryGroup[] = ALL_GROUPS.map((group) => ({
  ...group,
  entries: group.entries.filter((entry) => SHOW_PREDICTIONS || entry.name !== "Next 5"),
}));
