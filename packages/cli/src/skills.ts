/**
 * `shikumi skills install` (ADR-0006): copies the bundled Claude Code skills into the user's skills
 * folder, or a project's. A folder holding `.shikumi-version` was installed by us and is replaced
 * (that is how users update); any other folder of the same name is someone else's and is left
 * alone unless --force.
 */
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** The skills the package ships; skills/ at the repo root is their one source (ADR-0006). */
export const SHIPPED = ["add-process", "shikumi-sync"] as const;
export const MARKER = ".shikumi-version";

/**
 * Where the bundled skills are: the package's skills/ (copied there by the build), or, when
 * running from src/ in the repo, the repo's skills/, so a stale build is never used.
 */
export function bundledSkillsDir(moduleUrl: string = import.meta.url): string {
  const here = fileURLToPath(new URL(".", moduleUrl));
  return here.endsWith("/src/") ? join(here, "..", "..", "..", "skills") : join(here, "..", "skills");
}

/** Claude Code's user skills folder: $CLAUDE_CONFIG_DIR/skills, else ~/.claude/skills. */
export function userSkillsDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), ".claude"), "skills");
}

export interface Installed {
  name: string;
  dir: string;
  action: "installed" | "replaced" | "overwritten";
}

export class SkillsRefused extends Error {
  constructor(public folders: string[]) {
    super(
      `not ours, left alone (no ${MARKER}): ${folders.join(", ")}. ` +
        "Move them away, or pass --force to replace them.",
    );
  }
}

/** Install every shipped skill into `target`; all or nothing when a folder isn't ours. */
export function installSkills(opts: { target: string; version: string; force?: boolean; from?: string }): Installed[] {
  const from = opts.from ?? bundledSkillsDir();
  for (const name of SHIPPED)
    if (!existsSync(join(from, name, "SKILL.md"))) throw new Error(`skill ${name} is missing from ${from}`);
  const plan = SHIPPED.map((name) => {
    const dir = join(opts.target, name);
    const action: Installed["action"] = !existsSync(dir)
      ? "installed"
      : existsSync(join(dir, MARKER))
        ? "replaced"
        : "overwritten";
    return { name, dir, action };
  });
  const theirs = plan.filter((p) => p.action === "overwritten").map((p) => p.dir);
  if (theirs.length && !opts.force) throw new SkillsRefused(theirs);
  mkdirSync(opts.target, { recursive: true });
  for (const p of plan) {
    rmSync(p.dir, { recursive: true, force: true });
    cpSync(join(from, p.name), p.dir, { recursive: true });
    writeFileSync(join(p.dir, MARKER), `${opts.version}\n`);
  }
  return plan;
}
