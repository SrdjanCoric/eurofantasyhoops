// The news feed of injury status changes. `elfantasy site-data` writes news.json with the other data
// files; unlike them it is published as a file of its own, because the next export reads it back as
// its previous state and the owner's X agent reads it for news to post. Imported by the build
// script, which Node runs directly, so this module imports only Node built-ins.
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";

/** Where the built site serves the feed: https://eurofantasyhoops.com/data/news.json. */
export const NEWS_PATH = "data/news.json";

/** Copy the data folder's news.json, unchanged, to data/news.json in the site output. */
export function publishNews(dataDir: string, outDir: string): void {
  const target = path.join(outDir, NEWS_PATH);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(path.join(dataDir, "news.json"), target);
}

/** Where the built site serves the injury list: https://eurofantasyhoops.com/data/injuries.json. */
export const INJURIES_PATH = "data/injuries.json";

/** Copy the data folder's injuries.json, unchanged, to data/injuries.json in the site output.
 * The hourly injury check compares a fresh build with this published copy. */
export function publishInjuries(dataDir: string, outDir: string): void {
  const target = path.join(outDir, INJURIES_PATH);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(path.join(dataDir, "injuries.json"), target);
}
