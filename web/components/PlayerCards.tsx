import PlayerFantasyPoints from "@/components/PlayerFantasyPoints";
import PlayerGames from "@/components/PlayerGames";
import PlayerPrice from "@/components/PlayerPrice";
import type { PlacedCard } from "@/components/PlayerSlots";
import type { PlayerPageProps } from "@/lib/player-page";

/** The cards below the header band, each with the slot it fills. */
export function playerCards(props: PlayerPageProps): PlacedCard[] {
  return [
    { slot: "pl-fpts", card: <PlayerFantasyPoints {...props.fantasyPoints} /> },
    { slot: "pl-price", card: <PlayerPrice {...props.price} /> },
    { slot: "pl-games", card: <PlayerGames {...props.games} /> },
  ];
}
