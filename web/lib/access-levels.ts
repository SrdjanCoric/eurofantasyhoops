// Reads access-levels.json, the one settings file that says which blocks of the site are locked,
// and checks it against its schema and against the files of a site-data export. Imported by the
// build check script, which Node runs directly, so this module imports only Node built-ins and packages.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import { BLOCK_IDS, higherLevel, type BlockAccess, type BlockId, type LockLevel } from "./access.ts";

export type AccessBlock = BlockAccess & { files: string[] };
export type AccessLevels = { blocks: Record<string, AccessBlock> };

const NAME = "access-levels.json";

/** The settings file at the top of the repository; relative to web/, the working directory of every build. */
export function accessLevelsFile(): string {
  return path.resolve("..", NAME);
}

function schemaFile(): string {
  return path.resolve("..", "schemas", "access-levels.schema.json");
}

/** The settings and the faults of the file itself (schema, a missing block, a block the site does not have). */
function load(file: string): { settings: AccessLevels | null; problems: string[] } {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    return { settings: null, problems: [`${NAME}: cannot be read (${(error as Error).message})`] };
  }
  const validate = new Ajv2020({ allErrors: false }).compile(JSON.parse(readFileSync(schemaFile(), "utf8")));
  if (!validate(value)) {
    const error = validate.errors?.[0];
    const extra = error?.keyword === "additionalProperties" ? ` ('${String(error.params.additionalProperty)}')` : "";
    return { settings: null, problems: [`${NAME}: at ${error?.instancePath || "/"} ${error?.message}${extra}`] };
  }
  const settings = value as AccessLevels;
  const known = new Set<string>(BLOCK_IDS);
  const problems = [
    ...BLOCK_IDS.filter((id) => !(id in settings.blocks)).map(
      (id) => `${NAME}: block ${id} is missing; a locked block cannot be made public by deleting its entry`,
    ),
    ...Object.keys(settings.blocks)
      .filter((id) => !known.has(id))
      .map((id) => `${NAME}: block ${id} is not a block of the site`),
  ];
  return { settings, problems };
}

/** The checked settings; throws when the file breaks its own rules. */
export function readAccessLevels(file: string = accessLevelsFile()): AccessLevels {
  const { settings, problems } = load(file);
  if (settings === null || problems.length > 0) throw new Error(problems.join("\n"));
  return settings;
}

/** The level and label of one block, as the page draws its lock. */
export function blockAccess(id: BlockId, file: string = accessLevelsFile()): BlockAccess {
  const { level, label } = readAccessLevels(file).blocks[id];
  return { level, label };
}

/** Whether a path under the export ("member/shots/x.json") matches a file or pattern; * stays within one name. */
function matches(pattern: string, file: string): boolean {
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join("[^/]*");
  return new RegExp(`^${source}$`).test(file);
}

/** The level a member file needs: the highest of the blocks that claim it, or null when none does. */
export function fileLevel(file: string, settingsFile: string = accessLevelsFile()): LockLevel | null {
  const claiming = Object.values(readAccessLevels(settingsFile).blocks).filter((b) => b.files.some((p) => matches(p, file)));
  return claiming.reduce<LockLevel | null>((level, b) => (level === null ? b.level : higherLevel(level, b.level)), null);
}

/** Every file under the export's member/ folder, as "member/<path>", in name order. */
function memberFiles(dataDir: string): string[] {
  const walk = (dir: string, prefix: string): string[] =>
    readdirSync(dir)
      .sort()
      .flatMap((name) => {
        const full = path.join(dir, name);
        return statSync(full).isDirectory() ? walk(full, `${prefix}${name}/`) : [`${prefix}${name}`];
      });
  const root = path.join(dataDir, "member");
  return existsSync(root) ? walk(root, "member/") : [];
}

/**
 * Checks the settings file and the export together. Returns one line per fault: the settings file's
 * own faults, each block whose file or pattern matches nothing in the export, then each member
 * file no block claims. An empty list means the build may go on.
 */
export function checkAccessLevels(dataDir: string, file: string = accessLevelsFile()): string[] {
  const { settings, problems } = load(file);
  if (settings === null) return problems;
  const files = memberFiles(dataDir);
  const patterns = Object.entries(settings.blocks).flatMap(([id, block]) => block.files.map((pattern) => ({ id, pattern })));
  return [
    ...problems,
    ...patterns
      .filter(({ pattern }) => !files.some((f) => matches(pattern, f)))
      .map(({ id, pattern }) => `${NAME}: block ${id}: ${pattern} matches no file in the export`),
    ...files.filter((f) => !patterns.some(({ pattern }) => matches(pattern, f))).map((f) => `${f}: no block of ${NAME} claims this file`),
  ];
}
