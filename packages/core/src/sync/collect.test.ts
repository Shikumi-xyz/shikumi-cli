import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { collect, isModelPath } from "./collect.ts";

function tree(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "shikumi-collect-"));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dir, path, ".."), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  return dir;
}

test("collects every .json by relative POSIX path, parsed", () => {
  const dir = tree({
    "project.json": '{"id":"shop"}',
    "processes/place-order.json": '{"id":"place-order"}',
    "branches/feat-x/branch.json": "{}",
    "README.md": "# not json",
  });
  const { files, unreadable } = collect(dir);
  assert.deepEqual(unreadable, []);
  assert.deepEqual(Object.keys(files).sort(), [
    "branches/feat-x/branch.json",
    "processes/place-order.json",
    "project.json",
  ]);
  assert.deepEqual(files["processes/place-order.json"], { id: "place-order" });
});

test("skips dot-directories, dotfiles and node_modules", () => {
  const dir = tree({
    "project.json": "{}",
    ".git/config.json": "{}",
    ".claude/settings.json": "{}",
    ".hidden.json": "{}",
    "node_modules/x/package.json": "{}",
  });
  assert.deepEqual(Object.keys(collect(dir).files), ["project.json"]);
});

test("names a file that doesn't parse", () => {
  const dir = tree({ "project.json": "{}", "catalog.json": "{ nope" });
  const { files, unreadable } = collect(dir);
  assert.deepEqual(Object.keys(files), ["project.json"]);
  assert.equal(unreadable.length, 1);
  assert.match(unreadable[0], /^catalog\.json: /);
});

test("isModelPath matches what collect sends", () => {
  assert.equal(isModelPath("processes/a.json"), true);
  assert.equal(isModelPath("processes\\a.json"), true);
  assert.equal(isModelPath("notes.md"), false);
  assert.equal(isModelPath(".git/index.json"), false);
  assert.equal(isModelPath("node_modules/a/b.json"), false);
});
