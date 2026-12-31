/**
 * The `shikumi` command (ADR-0005): one binary, a subcommand each, no CLI framework. Settings come
 * from the user config (ADR-0004) and the environment.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { CHECK_USAGE, main as checkMain } from "@shikumi-xyz/core/check";
import { defaultSources, ConfigError, firstWith, setKey, tildify, userConfigPath, type Sources } from "@shikumi-xyz/core/settings";
import { client, main as pushMain, PUSH_USAGE, whoami } from "@shikumi-xyz/core/sync/push";
import { main as watchMain } from "@shikumi-xyz/core/sync/watch";
import { ISSUES_USAGE, main as issuesMain } from "@shikumi-xyz/core/issues";
import { addModel, modelDirs, removeModel, resolveModel } from "@shikumi-xyz/core/models";
import { DEFAULT_PORT, serveViewer } from "./view.ts";
import { DEFAULT_API_URL } from "@shikumi-xyz/core/sync/config";
import { installSkills, SkillsRefused, userSkillsDir } from "./skills.ts";

/** src/main.ts and dist/shikumi.js both sit one level below package.json. */
export const VERSION: string = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version;

const help = () => `shikumi ${VERSION} — model what a business does, anchored to its code

Usage:
  shikumi check ${CHECK_USAGE}
  shikumi push ${PUSH_USAGE}
  shikumi watch <project | model dir>     push on every change whose check passes
  shikumi view [<project | model dir>…] [--port <n>]
                                          the viewer on registered models (or those named),
                                          at http://127.0.0.1:${DEFAULT_PORT}/
  shikumi issues ${ISSUES_USAGE}
                                          sync GitHub issues the model tracks (needs gh)
  shikumi whoami                          which org the saved key pushes to
  shikumi key set [--api-url <url>] [--no-verify]
                                          save an API key (read from stdin, never an argument)
  shikumi models                          list registered models
  shikumi models add <model dir>          register a model, so its id works as <project>
  shikumi models remove <project | dir>
  shikumi skills install [--project] [--force]
                                          add-process and shikumi-sync, into ${tildify(userSkillsDir())}
                                          (--project: ./.claude/skills)
  shikumi help | --version

<project> is a registered model's id; a path (e.g. .) works without registering.
Settings: ${tildify(userConfigPath())} (SHIKUMI_API_KEY, SHIKUMI_API_URL and SHIKUMI_MODELS override it).`;

export interface Io {
  /** The API key for `key set`, when not read from stdin (tests). */
  readSecret?: (prompt: string) => Promise<string>;
}

/** Run one command; returns the exit code (0 ok, 1 failed, 2 usage). */
export async function run(argv: string[], io: Io = {}): Promise<number> {
  client.userAgent = `shikumi-cli/${VERSION}`;
  const sources = defaultSources();
  const [command, ...rest] = argv;
  try {
    switch (command) {
      case "check":
        return checkMain(rest, { usage: `shikumi check ${CHECK_USAGE}`, sources });
      case "push":
        if (rest.includes("--whoami")) return usage(`shikumi push ${PUSH_USAGE}`);
        return await pushMain(rest, { usage: `shikumi push ${PUSH_USAGE}`, sources });
      case "watch":
        return await watchMain(rest, { usage: "shikumi watch <project | model dir>", sources });
      case "view":
        return await view(rest, sources);
      case "issues":
        return issuesMain(rest, { usage: `shikumi issues ${ISSUES_USAGE}`, sources });
      case "whoami":
        if (rest.length) return usage("shikumi whoami");
        return await pushMain(["--whoami"], { sources });
      case "key":
        return await key(rest, sources, io);
      case "models":
        return models(rest, sources);
      case "skills":
        return skills(rest);
      case "--version":
      case "-v":
        console.log(VERSION);
        return 0;
      case undefined:
      case "help":
      case "--help":
      case "-h":
        console.log(help());
        return 0;
      default:
        console.error(`shikumi: unknown command "${command}"\n\n${help()}`);
        return 2;
    }
  } catch (e) {
    console.error(e instanceof ConfigError ? e.message : `shikumi ${command}: ${(e as Error).message}`);
    return 1;
  }
}

function usage(line: string): number {
  console.error(`usage: ${line}`);
  return 2;
}

async function key(argv: string[], sources: Sources, io: Io): Promise<number> {
  const [sub, ...flags] = argv;
  const urlAt = flags.indexOf("--api-url");
  const apiUrlFlag = urlAt >= 0 ? flags[urlAt + 1] : undefined;
  const bad = flags.some((f, i) => f !== "--no-verify" && f !== "--api-url" && (urlAt < 0 || i !== urlAt + 1));
  if (sub !== "set" || bad || (urlAt >= 0 && (!apiUrlFlag || apiUrlFlag.startsWith("--"))))
    return usage("shikumi key set [--api-url <url>] [--no-verify]   (the key comes on stdin)");

  const secret = (await (io.readSecret ?? readSecret)("Paste the API key (shk_…): ")).trim();
  if (!secret) {
    console.error("no key given");
    return 1;
  }
  if (!secret.startsWith("shk_")) throw new ConfigError("The Shikumi API key should start with shk_.");
  const file = userConfigPath();
  const apiUrl = (
    apiUrlFlag ||
    process.env.SHIKUMI_API_URL?.trim() ||
    firstWith(sources, "sync")?.value.apiUrl ||
    DEFAULT_API_URL
  ).replace(/\/+$/, "");
  if (!flags.includes("--no-verify")) {
    // Test the key before saving it, so a typo doesn't replace a working key.
    console.log(await whoami({ apiUrl, apiKey: secret, from: "the pasted key" }));
  }
  setKey(secret, { apiUrl: apiUrlFlag, file });
  console.log(`saved to ${tildify(file)}`);
  return 0;
}

const VIEW_USAGE = "shikumi view [<project | model dir>…] [--port <n>]";

async function view(argv: string[], sources: Sources): Promise<number> {
  const names: string[] = [];
  let port = DEFAULT_PORT;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--port") {
      port = Number(argv[++i]);
      if (!Number.isInteger(port) || port < 0 || port > 65535) return usage(VIEW_USAGE);
    } else if (argv[i].startsWith("-")) return usage(VIEW_USAGE);
    else names.push(argv[i]);
  }
  const models = names.length ? names.map((n) => resolveModel(n, sources)) : modelDirs(sources);
  if (!models.length) {
    console.error("No models to show. Name a model directory, or register one: shikumi models add <dir>");
    return 1;
  }
  const viewing = await serveViewer({ models, port });
  console.log(`Shikumi viewer on ${viewing.url}  (${models.map((m) => m.id).join(", ")}; Ctrl-C to stop)`);
  return new Promise<number>(() => {}); // until Ctrl-C
}

function models(argv: string[], sources: Sources): number {
  const [sub, target, ...extra] = argv;
  if (sub === undefined) {
    for (const { id, dir } of modelDirs(sources)) console.log(`${id}\t${dir}`);
    return 0;
  }
  if ((sub !== "add" && sub !== "remove") || !target || extra.length)
    return usage("shikumi models [add <model dir> | remove <project | dir>]");
  const file = userConfigPath();
  if (sub === "add") {
    const { id, dir } = addModel(target, file);
    console.log(`${id}\t${dir}  (in ${tildify(file)})`);
    return 0;
  }
  const removed = removeModel(target, file);
  if (!removed) {
    console.error(`no model "${target}" in ${tildify(file)}`);
    return 1;
  }
  console.log(`removed ${removed.id || removed.dir}`);
  return 0;
}

function skills(argv: string[]): number {
  const [sub, ...flags] = argv;
  if (sub !== "install" || flags.some((f) => f !== "--project" && f !== "--force"))
    return usage("shikumi skills install [--project] [--force]");
  const target = flags.includes("--project") ? join(process.cwd(), ".claude", "skills") : userSkillsDir();
  try {
    for (const s of installSkills({ target, version: VERSION, force: flags.includes("--force") }))
      console.log(`${s.action} ${s.name} → ${tildify(s.dir)}`);
  } catch (e) {
    if (!(e instanceof SkillsRefused)) throw e;
    console.error(e.message);
    return 1;
  }
  console.log("Restart Claude Code (or start a new session) to load them.");
  return 0;
}

/** A line from the terminal without echoing it, or all of stdin when it is piped. */
async function readSecret(prompt: string): Promise<string> {
  if (!process.stdin.isTTY) {
    let all = "";
    for await (const chunk of process.stdin) all += chunk;
    return all;
  }
  let muted = false;
  const output = new Writable({
    write(chunk, _enc, done) {
      if (!muted) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: true });
  process.stdout.write(prompt);
  muted = true;
  const line = await new Promise<string>((r) => rl.question("", r));
  rl.close();
  process.stdout.write("\n");
  return line;
}
