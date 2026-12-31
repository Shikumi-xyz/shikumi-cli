import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { makeShop } from "@shikumi-xyz/core/fixture";
import { parseSkillsArgs, run, VERSION } from "./main.ts";

const KEY = "shk_" + "c".repeat(43);

// A stub API that knows one key and records the last request.
let last: { url?: string; auth?: string; agent?: string; body?: any } = {};
const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  last = { url: req.url, auth: req.headers.authorization, agent: req.headers["user-agent"], body: JSON.parse(raw || "{}") };
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  if (req.headers.authorization !== `Bearer ${KEY}`) return send(401, { detail: "Not authenticated" });
  if (req.url === "/api/v1/push/whoami")
    return send(200, { org: { id: "o1", name: "Acme" }, key: { label: "Laptop", preview: "shk_ccc…" } });
  if (req.url === "/api/v1/push")
    return send(200, {
      project: { id: "p1", name: "Web shop" },
      version: { number: 1 },
      created: true,
      project_created: true,
      ignored: [],
      url: "http://web/p/p1",
    });
  send(404, { detail: "Not found" });
});
let apiUrl = "";
const saved = { ...process.env };
before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  apiUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
  process.env = saved;
});

let xdg = "";
const config = () => join(xdg, "shikumi", "config.json");
beforeEach(() => {
  // A fresh user config per test; nothing from this machine's environment.
  xdg = mkdtempSync(join(tmpdir(), "shikumi-cli-"));
  process.env = { ...saved, XDG_CONFIG_HOME: xdg };
  for (const k of ["SHIKUMI_API_KEY", "SHIKUMI_API_URL", "SHIKUMI_MODELS", "CLAUDE_CONFIG_DIR"]) delete process.env[k];
  last = {};
});

/** Run the CLI, capturing what it prints. */
async function cli(argv: string[], secret?: string) {
  const out: string[] = [];
  const log = console.log;
  const err = console.error;
  console.log = (...a: unknown[]) => out.push(a.join(" "));
  console.error = (...a: unknown[]) => out.push(a.join(" "));
  try {
    const code = await run(argv, { readSecret: async () => secret ?? "" });
    return { code, out: out.join("\n") };
  } finally {
    console.log = log;
    console.error = err;
  }
}

test("help, version, unknown commands", async () => {
  assert.deepEqual(await cli(["--version"]), { code: 0, out: VERSION });
  const help = await cli([]);
  assert.equal(help.code, 0);
  assert.match(help.out, /shikumi check <project \| model dir>/);
  assert.match(help.out, new RegExp(join(xdg, "shikumi", "config.json").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  const bad = await cli(["frobnicate"]);
  assert.equal(bad.code, 2);
  assert.match(bad.out, /unknown command "frobnicate"/);
});

test("check takes a path, or a model registered with models add", async () => {
  const shop = makeShop();
  const byPath = await cli(["check", shop.model]);
  assert.equal(byPath.code, 0, byPath.out);
  assert.match(byPath.out, /^Shikumi check · Web shop @ main/);

  assert.equal((await cli(["check", "web-shop"])).code, 2, "not registered yet");
  const added = await cli(["models", "add", shop.model]);
  assert.equal(added.code, 0, added.out);
  assert.equal((await cli(["models"])).out, `web-shop\t${shop.model}`);
  assert.equal((await cli(["check", "web-shop", "--json"])).code, 0);
  assert.equal(statSync(config()).mode & 0o777, 0o600);

  assert.equal((await cli(["models", "remove", "web-shop"])).code, 0);
  assert.equal((await cli(["models", "remove", "web-shop"])).code, 1);
  assert.equal((await cli(["models", "frob"])).code, 2);
});

test("key set verifies the key, then saves it; a refused key is not saved", async () => {
  const bad = await cli(["key", "set", "--api-url", apiUrl], "shk_wrong");
  assert.equal(bad.code, 1);
  assert.match(bad.out, /refused/);
  assert.throws(() => statSync(config()));

  const ok = await cli(["key", "set", "--api-url", `${apiUrl}/`], `${KEY}\n`);
  assert.equal(ok.code, 0, ok.out);
  assert.match(ok.out, /org Acme/);
  assert.deepEqual(JSON.parse(readFileSync(config(), "utf8")), { sync: { apiKey: KEY, apiUrl } });
  assert.equal(statSync(config()).mode & 0o777, 0o600);

  assert.equal((await cli(["key", "set", "--no-verify"], "wgl_nope")).code, 1);
  assert.equal((await cli(["key", "set"], "")).code, 1);
  assert.equal((await cli(["key", "set", KEY])).code, 2, "the key is never an argument");
  assert.equal((await cli(["key"])).code, 2);
});

test("whoami and push use the saved key, and say who is calling", async () => {
  assert.match((await cli(["whoami"])).out, /No Shikumi API key/);
  await cli(["key", "set", "--api-url", apiUrl, "--no-verify"], KEY);
  assert.equal(last.url, undefined, "--no-verify makes no request");

  const who = await cli(["whoami"]);
  assert.equal(who.code, 0, who.out);
  assert.match(who.out, /org Acme · key "Laptop"/);
  assert.equal(last.agent, `shikumi-cli/${VERSION}`);

  const shop = makeShop();
  const pushed = await cli(["push", shop.model]);
  assert.equal(pushed.code, 0, pushed.out);
  assert.match(pushed.out, /^v1 · new project · Web shop · check OK/);
  assert.equal(last.url, "/api/v1/push");
  assert.equal(last.body.check.ok, true);
  assert.equal((await cli(["push", shop.model, "--whoami"])).code, 2);
  assert.equal((await cli(["push"])).code, 2);
});

test("skills install goes to $CLAUDE_CONFIG_DIR/skills, or ./.claude/skills with --project", async () => {
  const claude = mkdtempSync(join(tmpdir(), "shikumi-claude-"));
  process.env.CLAUDE_CONFIG_DIR = claude;
  const user = await cli(["skills", "install"]);
  assert.equal(user.code, 0, user.out);
  assert.match(user.out, /installed add-process/);
  assert.equal(readFileSync(join(claude, "skills", "shikumi-sync", ".shikumi-version"), "utf8"), `${VERSION}\n`);
  assert.match((await cli(["skills", "install"])).out, /replaced add-process/);

  const project = mkdtempSync(join(tmpdir(), "shikumi-project-"));
  const cwd = process.cwd();
  process.chdir(project);
  try {
    assert.equal((await cli(["skills", "install", "--project"])).code, 0);
  } finally {
    process.chdir(cwd);
  }
  assert.ok(statSync(join(project, ".claude", "skills", "add-process", "SKILL.md")).isFile());
  assert.equal((await cli(["skills"])).code, 2);
  assert.equal((await cli(["skills", "install", "--everywhere"])).code, 2);
  assert.equal((await cli(["skills", "install", "--agent", "vim"])).code, 2);
  assert.equal((await cli(["skills", "install", "--project", join(project, "missing")])).code, 1);
});

test("skills install --project <dir> --agent puts each agent's copy in its own folder", async () => {
  const project = mkdtempSync(join(tmpdir(), "shikumi-project-"));
  const r = await cli(["skills", "install", "--project", project, "--agent", "claude,codex,copilot"]);
  assert.equal(r.code, 0, r.out);
  for (const d of [".claude/skills", ".agents/skills", ".github/skills"])
    assert.ok(statSync(join(project, d, "add-process", "SKILL.md")).isFile(), d);
  assert.match(r.out, /Restart Claude Code, Codex and other Agent Skills agents, GitHub Copilot/);
});

test("skills install arguments", () => {
  assert.deepEqual(parseSkillsArgs(["install"], "/w"), { agents: ["claude"], project: undefined, force: false });
  assert.deepEqual(parseSkillsArgs(["install", "--project"], "/w"), { agents: ["claude"], project: "/w", force: false });
  assert.deepEqual(parseSkillsArgs(["install", "--project", "../app", "--force"], "/w/m"), { agents: ["claude"], project: "/w/app", force: true });
  assert.deepEqual(parseSkillsArgs(["install", "--agent", "codex,agents"], "/w"), { agents: ["agents"], project: undefined, force: false });
  assert.equal((parseSkillsArgs(["install", "--all"], "/w") as { agents: string[] }).agents.length, 5);
  assert.match(parseSkillsArgs(["install", "--agent", "vim"]) as string, /unknown agent vim/);
  assert.match(parseSkillsArgs(["install", "--all", "--agent", "claude"]) as string, /^shikumi skills install/);
  assert.match(parseSkillsArgs(["install", "--agent"]) as string, /^shikumi skills install/);
});
