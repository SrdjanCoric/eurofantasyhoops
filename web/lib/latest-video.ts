// The dashboard's Latest video card. `elfantasy site-data` writes latest-video.json with the other data
// files; it is also published as a file of its own, because the next export reads it back to keep the
// video when YouTube does not answer. Imported by the build script, which Node runs directly, so this
// module imports only Node built-ins.
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";

/** Where the built site serves the file: https://eurofantasyhoops.com/data/latest-video.json. */
export const LATEST_VIDEO_PATH = "data/latest-video.json";

/** Copy the data folder's latest-video.json, unchanged, to data/latest-video.json in the site output. */
export function publishLatestVideo(dataDir: string, outDir: string): void {
  const target = path.join(outDir, LATEST_VIDEO_PATH);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(path.join(dataDir, "latest-video.json"), target);
}

/** A video's length as m:ss, or h:mm:ss from one hour up: 62 is "1:02", 3723 is "1:02:03". */
export function videoLength(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}
