import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import type { Sources } from "../settings.ts";
import { ConfigError, DEFAULT_API_URL, syncConfig } from "./config.ts";

const KEY = "shk_" + "a".repeat(43);

function file(content: unknown, name = "config.json"): string {
  const f = join(mkdtempSync(join(tmpdir(), "shikumi-config-")), name);
  writeFileSync(f, JSON.stringify(content));
  return f;
}
const from = (...files: string[]): Sources => ({ files });
const none = from("/nonexistent/config.json");

test("the environment wins over the config files", () => {
  const f = file({ sync: { apiUrl: "http://local:1", apiKey: "shk_local" } });
  const c = syncConfig({ SHIKUMI_API_URL: "http://env:2/", SHIKUMI_API_KEY: KEY }, from(f));
  assert.deepEqual(c, { apiUrl: "http://env:2", apiKey: KEY, from: "environment" });
});

test("falls back to the first file with a sync section", () => {
  const f = file({ models: [], sync: { apiUrl: "http://local:1", apiKey: KEY } });
  assert.deepEqual(syncConfig({}, from(f)), { apiUrl: "http://local:1", apiKey: KEY, from: f });
});

test("the repo file beats the user file, and sync comes whole from one file", () => {
  const repo = file({ models: [], sync: { apiKey: KEY } });
  const user = file({ sync: { apiUrl: "http://user:3", apiKey: "shk_user" } }, "config.json");
  // The repo file sets no URL: the key must not be sent to the user file's URL.
  assert.deepEqual(syncConfig({}, from(repo, user)), { apiUrl: DEFAULT_API_URL, apiKey: KEY, from: repo });
  // A file without sync is skipped.
  const bare = file({ models: [] });
  assert.equal(syncConfig({}, from(bare, user)).apiKey, "shk_user");
});

test("the URL defaults to the hosted API", () => {
  assert.equal(syncConfig({ SHIKUMI_API_KEY: KEY }, none).apiUrl, DEFAULT_API_URL);
});

test("no key says where to get one", () => {
  assert.throws(() => syncConfig({}, from(file({ models: [] }))), (e: Error) => {
    assert.ok(e instanceof ConfigError);
    assert.match(e.message, /API keys/);
    assert.match(e.message, /npx @shikumi-xyz\/cli key set/);
    return true;
  });
});

test("a malformed sync section or key is refused", () => {
  assert.throws(() => syncConfig({}, from(file({ sync: "x" }))), ConfigError);
  assert.throws(() => syncConfig({}, from(file({ sync: { apiKey: 1 } }))), ConfigError);
  assert.throws(() => syncConfig({}, from(file([]))), ConfigError);
  assert.throws(() => syncConfig({ SHIKUMI_API_KEY: "wgl_x" }, none), /shk_/);
});
