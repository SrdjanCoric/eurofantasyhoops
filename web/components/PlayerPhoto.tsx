export type PhotoSize = "sm" | "lg" | "sq";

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
 * `src` comes from `imageSrc(player.photo_file)` in lib/images.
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
  return <img className={`av${sized}`} src={src} alt="" loading="lazy" />;
}
