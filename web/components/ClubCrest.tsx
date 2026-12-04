export type CrestSize = "sm" | "md" | "lg";

/** The first two letters of the club abbreviation the site shows (OLY gives OL). */
export function clubInitials(abbreviation: string): string {
  return Array.from(abbreviation).slice(0, 2).join("");
}

/**
 * A club's crest on the light tile, or the initials placeholder on the neutral tile when `src` is
 * null. The club name always stands next to it, so the picture has empty alternative text and the
 * placeholder is hidden from readers. `src` comes from `imageSrc(club.crest_file)` in lib/images;
 * `abbreviation` is the club's `fantasy_code`.
 */
export default function ClubCrest({
  abbreviation,
  src,
  size,
}: {
  abbreviation: string;
  src: string | null;
  size?: CrestSize;
}) {
  const sized = size ? ` ${size}` : "";
  if (src === null) {
    return (
      <span className={`crest ph${sized}`} aria-hidden="true">
        {clubInitials(abbreviation)}
      </span>
    );
  }
  return <img className={`crest${sized}`} src={src} alt="" loading="lazy" />;
}
