// Reads the data files written by `elfantasy site-data` and checks each one against the schema
// files in schemas/site-data/ before anything uses it. Imported by the build check script, which
// Node runs directly, so this module imports only Node built-ins and packages.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import type { ErrorObject } from "ajv";

export type Meta = { season: string; season_label: string; generated_at: string };
export type Club = {
  code: string;
  fantasy_code: string;
  name: string;
  short_name: string;
  country: string | null;
  crest_file: string | null;
};
export type Player = {
  code: string;
  slug: string;
  fantasy_id: number | null;
  name: string;
  surname: string;
  club: string;
  position: "Guard" | "Forward" | "Center" | null;
  shirt_number: string | null;
  photo_file: string | null;
  thumb_file: string | null;
  /** His price in the fantasy game's current-round data, played or not; null when it lists none. */
  credits: number | null;
  /** The day (YYYY-MM-DD) the league ended his registration at `club`, the club he last played for; null while he is there. */
  left_club_on: string | null;
};
export type Game = {
  id: string;
  season: string;
  game_code: number;
  round: number;
  phase: string;
  date: string | null;
  home: string;
  away: string;
  played: boolean;
  home_score: number | null;
  away_score: number | null;
};
export type Status = {
  latest_round: number | null;
  next_round: number | null;
  latest_round_games: string[];
  next_round_games: string[];
  next_round_first_tipoff: string | null;
  /** The round in progress and its games (postponed ones too), or null and empty between rounds. */
  current_round: number | null;
  current_round_games: string[];
  current_round_played: number | null;
  current_round_total: number | null;
  current_round_postponed: string[];
  /** While a round is in progress, the next tip-off of a game without stats, UTC; it may have passed. */
  next_tipoff: string | null;
  avg_pir: number | null;
  min_games: number;
  leaders: { code: string; avg_pir: number; games: number }[];
  /** The fields the hourly check reads from /status.json; no page shows them. */
  built_at: string;
  injuries_updated_at: string | null;
  games_with_stats: string[];
  price_round: number | null;
  /** The day the current prices were read from the fantasy game (YYYY-MM-DD), or null: the "Prices as of" lines. */
  prices_as_of: string | null;
};
export type GameResult = "W" | "L";
/** Wins and losses are null when the build's accuracy checks found they were not the counted results. */
export type WinLoss = { wins: number | null; losses: number | null };
export type VenueRow = {
  club: string;
  position: number;
  wins: number | null;
  losses: number | null;
  pct: number | null;
  form: GameResult[];
};
export type OverallRow = VenueRow & {
  home_record: WinLoss;
  away_record: WinLoss;
  points_for_avg: number | null;
  points_against_avg: number | null;
  diff_avg: number | null;
  streak: { result: GameResult; length: number } | null;
};
export type Standings = {
  after_round: number | null;
  tables: { all: OverallRow[]; home: VenueRow[]; away: VenueRow[] };
};
export type RoundCardsData = {
  round: number | null;
  player_of_round: { player_code: string; pir: number } | null;
  /** rank: 1 plus the players of the round with a higher PIR; players level on PIR share it. */
  top: { player_code: string; rank: number; pir: number; points: number; rebounds: number; assists: number }[];
  surprise: { player_code: string; pir: number; season_avg: number; delta: number; min_games: number } | null;
  season_best: { player_code: string; pir_avg: number; games: number; min_games: number } | null;
};
export type AwardKey = "mvp" | "on_fire" | "guardian" | "conductor" | "rebounder" | "best_value";
export type RoundAwardsData = {
  /** The minutes a player needs in the round to take the best-value award. */
  value_min_minutes: number;
  rounds: { round: number; awards: { key: AwardKey; winners: string[]; value: number | null }[] }[];
};
/** round-pages.json: each finished round's top fantasy scorers and fantasy points per credit, in round order. */
export type RoundPagesData = {
  /** The minutes a player needs in the round to be on the best-value list. */
  value_min_minutes: number;
  rounds: {
    round: number;
    top_scorers: { player_code: string; rank: number; club: string; fantasy_points: number; pir: number; minutes: number }[];
    /** Null when no player with value_min_minutes or more minutes has a price for the round. */
    best_value: { player_code: string; rank: number; club: string; fantasy_points: number; credits: number; ratio: number }[] | null;
  }[];
};
type LeaderRowData = { player_code: string; value: number; games: number; rank: number };
/** A Best game row: his game's round, the opponent's league club code, whether his club was at home, and the match id. */
export type BestGameRowData = LeaderRowData & { round: number; opponent: string; home: boolean; game: string };
export type LeaderKey = "pir" | "pts" | "reb" | "oreb" | "dreb" | "ast" | "stl" | "blk" | "min" | "fpt" | "best_game" | "tpm" | "fd" | "dd" | "pm";
export type LeadersData = {
  min_games: number;
  stats: Record<Exclude<LeaderKey, "best_game">, LeaderRowData[]> & { best_game: BestGameRowData[] };
};
/** rank: 1 plus the players with a higher exact ratio; players exactly level share it. */
type ValueBoardRow = { player_code: string; rank: number; credits: number; fantasy_points_avg: number; games: number; ratio: number };
/**
 * value-board.json. Each list keeps its best `max_places` ranks; `<list>_first` is how many rows the
 * card opens on (ranked 12 or better) and `<list>_qualifying` how many players qualify in all.
 */
export type ValueBoardData = {
  min_games: number;
  max_places: number;
  rows: ValueBoardRow[];
  rows_first: number;
  rows_qualifying: number;
  /** The same board over each player's last 5 games played. */
  last5_rows: ValueBoardRow[];
  last5_rows_first: number;
  last5_rows_qualifying: number;
};
/**
 * rising-minutes.json: the Rising minutes card's two lists in the export's order, already cut at
 * `max_places` and without the players out; `<list>_first` is how many rows the card opens on (the
 * five best places, ties included) and `<list>_qualifying` how many players qualify in all.
 */
export type RisingMinutesData = {
  min_games: number;
  max_places: number;
  rising: { player_code: string; minutes_last3: number; minutes_season: number; change: number; games: number }[];
  rising_first: number;
  rising_qualifying: number;
  new_starters: { player_code: string; starts_last3: number; starts_before: number; games_before: number }[];
  new_starters_first: number;
  new_starters_qualifying: number;
};
export type InjuryStatus = "out" | "doubtful" | "gtd" | "expected" | "not_in_squad" | "unknown";
/** Which round a club's injury entry applies to: the rest of the season, expected in the round, or the round. */
export type Applies = { kind: "season_over" | "expected" | "round"; round: number };
/** A month, or part of one, an injury note names. */
export type NoteMonth = { part: "early" | "mid" | "late" | "end" | null; month: number; year: number };
/** A length of absence an injury note names: low to high of unit. */
export type NoteLength = { low: number | null; high: number | null; unit: "day" | "week" | "month"; kind: "" | "about" | "up_to" | "several" };
/** The expected return as an injury note says it (see injuries.schema.json). */
export type NoteReturn = {
  season_over: boolean;
  after_last_game: boolean;
  round: number | null;
  round_to: number | null;
  at_least: boolean;
  date: string | null;
  date_to: string | null;
  since: string | null;
  period: { from: NoteMonth; to: NoteMonth | null } | null;
  length: NoteLength | null;
  season_year: number | null;
};
export type BodyPart =
  | "ankle" | "knee" | "foot" | "toe" | "heel" | "achilles" | "calf" | "shin" | "hamstring" | "thigh" | "quadriceps" | "groin" | "hip" | "back"
  | "rib" | "abdominal" | "oblique" | "shoulder" | "elbow" | "wrist" | "hand" | "finger" | "thumb" | "neck" | "head" | "nose" | "eye" | "jaw";
/** Why a player is listed, as the export reads it from the source; "none" when no reason is given. */
export type InjuryReason = "injury" | "illness" | "coach" | "personal" | "family" | "rest" | "suspension" | "none";
/** Everything an injury note's sentences depend on, so the site writes the note in any language (lib/injury-note). */
export type NoteParts = {
  written: string | null;
  reason:
    | { kind: "part"; part: BodyPart }
    | { kind: "injury"; part: BodyPart | null }
    | { kind: "named"; injury: "torn_acl" | "meniscus" | "bone_bruise" | "rehab_after_surgery" | "tendinitis" }
    | { kind: "written"; text: string }
    | { kind: "illness" | "coach" | "personal" | "family" | "rest" | "suspension" }
    | null;
  status: InjuryStatus;
  rounds: number[];
  open_ended: boolean;
  squad_round: number | null;
  commented: boolean;
  return: NoteReturn | null;
  fantasy_out: boolean;
};
/** The fields of an injuries.json entry the pages use; the file holds more (see its schema). */
export type InjuryEntry = {
  player_code: string;
  club: string;
  status: InjuryStatus;
  /** The note in English as the export wrote it; the site writes it from note_parts instead. */
  note: string;
  note_parts: NoteParts;
  /** Why he is listed, as the source says: an injury, one of the reasons with no injury, or "none" (no reason given). */
  reason: InjuryReason;
  /** A short label such as "Ankle"; null when unknown. */
  injury_type: string | null;
  /** The rounds the status covers that have not passed, lowest first. */
  rounds: number[];
  source: { name: string; url: string | null; kind: "report" | "fantasy_game" | "squad_rule" };
};
export type InjuriesData = { updated_at: string | null; entries: InjuryEntry[] };
/** One row of injury-page.json: the injury page's numbers for an injuries.json entry (see its schema). */
export type InjuryPageRow = {
  player_code: string;
  list: "main" | "collapsed";
  position: "G" | "F" | "C" | null;
  credits: number | null;
  pir: number | null;
  /** The earliest round he is expected back in, "season_over" (the source says so), "after_last_game", or null when unknown. */
  return: number | "season_over" | "after_last_game" | null;
  /** The latest round of a range the source gives, "open" with only an earliest, or null for one return or none. */
  return_to: number | "after_last_game" | "open" | null;
  /** For a player who is out: the fewest rounds he is expected to miss, or "unknown"; null for other statuses. */
  misses: number | "unknown" | null;
  /** For a player who is out with a range: the most rounds he is expected to miss, or "open"; null otherwise. */
  misses_to: number | "open" | null;
  next_game: { game_code: number; opponent: string; home: boolean; level: number | null } | null;
};
export type InjuryPageData = { rows: InjuryPageRow[] };
/** The stat fields a recent-games block of all-players.json holds, the same as the season row's. */
export type WindowStatField =
  | "fantasy_points" | "points_per_credit" | "fantasy_points_per_30" | "minutes" | "pir" | "points"
  | "rebounds" | "off_rebounds" | "def_rebounds" | "assists" | "steals" | "blocks" | "turnovers" | "fouls"
  | "fouls_drawn" | "points_per_shot" | "two_made" | "two_attempted" | "two_pct" | "three_made"
  | "three_attempted" | "three_pct" | "ft_made" | "ft_attempted" | "ft_pct" | "true_shooting_pct"
  | "effective_fg_pct";
/**
 * A player's numbers over his last 5 or last 3 games played, rounded to the decimals the table shows;
 * `games` is how many games it covers and `starts` how many of them he started.
 */
export type AllPlayersWindow = { games: number; starts: number } & { [F in WindowStatField]: number | null };
/** One row of all-players.json: a player's season numbers, unrounded (see its schema). */
/** The per-game averages are null when the build's accuracy checks hid them. */
export type AllPlayersRow = {
  code: string;
  position: "G" | "F" | "C" | null;
  club: string;
  fantasy_id: number | null;
  credits: number | null;
  ownership_pct: number | null;
  games: number;
  /** Games he started this season. */
  starts: number;
  fantasy_points: number | null;
  last3: number | null;
  last5: number | null;
  points_per_credit: number | null;
  last5_per_credit: number | null;
  fantasy_points_per_30: number | null;
  minutes: number | null;
  pir: number | null;
  points: number | null;
  rebounds: number | null;
  off_rebounds: number | null;
  def_rebounds: number | null;
  assists: number | null;
  steals: number | null;
  blocks: number | null;
  turnovers: number | null;
  fouls: number | null;
  fouls_drawn: number | null;
  points_per_shot: number | null;
  two_made: number | null;
  two_attempted: number | null;
  two_pct: number | null;
  three_made: number | null;
  three_attempted: number | null;
  three_pct: number | null;
  ft_made: number | null;
  ft_attempted: number | null;
  ft_pct: number | null;
  true_shooting_pct: number | null;
  effective_fg_pct: number | null;
  next_tipoff: string | null;
  status: "out" | "doubtful" | null;
  consistency: "safe" | "bal" | "boom";
  small_sample: boolean;
  role: "creator" | "scorer" | "shooter" | "inside" | "helper" | null;
  usage_pct: number | null;
  minutes_last3: number | null;
  /** Starts in his last three games, 0 to 3; null under the same rule as minutes_last3. */
  starts_last3: number | null;
  last3_change: number | null;
  ceiling: number | null;
  price_difference: number | null;
  hit_rate_1x: number | null;
  hit_rate_1_5x: number | null;
  min_pir: number;
  max_pir: number;
  /** Null with fewer than 5 games played, as is above_average_pct. */
  pir_spread: number | null;
  above_average_pct: number | null;
  /** His last 5 and last 3 games played; left out when he has played no more games than that, as it would equal the season. */
  window5?: AllPlayersWindow;
  window3?: AllPlayersWindow;
};
export type AllPlayersData = { players: AllPlayersRow[] };
/** A club's value and rank against one position in defence-vs-position.json; null when it has played no game. */
export type DefencePosition = { value: number | null; rank: number | null };
/** The fields of a club's `pir` block in defence-vs-position.json. */
export type DefencePirKey = "scored" | "allowed" | "guards" | "forwards" | "centers";
/**
 * One club of defence-vs-position.json: fantasy points it gives up per game, and in `pir` the plain
 * PIR it scores and allows per game, unrounded, rank 1 the highest (see its schema). `last5` and
 * `last3` hold the `pir` numbers over its last 5 or last 3 played games, with `games` the games used.
 */
export type DefenceClub = {
  club: string;
  games: number;
  guards: DefencePosition;
  forwards: DefencePosition;
  centers: DefencePosition;
  all: number | null;
  pir: Record<DefencePirKey, DefencePosition>;
  last5: DefenceRecent;
  last3: DefenceRecent;
};
/** A club's `pir` numbers over its latest played games, with `games` the games used. */
export type DefenceRecent = { games: number } & Record<DefencePirKey, DefencePosition>;
export type DefenceVsPositionData = { clubs: DefenceClub[] };
/** A club's value against one position in a difficulty.json fixture. */
export type FixturePosition = { level: number | null; conceded: number | null };
/** The fields of a difficulty.json fixture the pages use; the file holds more (see its schema). */
export type ClubFixture = {
  game_code: number;
  round: number;
  /** The tip-off, or null when not set. */
  date: string | null;
  opponent: string;
  home: boolean;
  /** Team difficulty 1–5, this club's chance to win (0 to 1) and its expected margin, positive when favoured. */
  team: { level: number; win_chance: number; expected_margin: number };
  positions: Record<"G" | "F" | "C", FixturePosition>;
};
/** difficulty.json: each club's unplayed games in order, keyed by league club code. */
export type DifficultyData = { clubs: Record<string, ClubFixture[]> };
/** One of a player's next five games in player-difficulty.json; level 1 (easiest) to 5, or null. */
export type PlayerFixture = {
  game_code: number;
  round: number;
  opponent: string;
  home: boolean;
  level: number | null;
  pct: number | null;
  points: number | null;
  reason: "no_opponent_data" | null;
};
export type PlayerDifficultyData = {
  weight: number;
  players: { code: string; average: number | null; fixtures: PlayerFixture[] }[];
};
/** A game of round-preview.json: clubs, tip-off in UTC and venue, as the export wrote them. */
export type RoundPreviewGame = {
  /** games.json `id`, the last part of /match/<id>/. */
  id: string;
  home: string;
  away: string;
  date: string | null;
  arena: string | null;
  city: string | null;
};
/** A club's row of round-preview.json; level 1 (easiest) to 5, win chance in whole per cent, each null when the model gives none. */
export type RoundPreviewRow = {
  club: string;
  opponent: string;
  home: boolean;
  level: number | null;
  win_chance: number | null;
  expected_margin: number | null;
};
/** A key game of round-preview.json: one of its games, whether both clubs are in the top eight, and the margin's size. */
export type RoundPreviewKeyGame = { id: string; top_eight: boolean; expected_margin: number };
/** A listed player on a club's Absences card, and which round his status applies to. */
export type RoundPreviewAbsence = { player_code: string; status: InjuryStatus; applies: "season_over" | "expected" | "round" };
/** round-preview.json: the preview round's games, opponent difficulty by team, key games and absences, in their stated orders. */
export type RoundPreviewData = {
  round: number | null;
  games: RoundPreviewGame[];
  difficulty: RoundPreviewRow[];
  key_games: RoundPreviewKeyGame[];
  absences: { club: string; players: RoundPreviewAbsence[] }[];
};
/** Who a pick is: league codes, his club's side and his position letter. */
export type RoundPick = { player_code: string; club: string; opponent: string; home: boolean; position: "G" | "F" | "C" };
/** member/round-picks.json: the round preview's three pick lists, each in its stated order: the three best places plus anyone level with the third; kept apart so they can be locked. */
export type RoundPicksData = {
  round: number | null;
  difficulty: (RoundPick & { level: number; pct: number })[];
  defence: (RoundPick & { value: number; rank: number })[];
  value: (RoundPick & { value: number; price: number })[];
};
/** A leader of club-pages.json: a roster player and his unrounded per-game average; null when no player qualifies. */
/** Every player exactly level on the best average, more games first, then name; null when nobody qualifies. */
export type ClubLeader = { player_codes: string[]; value: number } | null;
/** A roster row of club-pages.json: per-game averages, each null when he has played no game. */
export type ClubRosterRow = {
  player_code: string;
  games: number;
  minutes: number | null;
  pir: number | null;
  points: number | null;
  rebounds: number | null;
  assists: number | null;
  steals: number | null;
  blocks: number | null;
  true_shooting_pct: number | null;
  small_sample: boolean;
  /** The fantasy game's own score per game over his games for this club; null with none. */
  fantasy_points: number | null;
  /** The same over the last five of those games. */
  last5: number | null;
};
/** One club of club-pages.json: header facts, record, place, next games, last ten results, leaders, injury entries and roster. */
export type ClubPageData = {
  city: string | null;
  website: string | null;
  arena: string | null;
  capacity: number | null;
  coaches: string[];
  record: { games: number; wins: number; losses: number; win_share: number | null };
  /** The club's row in the all-games standings; null with no row or before any regular-season game. */
  place: number | null;
  /** Season total of standings score for minus against (overtime left out), regular season only. */
  point_difference: number;
  /** games.json ids, soonest first, with the team difficulty 1–5 for this club or null. */
  upcoming: { game: string; arena: string | null; hour_confirmed: boolean; level: number | null }[];
  /** games.json ids, oldest first. */
  last_ten: string[];
  /** min_games: the games a player needs to lead, which the card states. */
  leaders: Record<"pir" | "points" | "rebounds" | "assists", ClubLeader> & { min_games: number };
  /** The club's injuries.json entries in display order, each with its applies-to text or null. */
  injuries: { player_code: string; applies: Applies | null }[];
  roster: ClubRosterRow[];
};
export type ClubPagesData = { clubs: Record<string, ClubPageData> };
/** A team rating of team-ratings.json, unrounded; both null when the club has no value. */
export type TeamRating = { value: number | null; rank: number | null };
export type TeamRatingsData = {
  clubs: { club: string; games: number; offence: TeamRating; defence: TeamRating; net: TeamRating; pace: TeamRating }[];
};
/** The stats of team-advanced.json, each unrounded with its rank (1 is the better end). */
export type TeamAdvancedKey =
  | "pace"
  | "off_rating"
  | "def_rating"
  | "net_rating"
  | "efg_pct"
  | "tov_pct"
  | "oreb_pct"
  | "dreb_pct"
  | "opp_oreb"
  | "opp_oreb_pct"
  | "fouls"
  | "fouls_drawn"
  | "ft_rate"
  | "opp_ft_rate"
  | "opp_tov_pct";
export type TeamAdvancedData = { clubs: ({ club: string; games: number } & Record<TeamAdvancedKey, TeamRating>)[] };
/** One side of a game in matches.json: form oldest first, the model's rounded numbers, and the absences
 * (player code and applies-to text) when this is the club's next game, else null. */
export type MatchSide = {
  form: GameResult[];
  level: number | null;
  win_chance: number | null;
  expected_margin: number | null;
  absences: { player_code: string; applies: Applies }[] | null;
};
/** One game of matches.json; clubs, tip-off and scores stay in games.json. */
export type MatchData = {
  state: "final" | "scheduled";
  hour_confirmed: boolean;
  arena: string | null;
  referees: string[] | null;
  /** A final game's points per period (Q1 to Q4, then OT1, OT2, ...); null when not final or they do not add up. */
  periods: { home: number[]; away: number[] } | null;
  /** A final game with points in an extra period. */
  overtime: boolean;
  home: MatchSide;
  away: MatchSide;
};
/** The numbers a box-score row and the "Team" row share, as the box-score line gives them. */
export type BoxScoreCounts = {
  points: number;
  two_made: number;
  two_attempted: number;
  three_made: number;
  three_attempted: number;
  free_throws_made: number;
  free_throws_attempted: number;
  rebounds: number;
  assists: number;
  steals: number;
  turnovers: number;
  blocks: number;
  pir: number;
  // Optional: an export from before these fields shows a dash for each.
  fouls?: number;
  fouls_drawn?: number;
  off_rebounds?: number;
  def_rebounds?: number;
};
/**
 * A player who played: time in whole seconds, his fantasy points to one decimal (computed from PIR
 * when fantasy_points_computed), and his plus-minus (null when the feed did not give it). PIR and
 * fantasy points are null when the build's accuracy checks hid them.
 */
export type BoxScoreRow = Omit<BoxScoreCounts, "pir"> & {
  player: string;
  starter: boolean;
  seconds: number;
  pir: number | null;
  fantasy_points: number | null;
  fantasy_points_computed?: boolean;
  plus_minus?: number | null;
};
/** One club of a box score; `players` (in the page's first order) and `team` are null when none has been read yet. */
export type BoxScoreSide = { club: string; players: BoxScoreRow[] | null; team: BoxScoreCounts | null };
/** box-scores/<game id>.json: one final game's box score (see box-score.schema.json). */
export type BoxScoreFile = { game: string; home: BoxScoreSide; away: BoxScoreSide };
/** `updated_at` is the merged injury list's: a UTC time, a plain date, or null. */
export type MatchesData = { updated_at: string | null; matches: Record<string, MatchData> };
/** A player row of head-to-head.json: his games against the other club and his averages in them, unrounded. */
export type HeadToHeadPlayer = { player: string; games: number; pir: number; fantasy_points: number };
/** One club of a head-to-head.json pair; the averages are null with no meetings. */
export type HeadToHeadSide = {
  club: string;
  wins: number;
  average_points: number | null;
  average_margin: number | null;
  players: HeadToHeadPlayer[];
};
/** A played meeting of two clubs in a loaded season. */
export type HeadToHeadMeeting = {
  id: string;
  season: string;
  season_label: string;
  game_code: number;
  date: string | null;
  round: number;
  phase: string;
  home: string;
  away: string;
  home_score: number;
  away_score: number;
};
/** One pair of clubs; `clubs` in the order of its key, meetings newest first. */
export type HeadToHeadPair = { games: number; clubs: [HeadToHeadSide, HeadToHeadSide]; meetings: HeadToHeadMeeting[] };
/** Pairs are keyed by the two league codes in alphabetical order: "BAR-MAD". */
export type HeadToHeadData = {
  first_season: string;
  first_season_label: string;
  last_season: string;
  last_season_label: string;
  pairs: Record<string, HeadToHeadPair>;
};
/** A club's record in its home or away games, ranked by share won (1 = highest share). */
export type MatchClubRecord = { wins: number; losses: number; rank: number };
/** Fantasy points a regular player of a position scores against the club, unrounded, with both rank directions. */
export type MatchClubAllowed = { conceded: number | null; best_rank: number | null; weakest_rank: number | null };
/** A Fantasy row of match-clubs.json: unrounded averages, null when he has played no game. */
export type MatchClubRow = { player: string; price: number | null; last5: number | null; season: number | null; status: InjuryStatus | null };
export type MatchClubEntry = {
  home: MatchClubRecord | null;
  away: MatchClubRecord | null;
  /** The last five results, oldest first; null with no played game. */
  form: GameResult[] | null;
  defence: Record<"G" | "F" | "C", MatchClubAllowed>;
  players: MatchClubRow[];
};
/** match-clubs.json: the Comparison and Fantasy tabs' records and Fantasy rows (its `defence` numbers are unused), keyed by league club code. */
export type MatchClubsData = { clubs: Record<string, MatchClubEntry> };
/** One club's head coach in coaches.json, as the fantasy game sells him; null where the game gives nothing. */
export type CoachEntry = {
  club: string;
  fantasy_id: number | null;
  name: string | null;
  credits: number | null;
  points: number | null;
  /** points ÷ credits, unrounded; null without points or without credits above 0. */
  points_per_credit: number | null;
};
/** One player's numbers in member/compare.json: his all-players.json season values and the page's extras. */
export type CompareNext = { round: number; opponent: string; home: boolean; difficulty: number | null };
export type ComparePercentileKey = "fantasy_points" | "points_per_credit" | "points" | "rebounds" | "assists" | "steals_blocks" | "minutes";
export type CompareEntry = {
  code: string;
  first_names: string | null;
  surname: string;
  height_cm: number | null;
  weight_kg: number | null;
  credits: number | null;
  ownership_pct: number | null;
  games: number;
  fantasy_points: number;
  last3: number;
  last5: number;
  points_per_credit: number | null;
  minutes: number;
  pir: number;
  points: number;
  rebounds: number;
  assists: number;
  steals: number;
  blocks: number;
  turnovers: number;
  consistency: "safe" | "bal" | "boom";
  /** Standard deviation of his PIR over games played; null with fewer than 5. */
  spread: number | null;
  next: CompareNext | null;
  by_round: { round: number; points: number | null }[];
  percentiles: Record<ComparePercentileKey, number | null>;
};
/** member/compare.json: the comparison page's numbers, kept apart from the public files so they can be locked. */
export type CompareData = { ranked_players: number; players: CompareEntry[] };
/** Why a round of member/projections.json has no number; null when it has one. */
export type ProjectionReason = "out" | "unknown" | "no_game" | "played" | null;
/** One covered round of a player's projection; opponent is a league club code, null with no game. */
export type ProjectionRound = {
  round: number;
  opponent: string | null;
  home: boolean | null;
  difficulty: number | null;
  points: number | null;
  minutes: number | null;
  reason: ProjectionReason;
};
export type ProjectionEntry = {
  code: string;
  status: "available" | "expected" | "doubtful" | "out";
  last5_points: number | null;
  last5_minutes: number | null;
  total: number | null;
  rounds_with_number: number;
  rounds: ProjectionRound[];
};
/** member/projections.json: expected fantasy points for the next three rounds, kept apart so they can be locked. */
export type ProjectionsData = { season: string; rounds: number[]; players: ProjectionEntry[] };
/** One unplayed game of member/game-projections.json, every number to one decimal; margin is the home side's. */
export type GameProjection = {
  id: string;
  round: number;
  possessions: number | null;
  home_points: number | null;
  away_points: number | null;
  margin: number;
  home_fantasy: number | null;
  away_fantasy: number | null;
};
/** member/game-projections.json: the match page's game projection, kept apart so it can be locked. */
export type GameProjectionsData = { games: GameProjection[] };
/** One placed attempt of member/shots/<slug>.json: whole centimetres from the centre of the basket. */
export type ShotEntry = { x: number; y: number; made: boolean; three: boolean };
export type ShotSituation = {
  situation: "half_court" | "fast_break" | "second_chance" | "off_turnover";
  baskets: number;
  points: number;
};
/** One zone row of the zones block of member/shots/<slug>.json, in the card's order. */
export type ShotZoneRow = {
  zone: "at_the_rim" | "paint" | "mid_range" | "long_two" | "three";
  shots: number;
  made: number;
  share: number | null;
  made_pct: number | null;
  points_per_shot: number | null;
  league_points_per_shot: number | null;
  versus_league: "above" | "below" | "level" | null;
  frequency_percentile: number | null;
  payoff_percentile: number | null;
};
/** Shot choice by zone: every attempt, those with a court position, and the five zones. */
export type ShotZones = { total_shots: number; placed_shots: number; points_per_shot: number | null; by_zone: ShotZoneRow[] };
/** member/shots/<slug>.json: one player's shots this season, kept apart from the public player files so they can be locked. */
export type ShotsFile = {
  code: string;
  season: string;
  shots: ShotEntry[];
  /** His attempts with no court position: not drawn, but counted in the card's headline. */
  unplaced: { made: boolean; three: boolean }[];
  situations: ShotSituation[];
  zones: ShotZones;
};
/** One player's numbers per 40 minutes on one side of member/onoff/<slug>.json, one decimal. */
export type OnOffSide = { points: number; rebounds: number; assists: number; pir: number };
/** One teammate row of member/onoff/<slug>.json: whole minutes, per-40 numbers and the PIR change. */
export type OnOffRow = {
  player_code: string;
  minutes_together: number;
  together: OnOffSide;
  minutes_without: number;
  without: OnOffSide;
  pir_change: number;
};
/** member/onoff/<slug>.json: one player's numbers with and without each teammate, kept apart from the public player files so they can be locked. */
export type OnOffFile = {
  player_code: string;
  season: string;
  games_used: number;
  games_excluded: number;
  rows: OnOffRow[];
  teammates: { player_code: string; games_missed: number }[];
};
/** One priced player of member/prices.json. */
export type PriceEntry = {
  code: string;
  fantasy_id: number;
  credits: number;
  out: boolean;
  projected_points: number | null;
  expected_change: number | null;
  expected_change_raw: number | null;
  break_even: number | null;
  break_even_any: boolean;
  season_change: number | null;
  last_change: number | null;
  last4_average: number | null;
  played_recently: boolean;
};
export type PriceModel =
  | { available: true; reason: null; slope: number; k: number; played_moves: number; exact_share: number; first_round: number; last_round: number }
  | { available: false; reason: "too_few_moves" | "poor_fit" };
/** One charted round of the featured player's price; credits and mark null at a gap. */
export type PricePoint = { round: number; credits: number | null; mark: "rose" | "fell" | "same" | null };
/** member/prices.json: the expected next price change, the likely risers and fallers, kept apart so they can be locked. */
export type PricesData = {
  season: string;
  after_round: number | null;
  prices_as_of: string | null;
  prices_round: number | null;
  prices_current: boolean;
  model: PriceModel;
  players: PriceEntry[];
  risers: string[];
  fallers: string[];
  featured: { code: string; series: PricePoint[] } | null;
};
/** One player's line in a domestic game of domestic.json: whole numbers; a line means he played. */
export type DomesticLine = { player_code: string; minutes: number; points: number; rebounds: number; assists: number; pir: number };
/** One domestic game of a club in domestic.json; `date` is the UTC tip-off. */
export type DomesticGame = {
  round: number;
  date: string;
  opponent: string;
  home: boolean;
  club_score: number;
  opponent_score: number;
  in_gap: boolean;
  lines: DomesticLine[];
  /** Roster players whose line was dropped as ambiguous: neither played nor did not play. */
  unsure: string[];
};
/** A club's time between EuroLeague games, UTC. */
export type DomesticGap = { next_round: number; from: string; to: string };
/** One club of domestic.json: its league code (null when not read), gap and games read, oldest first. */
export type DomesticClub = { league: string | null; gap: DomesticGap | null; games: DomesticGame[] };
/** A roster player's domestic averages over games played, one decimal. */
export type DomesticPlayer = {
  games: number;
  minutes: number;
  points: number;
  rebounds: number;
  assists: number;
  pir: number;
  euroleague_minutes: number | null;
};
/** domestic.json: what EuroLeague clubs and their players did in their national league. */
export type DomesticData = {
  leagues: { code: string; name: string }[];
  clubs: Record<string, DomesticClub>;
  players: Record<string, DomesticPlayer>;
};
/** A news.json status: the injuries.json status, or "fit" when the list has no entry for him. */
export type NewsStatus = InjuryStatus | "fit";
/** One news.json item: a change of a player's status between two runs (see its schema). */
export type NewsItem = {
  id: string;
  /** When the run that found the change was made, UTC. */
  seen_at: string;
  player_code: string;
  /** His players.json name when the item was written. */
  player_name: string;
  /** His players.json club (league code) when the item was written. */
  club: string;
  from: NewsStatus;
  to: NewsStatus;
  kind: "new" | "now" | "back";
  big: boolean;
  round: number | null;
  reason: InjuryReason | null;
  injury_type: string | null;
  note: string | null;
  /** The parts the site writes the note from; null for Back to fit, and for an item written before items carried them. */
  note_parts: NoteParts | null;
  source: { name: string; url: string | null } | null;
  /** The item's picture for X (images/news/<id>.png); null when it was not drawn. */
  image: string | null;
  /** One factual line ready for X. */
  post_text: string;
  /** His player page; null when he is no longer in players.json. */
  page_url: string | null;
};
/** news.json: the feed of injury status changes, newest first. Its `statuses` are only read by the next export. */
export type NewsData = { generated_at: string; items: NewsItem[] };
/** The video the dashboard's Latest video card shows (see latest-video.schema.json). */
export type LatestVideo = {
  id: string;
  /** As published; shown as written in every language. */
  title: string;
  published_at: string;
  length_seconds: number;
  /** The watch page, https://www.youtube.com/watch?v=<id>. */
  url: string;
  /** The cover saved beside the data files: images/latest-video/<id>.jpg. */
  cover: string;
};
/** latest-video.json: null when there is no card. */
export type LatestVideoData = { video: LatestVideo | null };
export type SiteData = {
  meta: Meta;
  clubs: Club[];
  players: Player[];
  games: Game[];
  status: Status;
  standings: Standings;
  roundCards: RoundCardsData;
  roundAwards: RoundAwardsData;
  roundPages: RoundPagesData;
  leaders: LeadersData;
  valueBoard: ValueBoardData;
  risingMinutes: RisingMinutesData;
  injuries: InjuriesData;
  injuryPage: InjuryPageData;
  allPlayers: AllPlayersData;
  defenceVsPosition: DefenceVsPositionData;
  difficulty: DifficultyData;
  playerDifficulty: PlayerDifficultyData;
  roundPreview: RoundPreviewData;
  clubPages: ClubPagesData;
  teamRatings: TeamRatingsData;
  teamAdvanced: TeamAdvancedData;
  matches: MatchesData;
  matchClubs: MatchClubsData;
  coaches: CoachEntry[];
  headToHead: HeadToHeadData;
  domestic: DomesticData;
  news: NewsData;
  latestVideo: LatestVideoData;
};

/** Folders of single files kept apart from the public ones (member/compare.json): each schema in the
 * schema folder's subfolder of that name checks the file of the same base name there. */
const LEVEL_FOLDERS = ["member"];
/** Per-item schemas: each checks every .json file in its folder, and is not a top-level file. */
const PER_ITEM = [
  { folder: "players", schema: "player.schema.json" },
  { folder: "box-scores", schema: "box-score.schema.json" },
  { folder: "member/shots", schema: "member/shots.schema.json" },
  { folder: "member/onoff", schema: "member/onoff.schema.json" },
];
const SCHEMA_SUFFIX = ".schema.json";

/** The folder named by SITE_DATA_DIR, or the committed sample data. Relative paths resolve from
 * the working directory, which is web/ under every `pnpm --dir web` command. */
export function siteDataDir(): string {
  const chosen = process.env.SITE_DATA_DIR;
  return path.resolve(chosen ? chosen : "sample-data");
}

/**
 * The text of the data folder's injury-phrases.json, which next.config.ts hands to the pages as
 * INJURY_PHRASES_SAVED (lib/injury-phrases-saved); empty when the file is missing, which the build's
 * data check refuses before any page is written.
 */
export function savedPhrasesText(dataDir: string = siteDataDir()): string {
  const file = path.join(dataDir, "injury-phrases.json");
  return existsSync(file) ? readFileSync(file, "utf8") : "";
}

/** The schema files committed next to the Python package; the site keeps no copy. */
export function schemaDir(): string {
  return path.resolve("..", "schemas", "site-data");
}

function describeError(error: ErrorObject | undefined): string {
  if (!error) return "does not match its schema";
  const where = `at ${error.instancePath || "/"}`;
  if (error.keyword === "additionalProperties") {
    return `${where} ${error.message} ('${String(error.params.additionalProperty)}')`;
  }
  return `${where} ${error.message}`;
}

function jsonFiles(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json") && statSync(path.join(dir, name)).isFile())
    .sort();
}

/**
 * Checks a data folder. Returns one line per failing file, "<file>: <first fault>", in file
 * order; an empty list means every file passed.
 */
export function checkSiteData(dataDir: string, schemas: string = schemaDir()): string[] {
  if (!existsSync(dataDir) || !statSync(dataDir).isDirectory()) {
    return [`${dataDir}: the data folder does not exist`];
  }
  const ajv = new Ajv2020({ allErrors: false });
  const schemaFiles = (dir: string) =>
    existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith(SCHEMA_SUFFIX)).sort() : [];
  const schemaNames = [
    ...schemaFiles(schemas),
    ...LEVEL_FOLDERS.flatMap((folder) => schemaFiles(path.join(schemas, folder)).map((name) => `${folder}/${name}`)),
  ];
  const validators = new Map(
    schemaNames.map((name) => [name, ajv.compile(JSON.parse(readFileSync(path.join(schemas, name), "utf8")))]),
  );
  const problems: Array<[string, string]> = [];

  const checkFile = (shown: string, file: string, schemaName: string) => {
    const validate = validators.get(schemaName);
    if (!validate) return problems.push([shown, `no schema ${schemaName} checks this file`]);
    if (!existsSync(file)) return problems.push([shown, "the file is missing"]);
    let value: unknown;
    try {
      value = JSON.parse(readFileSync(file, "utf8"));
    } catch (error) {
      return problems.push([shown, `not valid JSON (${(error as Error).message})`]);
    }
    if (!validate(value)) problems.push([shown, describeError(validate.errors?.[0])]);
  };

  const perItem = new Set(PER_ITEM.map((item) => item.schema));
  const required = schemaNames.filter((name) => !perItem.has(name) && !name.includes("/")).map((name) => name.slice(0, -SCHEMA_SUFFIX.length) + ".json");
  const topLevel = new Set([...required, ...jsonFiles(dataDir)]);
  for (const name of topLevel) {
    checkFile(name, path.join(dataDir, name), name.replace(/\.json$/, SCHEMA_SUFFIX));
  }

  for (const name of schemaNames.filter((n) => n.includes("/") && !perItem.has(n))) {
    const file = name.slice(0, -SCHEMA_SUFFIX.length) + ".json";
    checkFile(file, path.join(dataDir, file), name);
  }

  for (const { folder, schema } of PER_ITEM) {
    const dir = path.join(dataDir, folder);
    if (!existsSync(dir) || !statSync(dir).isDirectory()) continue;
    for (const name of jsonFiles(dir)) checkFile(`${folder}/${name}`, path.join(dir, name), schema);
  }

  return problems
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([file, fault]) => `${file}: ${fault}`);
}

export class SiteDataError extends Error {}

/**
 * Checks the data folder and returns what the pages need; throws when any file fails. The files under
 * member/ are checked but not read here: the routes that show them read them with lib/open-data.ts.
 */
export function readSiteData(dataDir: string = siteDataDir()): SiteData {
  const problems = checkSiteData(dataDir);
  if (problems.length > 0) {
    throw new SiteDataError(`Site data in ${dataDir} failed the check:\n${problems.join("\n")}`);
  }
  const read = (name: string) => JSON.parse(readFileSync(path.join(dataDir, name), "utf8"));
  return {
    meta: read("meta.json") as Meta,
    clubs: read("clubs.json").clubs as Club[],
    players: read("players.json").players as Player[],
    games: read("games.json").games as Game[],
    status: read("status.json") as Status,
    standings: read("standings.json") as Standings,
    roundCards: read("round-cards.json") as RoundCardsData,
    roundAwards: read("round-awards.json") as RoundAwardsData,
    roundPages: read("round-pages.json") as RoundPagesData,
    leaders: read("leaders.json") as LeadersData,
    valueBoard: read("value-board.json") as ValueBoardData,
    risingMinutes: read("rising-minutes.json") as RisingMinutesData,
    injuries: read("injuries.json") as InjuriesData,
    injuryPage: read("injury-page.json") as InjuryPageData,
    allPlayers: read("all-players.json") as AllPlayersData,
    defenceVsPosition: read("defence-vs-position.json") as DefenceVsPositionData,
    difficulty: read("difficulty.json") as DifficultyData,
    playerDifficulty: read("player-difficulty.json") as PlayerDifficultyData,
    roundPreview: read("round-preview.json") as RoundPreviewData,
    clubPages: read("club-pages.json") as ClubPagesData,
    teamRatings: read("team-ratings.json") as TeamRatingsData,
    teamAdvanced: read("team-advanced.json") as TeamAdvancedData,
    matches: read("matches.json") as MatchesData,
    matchClubs: read("match-clubs.json") as MatchClubsData,
    coaches: read("coaches.json").coaches as CoachEntry[],
    headToHead: read("head-to-head.json") as HeadToHeadData,
    domestic: read("domestic.json") as DomesticData,
    news: read("news.json") as NewsData,
    latestVideo: read("latest-video.json") as LatestVideoData,
  };
}
