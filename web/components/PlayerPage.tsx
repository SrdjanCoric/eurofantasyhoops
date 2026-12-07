import type { PlayerPageProps } from "@/lib/player-page";
import FoldPage from "./FoldPage";
import PlayerHeader from "./PlayerHeader";
import PlayerSlots, { type PlacedCard } from "./PlayerSlots";
import { t } from "@/lib/text";

/** One player's page: the back link, the header band, then the cards in their slots. */
export default function PlayerPage({ header, cards }: PlayerPageProps & { cards: PlacedCard[] }) {
  return (
    <FoldPage
      kind="player"
      foldAll
      className="stack"
      backlink={
        <a className="backlink" href="/#all-players">
          {t("player.back")}
        </a>
      }
    >
      <PlayerHeader {...header} />
      <PlayerSlots cards={cards} />
    </FoldPage>
  );
}
