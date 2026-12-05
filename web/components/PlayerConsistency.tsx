import CollapsibleSection from "@/components/CollapsibleSection";
import Tiles from "@/components/Tiles";
import type { ConsistencyCardProps } from "@/lib/player-cards";

/** The player page's "Consistency" card. A collapsible section on a phone, closed at first. */
export default function PlayerConsistency({ tiles, summary }: ConsistencyCardProps) {
  return (
    <CollapsibleSection id="pl-consistency" starts="closed" summary={summary} title="Consistency" titleClassName="ct" headClassName="ch" className="card">
      <Tiles tiles={tiles} />
    </CollapsibleSection>
  );
}
