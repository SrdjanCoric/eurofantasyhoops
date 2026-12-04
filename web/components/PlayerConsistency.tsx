import CollapsibleSection from "@/components/CollapsibleSection";
import Tiles from "@/components/Tiles";
import { CAPTAIN_NOTE, type ConsistencyCardProps } from "@/lib/player-cards";

/** The player page's "Consistency captain" card. A collapsible section on a phone, closed at first. */
export default function PlayerConsistency({ tag, tiles, summary }: ConsistencyCardProps) {
  return (
    <CollapsibleSection
      id="pl-consistency"
      starts="closed"
      summary={summary}
      title={
        <>
          Consistency <span className="r">captain</span>
        </>
      }
      titleClassName="ct"
      headClassName="ch"
      headExtra={tag === null ? undefined : <span className={tag.className}>{tag.text}</span>}
      className="card"
    >
      <Tiles tiles={tiles} />
      <p className="foot">{CAPTAIN_NOTE}</p>
    </CollapsibleSection>
  );
}
