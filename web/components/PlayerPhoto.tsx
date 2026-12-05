export type PhotoSize = "sm" | "lg" | "sq";

/** The mock-up's pixel size of each picture size, given to the image so the page does not jump. */
const PIXELS: Record<PhotoSize | "default", number> = { default: 28, sm: 22, lg: 40, sq: 40 };

/** First letter of each of the first two words of the display name, upper case. */
export function playerInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0].toUpperCase())
    .join("");
}

/**
 * A player's photo, or the initials placeholder when `src` is null. The name always stands next
 * to it, so the picture has empty alternative text and the placeholder is hidden from readers.
 * `src` is a small picture's thumbnail (`smallPhoto` in lib/player-image) or the player card's full
 * photo (`imageSrc(player.photo_file)` in lib/images).
 */
export default function PlayerPhoto({ name, src, size }: { name: string; src: string | null; size?: PhotoSize }) {
  const sized = size ? ` ${size}` : "";
  if (src === null) {
    return (
      <span className={`av ph${sized}`} aria-hidden="true">
        {playerInitials(name)}
      </span>
    );
  }
  const px = PIXELS[size ?? "default"];
  return <img className={`av${sized}`} src={src} alt="" loading="lazy" width={px} height={px} />;
}
