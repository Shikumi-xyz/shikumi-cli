/**
 * pnpm smoke: what a user gets from npm. Builds, packs the tarball, installs it
 * in a temp project outside this repo (with a temp HOME, so no real config is read or written),
 * and runs the installed `shikumi` on a throwaway web shop model. Exits 1 on the first failure.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeShop } from "@shikumi-xyz/core/fixture";

const pkg = new URL("..", import.meta.url).pathname;
const work = mkdtempSync(join(tmpdir(), "shikumi-smoke-"));
const home = join(work, "home");
const project = join(work, "project");
const sh = (cmd: string, args: string[], cwd: string) =>
  execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });

function step(name: string, ok: boolean, detail = "") {
  console.log(`${ok ? "✓" : "✖"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) process.exit(1);
}

sh("pnpm", ["run", "-s", "build"], pkg);
sh("npm", ["pack", "--pack-destination", work, "--silent"], pkg);
const tarball = readdirSync(work).find((f) => f.endsWith(".tgz"));
step("npm pack", !!tarball, tarball);

const listing = sh("tar", ["-tzf", join(work, tarball!)], work).split("\n").filter(Boolean).sort();
step(
  "the tarball holds bin, dist, skills and package.json only",
  listing.every((f) => /^package\/(bin\/|dist\/|skills\/|package\.json$|README\.md$|LICENSE$)/.test(f)) &&
    listing.includes("package/dist/shikumi.js") &&
    listing.includes("package/dist/viewer/index.html") &&
    listing.includes("package/skills/add-process/SKILL.md") &&
    listing.includes("package/skills/add-process/reference/shikumi.schema.json") &&
    listing.includes("package/skills/shikumi-sync/SKILL.md"),
  listing.join(", "),
);

execFileSync("mkdir", ["-p", home, project]);
writeFileSync(join(project, "package.json"), JSON.stringify({ name: "smoke", private: true }));
// No dependencies in the tarball, so the install needs no registry.
sh("npm", ["install", "--offline", "--no-audit", "--no-fund", "--silent", join(work, tarball!)], project);
const bin = join(project, "node_modules", ".bin", "shikumi");
step("installed", existsSync(bin));
step("no src/ in the install, so the bundle runs", !existsSync(join(project, "node_modules/@shikumi-xyz/cli/src")));

const env: NodeJS.ProcessEnv = { ...process.env, HOME: home, XDG_CONFIG_HOME: join(home, ".config") };
for (const k of ["SHIKUMI_API_KEY", "SHIKUMI_API_URL", "SHIKUMI_MODELS", "CLAUDE_CONFIG_DIR"]) delete env[k];
const shikumi = (args: string[], input?: string) => spawnSync(bin, args, { cwd: project, env, input, encoding: "utf8" });

const version = shikumi(["--version"]);
const expected = JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")).version;
step("shikumi --version", version.status === 0 && version.stdout.trim() === expected, version.stdout.trim());

const shop = makeShop();
const check = shikumi(["check", shop.model]);
step("shikumi check <dir>", check.status === 0 && /\nOK · \d+ warning\(s\)/.test(check.stdout), check.stdout.split("\n")[0]);

shop.write("processes/place-order.json", { id: "place-order" });
const failing = shikumi(["check", shop.model]);
step("a broken model exits 1", failing.status === 1, failing.stdout.trim().split("\n").at(-1));

const added = shikumi(["models", "add", shop.model]);
const listed = shikumi(["models"]);
step("models add / models", added.status === 0 && listed.stdout.startsWith("web-shop\t"), listed.stdout.trim());

const key = shikumi(["key", "set", "--no-verify", "--api-url", "http://127.0.0.1:1"], "shk_smoke\n");
const config = join(home, ".config", "shikumi", "config.json");
step(
  "key set from stdin writes the user config 0600",
  key.status === 0 && (statSync(config).mode & 0o777) === 0o600 && readFileSync(config, "utf8").includes("shk_smoke"),
);
const who = shikumi(["whoami"]);
step("whoami reports an unreachable API", who.status === 1 && /can't reach http:\/\/127\.0\.0\.1:1/.test(who.stderr), who.stderr.trim());

const skills = shikumi(["skills", "install"]);
const installed = join(home, ".claude", "skills");
step(
  "skills install puts both skills, with references, in ~/.claude/skills",
  skills.status === 0 &&
    readFileSync(join(installed, "add-process", ".shikumi-version"), "utf8").trim() === expected &&
    existsSync(join(installed, "add-process", "reference", "ontology.md")) &&
    existsSync(join(installed, "shikumi-sync", "SKILL.md")),
  skills.stdout.trim().split("\n").join("; "),
);

const fresh = join(work, "fresh-model");
const init = shikumi(["init", fresh, "--repo", shop.repo]);
const freshCheck = shikumi(["check", fresh]);
step("init starts a model that passes the check", init.status === 0 && freshCheck.status === 0, freshCheck.stdout.split("\n")[0]);
const again = shikumi(["init", fresh]);
step("init on that model connects it, changing nothing", again.status === 0 && /as it already was/.test(again.stdout), again.stdout.split("\n")[0]);

const perProject = shikumi(["skills", "install", "--project", fresh, "--agent", "codex,copilot"]);
step(
  "skills install --project <dir> --agent codex,copilot",
  perProject.status === 0 &&
    existsSync(join(fresh, ".agents", "skills", "add-process", "SKILL.md")) &&
    existsSync(join(fresh, ".github", "skills", "shikumi-sync", "SKILL.md")),
  perProject.stdout.trim().split("\n").at(-1),
);

// view: start it on a free port, read files.json, stop it.
const viewer = spawn(bin, ["view", shop.model, "--port", "0"], { cwd: project, env });
const url = await new Promise<string>((ok, fail) => {
  let out = "";
  viewer.stdout.on("data", (c) => {
    out += c;
    const m = /on (http:\/\/127\.0\.0\.1:\d+\/)/.exec(out);
    if (m) ok(m[1]);
  });
  viewer.on("exit", (code) => fail(new Error(`view exited ${code}: ${out}`)));
  setTimeout(() => fail(new Error(`view printed no URL: ${out}`)), 10000).unref();
});
const page = await fetch(url).then((r) => r.text());
const files = (await fetch(`${url}files.json`).then((r) => r.json())) as Record<string, unknown>;
viewer.kill();
step(
  "shikumi view serves the app and the model's files",
  page.includes('<div id="root">') && "web-shop/project.json" in files,
  url,
);

console.log(`smoke passed (${work})`);
