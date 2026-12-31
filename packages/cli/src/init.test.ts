import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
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
  const r = initModel({ dir, repo });
  assert.equal(r.connected, false);
  assert.deepEqual(r.created.map((f) => f.slice(dir.length + 1)), ["project.json", "catalog.json", "entities.json"]);
  const project = JSON.parse(readFileSync(join(dir, "project.json"), "utf8"));
  assert.equal(project.id, "web-shop");
  assert.deepEqual(project.repo, { path: "../web-shop", ref: "develop" });
  assert.deepEqual(project.processes, []);
  assert.equal(checkSummary(checkModel(dir)).ok, true);
});

test("init refuses a non-repo, an unknown ref, and no --repo for a new model", () => {
  const repo = codeRepo();
  const dir = join(repo, "..", "m");
  initModel({ dir, repo, id: "Web Shop!", name: "Web shop" });
  assert.equal(JSON.parse(readFileSync(join(dir, "project.json"), "utf8")).id, "web-shop");
  assert.throws(() => initModel({ dir: join(repo, "..", "m4") }), /pass --repo/);
  assert.throws(() => initModel({ dir: join(repo, "..", "m2"), repo: mkdtempSync(join(tmpdir(), "x-")) }), /not a git repository/);
  assert.throws(() => initModel({ dir: join(repo, "..", "m3"), repo, ref: "nope" }), /no ref nope/);
});

test("init connects the model already there: keeps its files, checks its repo, adds what is missing", () => {
  const repo = codeRepo();
  const dir = join(repo, "..", "model");
  initModel({ dir, repo });
  const project = join(dir, "project.json");
  const p = JSON.parse(readFileSync(project, "utf8"));
  p.processes = ["place-order"];
  p.repo.verifiedAt = "abc123";
  p.extra = "kept";
  writeFileSync(project, JSON.stringify(p, null, 2) + "\n");
  const before = readFileSync(project, "utf8");
  rmSync(join(dir, "entities.json"));

  const same = initModel({ dir });
  assert.equal(same.connected, true);
  assert.equal(same.id, "web-shop");
  assert.equal(same.processes, 1);
  assert.deepEqual(same.updated, []);
  assert.deepEqual(same.created, [join(dir, "entities.json")]);
  assert.equal(readFileSync(project, "utf8"), before, "project.json untouched when nothing changes");
  assert.deepEqual(initModel({ dir, repo }).updated, [], "the same checkout named again changes nothing");
  p.repo.path = repo; // spelled absolute: still the same checkout
  writeFileSync(project, JSON.stringify(p, null, 2) + "\n");
  assert.deepEqual(initModel({ dir, repo: join(dir, "..", "web-shop") }).updated, [], "nor does another spelling of it");

  // The code moved: the model's path is gone until --repo connects it again.
  const moved = join(repo, "..", "elsewhere", "web-shop");
  mkdirSync(join(moved, ".."));
  renameSync(repo, moved);
  assert.throws(() => initModel({ dir }), /is not there; pass --repo/);
  const back = initModel({ dir, repo: moved, ref: "main" });
  assert.deepEqual(back.updated, [project]);
  const after = JSON.parse(readFileSync(project, "utf8"));
  assert.deepEqual(after.repo, { path: "../elsewhere/web-shop", ref: "main", verifiedAt: "abc123" });
  assert.equal(after.extra, "kept");
  assert.deepEqual(after.processes, ["place-order"]);

  assert.throws(() => initModel({ dir, ref: "nope" }), /no ref nope/);
  assert.throws(() => initModel({ dir, id: "other" }), /only name a new one/);
  writeFileSync(project, "{");
  assert.throws(() => initModel({ dir }), /not JSON/);
  writeFileSync(project, JSON.stringify({ id: "x" }));
  assert.throws(() => initModel({ dir }), /not a valid project/);
});

test("init arguments", () => {
  assert.deepEqual(parseInitArgs(["--repo", "../code"]), { dir: ".", repo: "../code" });
  assert.deepEqual(parseInitArgs(["m", "--repo", "c", "--ref", "dev", "--id", "x"]), { dir: "m", repo: "c", ref: "dev", id: "x" });
  assert.deepEqual(parseInitArgs(["m"]), { dir: "m" }, "--repo is optional: an existing model has one");
  assert.equal(parseInitArgs(["a", "b", "--repo", "c"]), undefined);
  assert.equal(parseInitArgs(["--repo", "--ref", "dev"]), undefined);
  assert.equal(parseInitArgs(["--repo", "c", "--bogus"]), undefined);
});
