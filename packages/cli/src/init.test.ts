import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { checkModel, checkSummary } from "@shikumi-xyz/core/check";
import { InitError, initModel, parseInitArgs } from "./init.ts";

function codeRepo(branch = "main"): string {
  const repo = join(mkdtempSync(join(tmpdir(), "shikumi-init-")), "web-shop");
  mkdirSync(repo);
  execFileSync("git", ["init", "-q", "-b", branch, repo]);
  execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x"]);
  return repo;
}

test("init writes an empty model that passes the check, its repo relative to it", () => {
  const repo = codeRepo("develop");
  const dir = join(repo, "..", "shikumi-web-shop");
  const files = initModel({ dir, repo });
  assert.deepEqual(files.map((f) => f.slice(dir.length + 1)), ["project.json", "catalog.json", "entities.json"]);
  const project = JSON.parse(readFileSync(join(dir, "project.json"), "utf8"));
  assert.equal(project.id, "web-shop");
  assert.deepEqual(project.repo, { path: "../web-shop", ref: "develop" });
  assert.deepEqual(project.processes, []);
  assert.equal(checkSummary(checkModel(dir)).ok, true);
});

test("init refuses an existing model, a non-repo and an unknown ref", () => {
  const repo = codeRepo();
  const dir = join(repo, "..", "m");
  initModel({ dir, repo, id: "Web Shop!", name: "Web shop" });
  assert.equal(JSON.parse(readFileSync(join(dir, "project.json"), "utf8")).id, "web-shop");
  assert.throws(() => initModel({ dir, repo }), InitError);
  assert.throws(() => initModel({ dir: join(repo, "..", "m2"), repo: mkdtempSync(join(tmpdir(), "x-")) }), /not a git repository/);
  assert.throws(() => initModel({ dir: join(repo, "..", "m3"), repo, ref: "nope" }), /no ref nope/);
});

test("init arguments", () => {
  assert.deepEqual(parseInitArgs(["--repo", "../code"]), { dir: ".", repo: "../code" });
  assert.deepEqual(parseInitArgs(["m", "--repo", "c", "--ref", "dev", "--id", "x"]), { dir: "m", repo: "c", ref: "dev", id: "x" });
  assert.equal(parseInitArgs(["m"]), undefined, "--repo is required");
  assert.equal(parseInitArgs(["a", "b", "--repo", "c"]), undefined);
  assert.equal(parseInitArgs(["--repo", "--ref", "dev"]), undefined);
  assert.equal(parseInitArgs(["--repo", "c", "--bogus"]), undefined);
});
