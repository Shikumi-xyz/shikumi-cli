/**
 * shikumi push <project | model dir> [--no-check]
 * shikumi whoami        which org the configured key pushes to (tests a key, uploads nothing)
 *
 * Runs the local check, then sends the model folder to Shikumi as the project's next version
 * (the project is found, or made, by project.json → id in the key's org). Prints the version
 * and a link, or "no changes". The check's result travels with the upload and shows on the
 * versions page; a failing check still pushes (ADR-0003). Credentials: ./config.ts.
 */
import { checkModel, checkSummary } from "../check.ts";
import { resolveModel } from "../models.ts";
import { collect } from "./collect.ts";
import { defaultSources, type Sources } from "../settings.ts";
import { ConfigError, syncConfig, type SyncConfig } from "./config.ts";

export type CheckSummary = ReturnType<typeof checkSummary>;

/**
 * Run the check on a model directory, in process (ADR-0003). Throws when it can't finish (a file
 * that isn't JSON), with the reason.
 */
export function runCheck(dir: string): CheckSummary {
  return checkSummary(checkModel(dir));
}

/** Sent as User-Agent on every request; the CLI sets `shikumi-cli/<version>`. */
export const client = { userAgent: "shikumi-scripts" };

export type PushOutcome =
  | {
      kind: "pushed";
      project: { id: string; name: string };
      version: number;
      created: boolean;
      projectCreated: boolean;
      ignored: string[];
      url: string;
    }
  | { kind: "refused"; status: number; message: string; errors: string[] };

/** POST the files to /api/v1/push. Network failures throw; HTTP refusals come back as `refused`. */
export async function sendPush(
  config: SyncConfig,
  files: Record<string, unknown>,
  check: CheckSummary | null,
): Promise<PushOutcome> {
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}/api/v1/push`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": client.userAgent,
      },
      body: JSON.stringify({ files, check }),
    });
  } catch (e) {
    throw new Error(`can't reach ${config.apiUrl}: ${(e as Error).cause ?? (e as Error).message}`);
  }
  const body = (await res.json().catch(() => ({}))) as Record<string, any>;
  if (res.ok)
    return {
      kind: "pushed",
      project: body.project,
      version: body.version.number,
      created: body.created,
      projectCreated: body.project_created,
      ignored: body.ignored ?? [],
      url: body.url,
    };
  const detail = body.detail;
  if (res.status === 401)
    return {
      kind: "refused",
      status: 401,
      message: `the API key (from ${config.from}) was refused: revoked or mistyped`,
      errors: [],
    };
  if (typeof detail === "string") return { kind: "refused", status: res.status, message: detail, errors: [] };
  if (detail && typeof detail.message === "string")
    return { kind: "refused", status: res.status, message: detail.message, errors: detail.errors ?? [] };
  return { kind: "refused", status: res.status, message: res.statusText || `HTTP ${res.status}`, errors: [] };
}

/** The org and key a config pushes with (GET /api/v1/push/whoami). */
export async function whoami(config: SyncConfig): Promise<string> {
  let res: Response;
  try {
    res = await fetch(`${config.apiUrl}/api/v1/push/whoami`, {
      headers: { Authorization: `Bearer ${config.apiKey}`, "User-Agent": client.userAgent },
    });
  } catch (e) {
    throw new Error(`can't reach ${config.apiUrl}: ${(e as Error).cause ?? (e as Error).message}`);
  }
  if (res.status === 401) throw new Error(`the API key (from ${config.from}) was refused: revoked or mistyped`);
  if (!res.ok) throw new Error(`${config.apiUrl} answered ${res.status}`);
  const body = (await res.json()) as { org: { name: string }; key: { label: string; preview: string } };
  return `${config.apiUrl} · org ${body.org.name} · key "${body.key.label}" (${body.key.preview}, from ${config.from})`;
}

/** One line for a finished push. */
export function describe(outcome: PushOutcome, check: CheckSummary | null): string {
  if (outcome.kind === "refused")
    return [`push refused (${outcome.status}): ${outcome.message}`, ...outcome.errors.map((e) => `  ✖ ${e}`)].join(
      "\n",
    );
  const checked = check ? (check.ok ? `check OK · ${check.warnings} warning(s)` : `check FAILED · ${check.errors} error(s)`) : "not checked";
  if (!outcome.created) return `no changes (v${outcome.version}) · ${outcome.project.name}`;
  const parts = [
    `v${outcome.version}${outcome.projectCreated ? " · new project" : ""} · ${outcome.project.name}`,
    checked,
  ];
  if (outcome.ignored.length) parts.push(`${outcome.ignored.length} file(s) ignored`);
  parts.push(outcome.url);
  return parts.join(" · ");
}

export interface PushOptions {
  check: boolean;
  config?: SyncConfig;
}

/** Check (unless told not to), collect and push one model directory. */
export async function pushModel(
  dir: string,
  opts: PushOptions,
): Promise<{ outcome: PushOutcome; check: CheckSummary | null }> {
  const config = opts.config ?? syncConfig();
  let check: CheckSummary | null = null;
  if (opts.check) {
    try {
      check = runCheck(dir);
    } catch (e) {
      throw new Error(`the check didn't finish, so nothing was pushed (--no-check skips it): ${(e as Error).message}`);
    }
  }
  const { files, unreadable } = collect(dir);
  if (unreadable.length) throw new Error(`files that aren't valid JSON, so nothing was pushed:\n  ${unreadable.join("\n  ")}`);
  return { outcome: await sendPush(config, files, check), check };
}

export const PUSH_USAGE = "<project | model dir> [--no-check]";

/** `push <project | model dir> [--no-check]` or `push --whoami`: prints the outcome, returns the exit code. */
export async function main(
  argv: string[],
  {
    usage = `shikumi push ${PUSH_USAGE}  ·  shikumi whoami`,
    sources = defaultSources(),
  }: { usage?: string; sources?: Sources } = {},
): Promise<number> {
  const [target, ...flags] = argv;
  if (target === "--whoami" && !flags.length) {
    try {
      console.log(await whoami(syncConfig(process.env, sources)));
      return 0;
    } catch (e) {
      console.error((e as Error).message);
      return 1;
    }
  }
  if (!target || target.startsWith("--") || flags.some((f) => f !== "--no-check")) {
    console.error(`usage: ${usage}`);
    return 2;
  }
  try {
    const { dir } = resolveModel(target, sources);
    const { outcome, check } = await pushModel(dir, {
      check: !flags.includes("--no-check"),
      config: syncConfig(process.env, sources),
    });
    console.log(describe(outcome, check));
    return outcome.kind === "pushed" ? 0 : 1;
  } catch (e) {
    console.error(e instanceof ConfigError ? e.message : `push failed: ${(e as Error).message}`);
    return 1;
  }
}
