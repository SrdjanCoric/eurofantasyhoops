import type { PlayerPageProps } from "@/lib/player-page";
import FoldPage from "./FoldPage";
import PlayerHeader from "./PlayerHeader";
import PlayerSlots, { type PlacedCard } from "./PlayerSlots";

/** One player's page: the back link, the header band, then the cards in their slots. */
export default function PlayerPage({ header, cards }: PlayerPageProps & { cards: PlacedCard[] }) {
  return (
    <FoldPage
      kind="player"
      foldAll
      className="stack"
      backlink={
        <a className="backlink" href="/#all-players">
          ← Back to all players
        </a>
      }
    >
      <PlayerHeader {...header} />
      <PlayerSlots cards={cards} />
    </FoldPage>
  );
}
