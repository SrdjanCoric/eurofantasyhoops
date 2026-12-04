import type { Tile } from "@/lib/player-cards";

const TONE = { pos: "pos-t", neg: "neg" } as const;

/** The mock-up's stat tiles: two columns of value above label; a wide tile spans both. */
export default function Tiles({ tiles }: { tiles: Tile[] }) {
  return (
    <div className="tiles">
      {tiles.map((t) => (
        <div key={t.label} className={t.wide ? "tile wide" : "tile"}>
          <b className={t.tone ? TONE[t.tone] : undefined}>{t.value}</b>
          <span>{t.label}</span>
        </div>
      ))}
    </div>
  );
}
