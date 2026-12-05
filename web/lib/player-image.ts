type Image = (file: string | null) => string | null;

/**
 * The address of a player picture shown at 64 px or smaller: the head-and-shoulders thumbnail, or
 * the full photo when there is no thumbnail, or null for the initials placeholder. Larger pictures
 * (the player page's card) use `image(player.photo_file)`.
 */
export function smallPhoto(player: { photo_file: string | null; thumb_file: string | null }, image: Image): string | null {
  return image(player.thumb_file) ?? image(player.photo_file);
}
