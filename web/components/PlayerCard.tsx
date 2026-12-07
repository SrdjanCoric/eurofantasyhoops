"use client";

import { useRef, useState, type PointerEvent } from "react";
import { reducedMotion } from "@/lib/fold";
import type { PlayerCardProps } from "@/lib/player-page";
import ClubCrest from "./ClubCrest";
import PlayerPhoto from "./PlayerPhoto";
import { AS_WRITTEN, t } from "@/lib/text";

const TILT = ["--tx", "--ty", "--sc"];

/**
 * The trading card of the player page's header band: a button whose pressed state shows the back.
 * The turn itself is the stylesheet's; the pointer tilts the card a little, except when the
 * visitor asked for less motion. Without scripts the front shows.
 */
export default function PlayerCard(card: PlayerCardProps) {
  const [back, setBack] = useState(false);
  const tilt = useRef<HTMLSpanElement>(null);

  const lean = (ev: PointerEvent<HTMLButtonElement>) => {
    const el = tilt.current;
    if (!el || reducedMotion()) return;
    const r = ev.currentTarget.getBoundingClientRect();
    const px = (ev.clientX - r.left) / r.width - 0.5;
    const py = (ev.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--ty", `${(px * 14).toFixed(1)}deg`);
    el.style.setProperty("--tx", `${(-py * 12).toFixed(1)}deg`);
    el.style.setProperty("--sc", "1.025");
  };
  const settle = () => {
    for (const key of TILT) tilt.current?.style.removeProperty(key);
  };

  return (
    <button
      className="pcard flip"
      type="button"
      aria-pressed={back}
      aria-label={t(back ? "player.card.toFront" : "player.card.toBack", { name: card.name })}
      onClick={() => setBack((b) => !b)}
      onPointerMove={lean}
      onPointerLeave={settle}
    >
      <span className="pc-tilt" ref={tilt}>
        <span className="pc-turn">
          <span className="pc-face pc-front">
            <span className="no">{card.number}</span>
            <span className="ps">{card.position}</span>
            <span className="cr">
              <ClubCrest abbreviation={card.clubAbbreviation} src={card.crest} />
            </span>
            <span className="pc-photo">
              <PlayerPhoto name={card.name} src={card.photo} />
            </span>
            <span className="pc-bot">
              {/* The name parts come from his own file, as written. */}
              {card.firstNames !== null && (
                <span className="fn" {...{ [AS_WRITTEN]: "" }}>
                  {card.firstNames}
                </span>
              )}
              <span className="ln2" {...{ [AS_WRITTEN]: "" }}>
                {card.surname}
              </span>
              <span className="st">
                {card.front.map(({ label, value }) => (
                  <b key={label}>
                    {value}
                    <small>{label}</small>
                  </b>
                ))}
              </span>
            </span>
          </span>
          <span className="pc-face pc-back">
            <span className="pb-s">{t("player.card.season", { season: card.season })}</span>
            <span className="pb-n">{card.name}</span>
            <span className="pb-c">
              {card.club}
              {card.left && (
                <>
                  {" "}
                  <small className="left-club">{t("player.left")}</small>
                </>
              )}
              {" · "}
              <span {...{ [AS_WRITTEN]: "" }}>{card.country}</span>
            </span>
            <span className="pb-g">
              {card.back.map(({ label, value }) => (
                <span key={label}>
                  <b>{value}</b>
                  <small>{label}</small>
                </span>
              ))}
            </span>
          </span>
        </span>
      </span>
    </button>
  );
}
