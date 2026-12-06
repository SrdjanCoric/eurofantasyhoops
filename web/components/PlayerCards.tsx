import PlayerAverages from "@/components/PlayerAverages";
import PlayerAwards from "@/components/PlayerAwards";
import PlayerCareer from "@/components/PlayerCareer";
import PlayerConsistency from "@/components/PlayerConsistency";
import PlayerDomestic from "@/components/PlayerDomestic";
import PlayerDefence from "@/components/PlayerDefence";
import PlayerFantasyPoints from "@/components/PlayerFantasyPoints";
import PlayerGames from "@/components/PlayerGames";
import PlayerMinutes from "@/components/PlayerMinutes";
import PlayerNextGames from "@/components/PlayerNextGames";
import PlayerOpponents from "@/components/PlayerOpponents";
import PlayerPrice from "@/components/PlayerPrice";
import PlayerRecords from "@/components/PlayerRecords";
import PlayerRole from "@/components/PlayerRole";
import PlayerShooting from "@/components/PlayerShooting";
import PlayerShotMap from "@/components/PlayerShotMap";
import PlayerShotZones from "@/components/PlayerShotZones";
import PlayerSplits from "@/components/PlayerSplits";
import PlayerStatistics from "@/components/PlayerStatistics";
import PlayerTeammates from "@/components/PlayerTeammates";
import PlayerTrend from "@/components/PlayerTrend";
import type { LockProps } from "@/components/LockedBlock";
import type { PlacedCard } from "@/components/PlayerSlots";
import type { PlayerPageProps } from "@/lib/player-page";

/** Where the page's shot map, shot choice and on/off cards sit and their access settings, when they are locked. */
export type PlayerLocks = { shotMap: LockProps; shotZones: LockProps; withWithout: LockProps };

/**
 * The cards below the header band, each with the slot it fills. Without `locks` (accounts off) the
 * shot map, shot choice and on/off cards are open to everyone and drawn from `props`; with `locks`
 * they are locked blocks that show only the numbers `props` hands them.
 */
export function playerCards(props: PlayerPageProps, locks: PlayerLocks | null = null): PlacedCard[] {
  const { surname, season } = props.header.card;
  const shotMap = <PlayerShotMap lock={locks?.shotMap} season={season} data={props.shotMap} />;
  const shotZones = <PlayerShotZones lock={locks?.shotZones} data={props.shotZones} />;
  const teammates = <PlayerTeammates lock={locks?.withWithout} data={props.teammates} surname={surname} />;
  return [
    { slot: "pl-fpts", card: <PlayerFantasyPoints {...props.fantasyPoints} /> },
    { slot: "pl-price", card: <PlayerPrice {...props.price} /> },
    { slot: "pl-minutes", card: <PlayerMinutes {...props.minutes} /> },
    { slot: "pl-consistency", card: <PlayerConsistency {...props.consistency} /> },
    { slot: "pl-shooting", card: <PlayerShooting {...props.shooting} /> },
    { slot: "pl-splits", card: <PlayerSplits {...props.splits} /> },
    { slot: "pl-next", card: <PlayerNextGames {...props.nextGames} /> },
    { slot: "pl-dvp", card: <PlayerDefence {...props.defence} /> },
    { slot: "pl-role", card: <PlayerRole {...props.role} /> },
    { slot: "pl-games", card: <PlayerGames {...props.games} /> },
    { slot: "pl-records", card: <PlayerRecords {...props.records} /> },
    { slot: "pl-shotmap", card: shotMap },
    { slot: "pl-stats", card: <PlayerStatistics {...props.statistics} /> },
    { slot: "pl-shotchoice", card: shotZones },
    { slot: "pl-averages", card: <PlayerAverages {...props.averages} /> },
    { slot: "pl-trend", card: <PlayerTrend {...props.trend} /> },
    { slot: "pl-career", card: <PlayerCareer {...props.career} /> },
    { slot: "pl-awards", card: <PlayerAwards {...props.awards} /> },
    { slot: "pl-opponents", card: <PlayerOpponents {...props.opponents} /> },
    ...(props.domestic ? [{ slot: "pl-domestic" as const, card: <PlayerDomestic {...props.domestic} /> }] : []),
    { slot: "pl-teammates", card: teammates },
  ];
}
