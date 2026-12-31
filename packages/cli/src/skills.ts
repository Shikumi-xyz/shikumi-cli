/**
 * `shikumi skills install` (ADR-0006, ADR-0009): copies the bundled skills into an agent's user
 * skills folder, or a project's. A folder holding `.shikumi-version` was installed by us and is replaced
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

/**
 * The agents we install for, and where each looks for skills (ADR-0009): a folder under the
 * user's home, and one under a project. `agents` is the shared Agent Skills folder that Codex
 * reads and Cursor, Copilot and Gemini CLI read too.
 */
export const AGENTS = {
  claude: { name: "Claude Code", user: ".claude/skills", project: ".claude/skills" },
  agents: { name: "Codex and other Agent Skills agents", user: ".agents/skills", project: ".agents/skills" },
  cursor: { name: "Cursor", user: ".cursor/skills", project: ".cursor/skills" },
  copilot: { name: "GitHub Copilot", user: ".copilot/skills", project: ".github/skills" },
  gemini: { name: "Gemini CLI", user: ".gemini/skills", project: ".gemini/skills" },
} as const;
export type Agent = keyof typeof AGENTS;
/** Another name an agent is known by. */
export const AGENT_ALIASES: Record<string, Agent> = { codex: "agents" };

/** An agent's name as typed (`claude`, `codex`, …), or undefined when we don't know it. */
export function parseAgent(name: string): Agent | undefined {
  const n = name.trim().toLowerCase();
  return Object.hasOwn(AGENTS, n) ? (n as Agent) : Object.hasOwn(AGENT_ALIASES, n) ? AGENT_ALIASES[n] : undefined;
}

/** Claude Code's user skills folder: $CLAUDE_CONFIG_DIR/skills, else ~/.claude/skills. */
export function userSkillsDir(env: NodeJS.ProcessEnv = process.env): string {
  return join(env.CLAUDE_CONFIG_DIR?.trim() || join(homedir(), ".claude"), "skills");
}

/** Where `agent` looks for skills: in `project` when given, else in the user's home. */
export function skillsDir(agent: Agent, project?: string, env: NodeJS.ProcessEnv = process.env): string {
  if (project !== undefined) return join(project, AGENTS[agent].project);
  return agent === "claude" ? userSkillsDir(env) : join(homedir(), AGENTS[agent].user);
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
