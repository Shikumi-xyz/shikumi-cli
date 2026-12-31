/**
 * Where Shikumi's settings live (ADR-0004): the model list and the sync key, in config files of one
 * shape, `{ "models": ["~/Code/acme/shikumi-acme"], "sync": { "apiUrl", "apiKey" } }`.
 *
 *  - the user config, `$XDG_CONFIG_HOME/shikumi/config.json` (default `~/.config/shikumi/`),
 *    which the CLI reads and writes (`shikumi key set`, `shikumi models add`).
 *
 * Functions take a list of sources (tests pass several). Each top-level field (`models`, `sync`)
 * comes whole from the first source that sets it, so a key is never paired with another file's URL. Environment variables beat both (see
 * models.ts and sync/config.ts). Relative model paths are read from the config file's directory.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

export interface ShikumiSettings {
  models?: string[];
  sync?: { apiUrl?: string; apiKey?: string };
}

/** Where settings come from, first wins. */
export interface Sources {
  files: string[];
}

export class ConfigError extends Error {}

export function userConfigPath(env: NodeJS.ProcessEnv = process.env): string {
  const base = env.XDG_CONFIG_HOME?.trim() || join(homedir(), ".config");
  return join(base, "shikumi", "config.json");
}

/** The CLI's sources: the user config. */
export const defaultSources = (env: NodeJS.ProcessEnv = process.env): Sources => ({
  files: [userConfigPath(env)],
});

/** A path for messages: the home directory as `~`. */
/** The modelled repo's checkout: `~` expanded, a relative path taken from the model directory. */
export const repoDir = (modelDir: string, path: string) => resolve(modelDir, path.replace(/^~(?=$|\/)/, homedir()));

export const tildify = (p: string) => (p.startsWith(homedir() + "/") ? "~" + p.slice(homedir().length) : p);

/** One config file, checked; a missing file is `{}`. */
export function readSettings(file: string): ShikumiSettings {
  if (!existsSync(file)) return {};
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (e) {
    throw new ConfigError(`${file}: not valid JSON (${(e as Error).message})`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new ConfigError(`${file}: must be a JSON object`);
  const { models, sync } = raw as Record<string, unknown>;
  if (models !== undefined && (!Array.isArray(models) || models.some((m) => typeof m !== "string")))
    throw new ConfigError(`${file}: "models" must be a list of directories`);
  if (sync !== undefined) {
    if (typeof sync !== "object" || sync === null || Array.isArray(sync))
      throw new ConfigError(`${file}: "sync" must be an object`);
    for (const k of ["apiUrl", "apiKey"])
      if ((sync as Record<string, unknown>)[k] !== undefined && typeof (sync as Record<string, unknown>)[k] !== "string")
        throw new ConfigError(`${file}: "sync.${k}" must be a string`);
  }
  return raw as ShikumiSettings;
}

/** The first source that sets `field`, with the file it came from. */
export function firstWith<K extends keyof ShikumiSettings>(
  sources: Sources,
  field: K,
): { value: NonNullable<ShikumiSettings[K]>; file: string } | undefined {
  for (const file of sources.files) {
    const value = readSettings(file)[field];
    if (value !== undefined) return { value: value as NonNullable<ShikumiSettings[K]>, file };
  }
  return undefined;
}

/** `~` expanded; a relative path read from `base`. */
export function expandPath(p: string, base: string): string {
  const home = p === "~" || p.startsWith("~/") ? join(homedir(), p.slice(1)) : p;
  return resolve(base, home);
}

/**
 * Change one config file, keeping its other fields. The file is written `0600` in a `0700`
 * directory, through a temp file so a crash never leaves half a file (it may hold the key).
 */
export function updateSettings(file: string, change: (s: ShikumiSettings) => ShikumiSettings): ShikumiSettings {
  const next = change(structuredClone(readSettings(file)));
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(next, null, 2) + "\n", { mode: 0o600 });
  renameSync(tmp, file);
  chmodSync(file, 0o600);
  return next;
}

/** Save the sync key (and the API URL, when given) to the user config. */
export function setKey(apiKey: string, opts: { apiUrl?: string; file?: string } = {}): string {
  const file = opts.file ?? userConfigPath();
  const key = apiKey.trim();
  if (!key.startsWith("shk_")) throw new ConfigError("The Shikumi API key should start with shk_.");
  updateSettings(file, (s) => ({
    ...s,
    sync: { ...s.sync, apiKey: key, ...(opts.apiUrl ? { apiUrl: opts.apiUrl.trim().replace(/\/+$/, "") } : {}) },
  }));
  return file;
}
