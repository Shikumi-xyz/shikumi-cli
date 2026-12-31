import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { test } from "node:test";
import { checkModel } from "@shikumi-xyz/core/check";
import { makeShop } from "@shikumi-xyz/core/fixture";
import { AGENTS, bundledSkillsDir, installSkills, MARKER, parseAgent, SHIPPED, SkillsRefused, skillsDir, userSkillsDir } from "./skills.ts";

const tmp = () => mkdtempSync(join(tmpdir(), "shikumi-skills-"));

test("the skills come from the repo in dev, from the package when built", () => {
  assert.ok(existsSync(join(bundledSkillsDir(), "add-process", "SKILL.md")), bundledSkillsDir());
  assert.equal(bundledSkillsDir(), join(import.meta.dirname, "..", "..", "..", "skills"));
  assert.equal(bundledSkillsDir(pathToFileURL("/pkg/dist/shikumi.js").href), "/pkg/skills");
});

test("user skills go to $CLAUDE_CONFIG_DIR/skills, else ~/.claude/skills", () => {
  assert.equal(userSkillsDir({ CLAUDE_CONFIG_DIR: "/c" }), "/c/skills");
  assert.equal(userSkillsDir({}), join(homedir(), ".claude", "skills"));
});

test("each agent's folders, user and project", () => {
  assert.equal(skillsDir("claude", undefined, { CLAUDE_CONFIG_DIR: "/c" }), "/c/skills");
  assert.equal(skillsDir("claude", "/p"), "/p/.claude/skills");
  assert.equal(skillsDir("agents"), join(homedir(), ".agents", "skills"));
  assert.equal(skillsDir("agents", "/p"), "/p/.agents/skills");
  assert.equal(skillsDir("copilot"), join(homedir(), ".copilot", "skills"));
  assert.equal(skillsDir("copilot", "/p"), "/p/.github/skills");
  assert.equal(skillsDir("cursor", "/p"), "/p/.cursor/skills");
  assert.equal(skillsDir("gemini"), join(homedir(), ".gemini", "skills"));
  assert.equal(parseAgent("Codex"), "agents");
  assert.equal(parseAgent("claude"), "claude");
  assert.equal(parseAgent("toString"), undefined);
  assert.equal(parseAgent("vim"), undefined);
  assert.equal(Object.keys(AGENTS).length, 5);
});

test("the shipped skills carry their references and call the published CLI", () => {
  const from = bundledSkillsDir();
  for (const f of ["reference/ontology.md", "reference/shikumi.schema.json"])
    assert.ok(existsSync(join(from, "add-process", f)), f);
  for (const name of SHIPPED) {
    const text = readFileSync(join(from, name, "SKILL.md"), "utf8");
    assert.match(text, /npx @shikumi-xyz\/cli /);
    assert.doesNotMatch(text, /npx shikumi /, `${name} must never call npx shikumi`);
    assert.doesNotMatch(text, /pnpm (check|push|watch|models)\b/, `${name} must not need a Shikumi checkout`);
  }
});

test("install, reinstall, refuse a folder that isn't ours, --force", () => {
  const target = join(tmp(), "skills");
  assert.deepEqual(
    installSkills({ target, version: "1.2.3" }).map((s) => [s.name, s.action]),
    SHIPPED.map((n) => [n, "installed"]),
  );
  assert.equal(readFileSync(join(target, "add-process", MARKER), "utf8"), "1.2.3\n");
  assert.ok(existsSync(join(target, "add-process", "reference", "ontology.md")));

  writeFileSync(join(target, "add-process", "stale.md"), "old");
  assert.ok(installSkills({ target, version: "1.2.4" }).every((s) => s.action === "replaced"));
  assert.ok(!existsSync(join(target, "add-process", "stale.md")), "a reinstall replaces the folder");

  const other = join(tmp(), "skills");
  mkdirSync(join(other, "shikumi-sync"), { recursive: true });
  writeFileSync(join(other, "shikumi-sync", "SKILL.md"), "mine");
  assert.throws(() => installSkills({ target: other, version: "1" }), SkillsRefused);
  assert.ok(!existsSync(join(other, "add-process")), "nothing installed when one folder is refused");
  assert.equal(readFileSync(join(other, "shikumi-sync", "SKILL.md"), "utf8"), "mine");
  const forced = installSkills({ target: other, version: "1", force: true });
  assert.deepEqual(forced.map((s) => s.action), ["installed", "overwritten"]);
  assert.notEqual(readFileSync(join(other, "shikumi-sync", "SKILL.md"), "utf8"), "mine");
});

test("the smallest process in add-process passes the check", () => {
  const text = readFileSync(join(bundledSkillsDir(), "add-process", "SKILL.md"), "utf8");
  const example = text.match(/```json\n([\s\S]*?)\n```/);
  assert.ok(example, "add-process shows a process");
  const shop = makeShop();
  shop.write("processes/place-order.json", JSON.parse(example[1]));
  const report = checkModel(shop.model);
  assert.deepEqual(report.errors, []);
});
