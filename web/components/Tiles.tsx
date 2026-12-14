import type { Tile } from "@/lib/player-cards";

const TONE = { pos: "pos-t", neg: "neg" } as const;

/** A tile that opens a panel: which one, whether the panel is open, and the panel's id. */
export type TileToggle = { index: number; open: boolean; controls: string; onToggle: () => void };

function Arrow() {
  return (
    <svg className="tap-chev" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 9l6 6 6-6" />
    </svg>
  );
}

/** The mock-up's stat tiles: two columns of value above label; a wide tile spans both. With `toggle`, that tile is a button. */
export default function Tiles({ tiles, toggle }: { tiles: Tile[]; toggle?: TileToggle }) {
  return (
    <div className="tiles">
      {tiles.map((t, i) => {
        const className = t.wide ? "tile wide" : "tile";
        const value = <b className={t.tone ? TONE[t.tone] : undefined}>{t.value}</b>;
        if (toggle?.index === i)
          return (
            <button
              key={t.label}
              type="button"
              className={`${className} tap`}
              aria-expanded={toggle.open}
              aria-controls={toggle.controls}
              onClick={toggle.onToggle}
            >
              {/* The space keeps the value and the label apart in the button's spoken name. */}
              {value} <span>{t.label}</span>
              <Arrow />
            </button>
          );
        return (
          <div key={t.label} className={className}>
            {value}
            <span>{t.label}</span>
          </div>
        );
      })}
    </div>
  );
}
