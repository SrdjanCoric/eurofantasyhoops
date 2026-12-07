// The status file the hourly check (`elfantasy due`) reads from the live site: what the site already
// has. `elfantasy site-data` writes status.json with the other data files; the build also publishes it
// as a file of its own. Imported by the build script, which Node runs directly, so this module imports
// only Node built-ins.
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";

/** Where the built site serves the file: https://eurofantasyhoops.com/status.json. */
export const STATUS_PATH = "status.json";

/** Copy the data folder's status.json, unchanged, to status.json in the site output. */
export function publishStatus(dataDir: string, outDir: string): void {
  const target = path.join(outDir, STATUS_PATH);
  mkdirSync(path.dirname(target), { recursive: true });
  copyFileSync(path.join(dataDir, "status.json"), target);
}
