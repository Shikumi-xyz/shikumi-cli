/**
 * The files a push sends: every `.json` under the model directory, by its relative POSIX path,
 * parsed. Dot-directories (`.git`, `.claude`…) and `node_modules` are skipped. The API keeps
 * only the paths that belong to a model and lists the rest as ignored (ADR-0002).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

export interface Collected {
  files: Record<string, unknown>;
  /** "<path>: <reason>" for each .json that doesn't parse; a push refuses to send them. */
  unreadable: string[];
}

/** Whether a path under the model (relative, any separator) is one a push would send. */
export function isModelPath(rel: string): boolean {
  const parts = rel.split(/[\\/]/);
  if (parts.some((p) => p.startsWith(".") || p === "node_modules")) return false;
  return rel.endsWith(".json");
}

export function collect(dir: string): Collected {
  const out: Collected = { files: {}, unreadable: [] };
  const walk = (at: string) => {
    for (const entry of readdirSync(at, { withFileTypes: true })) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      const full = join(at, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith(".json")) {
        const rel = relative(dir, full).split(sep).join("/");
        try {
          out.files[rel] = JSON.parse(readFileSync(full, "utf8"));
        } catch (e) {
          out.unreadable.push(`${rel}: ${(e as Error).message}`);
        }
      }
    }
  };
  walk(dir);
  return out;
}
