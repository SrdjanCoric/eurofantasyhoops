// The player page's data: players/<slug>.json read next to the shared files, turned into what the
// header band and the trading card show. Every number is computed by the Python package; this
// module only formats it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { statusHint, tableStatus, type TableStatus } from "@/lib/injury-card";
import {
  consistencyCardProps,
  minutesCardProps,
  shootingCardProps,
  splitsCardProps,
  type ConsistencyBlock,
  type ConsistencyCardProps,
  type MinutesCardProps,
  type MinutesTrendBlock,
  type ShootingBlock,
  type ShootingCardProps,
  type SplitsBlock,
  type SplitsCardProps,
} from "@/lib/player-cards";
import {
  fantasyPointsCardProps,
  gamesCardProps,
  priceCardProps,
  type ChartCardProps,
  type FantasyPointsBlock,
  type GameEntry,
  type GamesCardProps,
  type PriceBlock,
} from "@/lib/player-season";
import {
  statsCardProps,
  type StatPercentilesBlock,
  type StatsCardProps,
} from "@/lib/player-percentiles";
import {
  defenceCardProps,
  nextGamesCardProps,
  type DefenceCardProps,
  type NextGamesCardProps,
} from "@/lib/player-next-games";
import {
  averagesCardProps,
  recordsCardProps,
  trendCardProps,
  type AveragesBlock,
  type AveragesCardProps,
  type RecordsBlock,
  type RecordsCardProps,
  type TrendCardProps,
  type TrendPoint,
} from "@/lib/player-records";
import {
  careerCardProps,
  opponentsCardProps,
  type CareerBlock,
  type CareerCardProps,
  type OpponentsBlock,
  type OpponentsCardProps,
} from "@/lib/player-career";
import { pricesAsOf } from "@/lib/prices";
import { awardsCardProps, type AwardsCardProps } from "@/lib/round-awards";
import { shotMapProps, type ShotMapProps } from "@/lib/shot-map";
import { shotZonesProps, type ShotZonesProps } from "@/lib/shot-zones";
import { siteDataDir, type OnOffFile, type ShotsFile, type SiteData } from "@/lib/site-data";
import { teammatesProps, type TeammatesProps } from "@/lib/teammates";
import { numberText } from "@/lib/minus";
import { t } from "@/lib/text";
import { placeName } from "@/lib/place-names";
import { seasonLabelText } from "@/lib/format-language";

/** The profile block of players/<slug>.json (see player.schema.json). */
export type PlayerProfile = {
  first_names: string | null;
  surname: string;
  age: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  country: string | null;
  games: number;
  pir: number | null;
  points: number | null;
  rebounds: number | null;
  assists: number | null;
  minutes: number | null;
  credits: number | null;
};
export type PlayerFile = {
  code: string;
  profile: PlayerProfile;
  fantasy_points: FantasyPointsBlock;
  price: PriceBlock;
  games: GameEntry[];
  minutes_trend: MinutesTrendBlock;
  consistency: ConsistencyBlock;
  shooting: ShootingBlock;
  splits: SplitsBlock;
  stat_percentiles: StatPercentilesBlock;
  records: RecordsBlock;
  averages: AveragesBlock;
  trend: TrendPoint[];
  career: CareerBlock;
  opponents: OpponentsBlock;
};

export type Image = (file: string | null) => string | null;

/** What the page shows for a value the data does not have. */
export const MISSING = "—";

const whole = (value: number | null) => (value === null ? MISSING : String(value));
const oneDecimal = (value: number | null) => (value === null ? MISSING : numberText(value, 1));

/** A players/<slug>.json file. The build's data check has already checked it against its schema. */
export function readPlayerFile(slug: string, dataDir: string = siteDataDir()): PlayerFile {
  return JSON.parse(readFileSync(path.join(dataDir, "players", `${slug}.json`), "utf8")) as PlayerFile;
}

export type CardStat = { label: string; value: string };

export type PlayerCardProps = {
  name: string;
  firstNames: string | null;
  surname: string;
  /** The shirt number without "#", or the dash. */
  number: string;
  position: string;
  clubAbbreviation: string;
  crest: string | null;
  photo: string | null;
  season: string;
  /** The club's full name; `left` when he has left it (players.json `left_club_on`), marked "left". */
  club: string;
  left: boolean;
  /** His country, or the dash. */
  country: string;
  /** PIR, PTS, REB on the front. */
  front: CardStat[];
  /** PIR, PTS, REB, AST, MIN, GP on the back. */
  back: CardStat[];
};

export type Fact = { label: string; value: string; wide?: boolean; /** The value is a name from the data, shown as written. */ asWritten?: boolean };

export type PlayerHeaderProps = {
  name: string;
  clubName: string;
  /** He has left the club (players.json `left_club_on`): the name carries a "left" mark. */
  left: boolean;
  clubAbbreviation: string;
  crest: string | null;
  position: string;
  /** The one tag after his name, from his injuries.json status: Out, Doubtful, Game-time decision or Uncertain. */
  status: TableStatus | null;
  /** The tag's hover (long-press) text: an Uncertain tag's reason, else null (see statusHint). */
  statusHint: string | null;
  facts: Fact[];
  card: PlayerCardProps;
};

/** The header band of one player's page. `image` turns a photo_file or crest_file into its address. */
export function playerHeaderProps(data: SiteData, file: PlayerFile, image: Image): PlayerHeaderProps {
  const player = data.players.find((p) => p.code === file.code);
  if (!player) throw new Error(`players.json has no player ${file.code}`);
  const club = data.clubs.find((c) => c.code === player.club);
  if (!club) throw new Error(`clubs.json has no club ${player.club}`);
  const p = file.profile;
  const position = player.position === null ? MISSING : player.position[0];
  const season = seasonLabelText(data.meta.season_label);
  const pir = oneDecimal(p.pir);
  const pts = oneDecimal(p.points);
  const reb = oneDecimal(p.rebounds);
  const crest = image(club.crest_file);
  const listed = data.injuries.entries.find((e) => e.player_code === player.code);
  return {
    name: player.name,
    clubName: club.name,
    left: player.left_club_on !== null,
    clubAbbreviation: club.fantasy_code,
    crest,
    position,
    status: tableStatus(listed?.status),
    statusHint: statusHint(listed),
    facts: [
      { label: t("player.fact.position"), value: position },
      { label: t("player.fact.age"), value: whole(p.age) },
      { label: t("player.fact.height"), value: whole(p.height_cm) },
      { label: t("player.fact.weight"), value: whole(p.weight_kg) },
      { label: t("player.fact.jersey"), value: player.shirt_number === null ? MISSING : `#${player.shirt_number}` },
      { label: t("player.fact.country"), value: p.country === null ? MISSING : placeName(p.country), wide: true, asWritten: p.country !== null },
      { label: t("career.games"), value: whole(p.games) },
      { label: t("player.kpi.price"), value: oneDecimal(p.credits) },
      { label: t("player.fact.season"), value: season },
      { label: "PIR", value: pir },
      { label: "PTS", value: pts },
    ],
    card: {
      name: player.name,
      firstNames: p.first_names,
      surname: p.surname,
      number: player.shirt_number ?? MISSING,
      position,
      clubAbbreviation: club.fantasy_code,
      crest,
      photo: image(player.photo_file),
      season,
      club: club.name,
      left: player.left_club_on !== null,
      country: p.country === null ? MISSING : placeName(p.country),
      front: [
        { label: "PIR", value: pir },
        { label: "PTS", value: pts },
        { label: "REB", value: reb },
      ],
      back: [
        { label: "PIR", value: pir },
        { label: "PTS", value: pts },
        { label: "REB", value: reb },
        { label: "AST", value: oneDecimal(p.assists) },
        { label: "MIN", value: oneDecimal(p.minutes) },
        { label: t("club.col.gp"), value: whole(p.games) },
      ],
    },
  };
}

/** The price card's chart and numbers, and its "Prices as of" line from status.json (null without a date). */
export type PriceCardProps = ChartCardProps & { asOf: string | null };

export type PlayerPageProps = {
  header: PlayerHeaderProps;
  fantasyPoints: ChartCardProps;
  price: PriceCardProps;
  games: GamesCardProps;
  minutes: MinutesCardProps;
  consistency: ConsistencyCardProps;
  shooting: ShootingCardProps;
  splits: SplitsCardProps;
  nextGames: NextGamesCardProps;
  defence: DefenceCardProps;
  statistics: StatsCardProps;
  records: RecordsCardProps;
  averages: AveragesCardProps;
  trend: TrendCardProps;
  career: CareerCardProps;
  awards: AwardsCardProps;
  opponents: OpponentsCardProps;
  /** The shot map, shot choice and on/off cards' numbers: null when `member` holds no file for them. */
  shotMap: ShotMapProps | null;
  shotZones: ShotZonesProps | null;
  teammates: TeammatesProps | null;
};

/** His member/shots/<slug>.json and member/onoff/<slug>.json (lib/open-data.ts), each null when the export has none for him. */
export type PlayerMemberFiles = { shots: ShotsFile | null; onoff: OnOffFile | null };

/** The page of the player with `slug`; null when players.json has no such player. Without `member` the shot and on/off cards have no numbers. */
export function playerPageProps(
  data: SiteData,
  slug: string,
  image: Image,
  dataDir: string = siteDataDir(),
  member: PlayerMemberFiles | null = null,
): PlayerPageProps | null {
  const player = data.players.find((p) => p.slug === slug);
  if (!player) return null;
  const file = readPlayerFile(slug, dataDir);
  const header = playerHeaderProps(data, file, image);
  const games = gamesCardProps(file.games, data.clubs);
  return {
    header,
    fantasyPoints: fantasyPointsCardProps(file.fantasy_points),
    price: { ...priceCardProps(file.price, player.fantasy_id), asOf: pricesAsOf(data.status.prices_as_of) },
    games,
    minutes: minutesCardProps(file.minutes_trend, games.rows),
    consistency: consistencyCardProps(file.consistency),
    shooting: shootingCardProps(file.shooting, file.averages.games),
    splits: splitsCardProps(file.splits, data.standings),
    nextGames: nextGamesCardProps(data, player.code, image),
    defence: defenceCardProps(data, player.code, image),
    statistics: statsCardProps(file.stat_percentiles, header.card.back, player.position, file.profile.games),
    records: recordsCardProps(file.records),
    averages: averagesCardProps(file.averages),
    trend: trendCardProps(file.trend),
    career: careerCardProps(file.career, data.clubs, image),
    awards: awardsCardProps(data.roundAwards, player.code, file.profile.surname, seasonLabelText(data.meta.season_label)),
    opponents: opponentsCardProps(file.opponents, file.career.first_season_label, data.clubs, image),
    shotMap: member?.shots ? shotMapProps(member.shots, seasonLabelText(data.meta.season_label)) : null,
    shotZones: member?.shots ? shotZonesProps(member.shots.zones) : null,
    teammates: member?.onoff ? teammatesProps(member.onoff, data, file.profile.surname, image) : null,
  };
}
