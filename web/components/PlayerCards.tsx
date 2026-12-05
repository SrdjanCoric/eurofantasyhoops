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
import { ShotMapBlock, ShotZonesBlock, TeammatesBlock } from "@/components/MemberBlocks";
import type { PlacedCard } from "@/components/PlayerSlots";
import type { PlayerSources } from "@/lib/member-context";
import type { PlayerPageProps } from "@/lib/player-page";

/** Where the page's three locked cards sit and their access settings. */
export type PlayerLocks = { shotMap: LockProps; shotZones: LockProps; withWithout: LockProps };

/**
 * The cards below the header band, each with the slot it fills. A locked card without its numbers
 * asks for its member file in the browser when `sources` names it; without `sources` it stays locked.
 */
export function playerCards(props: PlayerPageProps, locks: PlayerLocks, sources: PlayerSources | null = null): PlacedCard[] {
  const shotMap =
    props.shotMap === null && sources ? (
      <ShotMapBlock lock={locks.shotMap} source={sources.shots} />
    ) : (
      <PlayerShotMap lock={locks.shotMap} season={props.header.card.season} data={props.shotMap} />
    );
  const shotZones =
    props.shotZones === null && sources ? (
      <ShotZonesBlock lock={locks.shotZones} source={sources.shots} />
    ) : (
      <PlayerShotZones lock={locks.shotZones} data={props.shotZones} />
    );
  const teammates =
    props.teammates === null && sources ? (
      <TeammatesBlock lock={locks.withWithout} source={sources.teammates} />
    ) : (
      <PlayerTeammates lock={locks.withWithout} data={props.teammates} />
    );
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
    { slot: "pl-domestic", card: <PlayerDomestic {...props.domestic} /> },
    { slot: "pl-teammates", card: teammates },
  ];
}
