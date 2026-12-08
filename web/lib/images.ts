// Player photos, club crests, the news items' pictures for X and the latest video's cover. `elfantasy site-data` saves them
// into the data folder; the build only copies the ones the data names into out/, and never touches
// the network. Imported by
// the build scripts, which Node runs directly, so this module imports only Node built-ins and
// packages.
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { checkSiteData, siteDataDir } from "./site-data.ts";

export const IMAGES_SETTING = "EFH_IMAGES";

export class ImagesSettingError extends Error {}

/** Whether images are shown: EFH_IMAGES not set or "on". "off" shows placeholders everywhere. */
export function imagesEnabled(value: string | undefined = process.env[IMAGES_SETTING]): boolean {
  if (value === undefined || value === "on") return true;
  if (value === "off") return false;
  throw new ImagesSettingError(
    `${IMAGES_SETTING} must be 'on' or 'off' (or not set, which means on), not '${value}'`,
  );
}

const isFile = (file: string) => existsSync(file) && statSync(file).isFile();

/** The site address of a `photo_file`, `thumb_file` or `crest_file`, or null when the page shows the placeholder. */
export function imageSrc(file: string | null, dataDir: string = siteDataDir()): string | null {
  if (!imagesEnabled() || file === null || !isFile(path.join(dataDir, file))) return null;
  return `/${file}`;
}

/** Every image file the data names, whether or not it exists. */
function namedImages(dataDir: string): string[] {
  const read = (name: string) => JSON.parse(readFileSync(path.join(dataDir, name), "utf8"));
  const photos = (read("players.json").players as { photo_file: string | null; thumb_file: string | null }[]).flatMap((p) => [
    p.photo_file,
    p.thumb_file,
  ]);
  const crests = (read("clubs.json").clubs as { crest_file: string | null }[]).map((c) => c.crest_file);
  const news = (read("news.json").items as { image: string | null }[]).map((item) => item.image);
  const video = (read("latest-video.json").video as { cover: string } | null)?.cover ?? null;
  return [...photos, ...crests, ...news, video].filter((file): file is string => file !== null);
}

/**
 * Copies into `outDir` exactly the image files the data names and the data folder holds, at the
 * same relative path, and returns them sorted. A left-over file named by no field is never copied.
 */
export function copyImages(dataDir: string, outDir: string): string[] {
  if (!imagesEnabled()) return [];
  // The schema's path patterns keep every named file inside images/ of the data folder.
  const problems = checkSiteData(dataDir);
  if (problems.length > 0) throw new Error(`Site data in ${dataDir} failed the check:\n${problems.join("\n")}`);
  const copied = namedImages(dataDir)
    .filter((file) => isFile(path.join(dataDir, file)))
    .sort();
  for (const file of copied) {
    mkdirSync(path.dirname(path.join(outDir, file)), { recursive: true });
    copyFileSync(path.join(dataDir, file), path.join(outDir, file));
  }
  return copied;
}
