/**
 * Where the models are. A model is a directory whose root holds project.json; its project id is
 * project.json → id. Shikumi finds them in:
 *
 *  SHIKUMI_MODELS (colon-separated directories), if set; else the `models` list of the first
 *  config source that has one (settings.ts): the user config `~/.config/shikumi/config.json`.
 *
 * `~` is expanded; a relative path is read from its config file's directory (from the working
 * directory for SHIKUMI_MODELS). `shikumi models` lists what it finds.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ConfigError,
  defaultSources,
  expandPath,
  firstWith,
  tildify,
  updateSettings,
  userConfigPath,
  type Sources,
} from "./settings.ts";

export interface ModelDir {
  id: string;
  dir: string;
}

/** The registered directories, expanded, and where they were registered (for messages). */
function registered(sources: Sources): { dirs: string[]; where: string } {
  const env = process.env.SHIKUMI_MODELS;
  if (env !== undefined)
    return { dirs: env.split(":").filter(Boolean).map((d) => expandPath(d, process.cwd())), where: "SHIKUMI_MODELS" };
  const found = firstWith(sources, "models");
  if (!found) return { dirs: [], where: sources.files.map(tildify).join(" or ") };
  const base = join(found.file, "..");
  return { dirs: found.value.map((d) => expandPath(d, base)), where: tildify(found.file) };
}

/** The project id a model directory declares (project.json → id). */
export function projectIdOf(dir: string): string {
  const file = join(dir, "project.json");
  if (!existsSync(file)) throw new Error(`not a Shikumi model (no project.json): ${dir}`);
  const { id } = JSON.parse(readFileSync(file, "utf8")) as { id?: unknown };
  if (typeof id !== "string" || !id) throw new Error(`${file}: no "id"`);
  return id;
}

/** Every model Shikumi knows, registered ones first. Two models with one id are an error. */
export function modelDirs(sources: Sources = defaultSources()): ModelDir[] {
  const out: ModelDir[] = [];
  for (const dir of registered(sources).dirs) {
    const id = projectIdOf(dir);
    const twin = out.find((m) => m.id === id);
    if (twin?.dir === dir) continue;
    if (twin) throw new Error(`two models with id "${id}": ${twin.dir} and ${dir}`);
    out.push({ id, dir });
  }
  return out;
}

/** A model's directory from a project id, or from a path to the model directory itself. */
export function resolveModel(idOrPath: string, sources: Sources = defaultSources()): ModelDir {
  if (idOrPath.includes("/") || idOrPath.startsWith("~") || idOrPath.startsWith(".")) {
    const dir = expandPath(idOrPath, process.cwd());
    return { id: projectIdOf(dir), dir };
  }
  const known = modelDirs(sources);
  const found = known.find((m) => m.id === idOrPath);
  if (found) return found;
  throw new Error(
    `no model "${idOrPath}" (known: ${known.map((m) => m.id).join(", ") || "none"}). ` +
      `Give its directory, or register it in ${registered(sources).where} → models.`,
  );
}

/**
 * Register a model directory in a config file (default: the user config). Returns its id.
 * Refuses a second model with the same id; registering the same directory again is a no-op.
 */
export function addModel(dir: string, file: string = userConfigPath()): ModelDir {
  const abs = expandPath(dir, process.cwd());
  const id = projectIdOf(abs);
  updateSettings(file, (s) => {
    const list = s.models ?? [];
    const base = join(file, "..");
    for (const d of list) {
      const other = expandPath(d, base);
      if (other === abs) return s;
      if (existsSync(join(other, "project.json")) && projectIdOf(other) === id)
        throw new ConfigError(`${tildify(file)} already has a model "${id}": ${other}`);
    }
    return { ...s, models: [...list, abs] };
  });
  return { id, dir: abs };
}

/** Unregister a model, by id or directory, from a config file. Returns what it removed, or null. */
export function removeModel(idOrDir: string, file: string = userConfigPath()): ModelDir | null {
  let removed: ModelDir | null = null;
  const base = join(file, "..");
  const asPath = expandPath(idOrDir, process.cwd());
  updateSettings(file, (s) => {
    const keep = (s.models ?? []).filter((d) => {
      const dir = expandPath(d, base);
      const id = existsSync(join(dir, "project.json")) ? projectIdOf(dir) : undefined;
      if (removed || (dir !== asPath && id !== idOrDir)) return true;
      removed = { id: id ?? "", dir };
      return false;
    });
    return { ...s, models: keep };
  });
  return removed;
}
