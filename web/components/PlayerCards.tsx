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

/** Where the page's three locked cards sit and their access settings. */
export type PlayerLocks = { shotMap: LockProps; shotZones: LockProps; withWithout: LockProps };

/** The cards below the header band, each with the slot it fills. */
export function playerCards(props: PlayerPageProps, locks: PlayerLocks): PlacedCard[] {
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
    { slot: "pl-shotmap", card: <PlayerShotMap lock={locks.shotMap} season={props.header.card.season} data={props.shotMap} /> },
    { slot: "pl-stats", card: <PlayerStatistics {...props.statistics} /> },
    { slot: "pl-shotchoice", card: <PlayerShotZones lock={locks.shotZones} data={props.shotZones} /> },
    { slot: "pl-averages", card: <PlayerAverages {...props.averages} /> },
    { slot: "pl-trend", card: <PlayerTrend {...props.trend} /> },
    { slot: "pl-career", card: <PlayerCareer {...props.career} /> },
    { slot: "pl-awards", card: <PlayerAwards {...props.awards} /> },
    { slot: "pl-opponents", card: <PlayerOpponents {...props.opponents} /> },
    { slot: "pl-domestic", card: <PlayerDomestic {...props.domestic} /> },
    { slot: "pl-teammates", card: <PlayerTeammates lock={locks.withWithout} data={props.teammates} /> },
  ];
}
