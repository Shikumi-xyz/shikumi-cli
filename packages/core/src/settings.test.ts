import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { makeShop } from "./fixture.ts";
import { addModel, modelDirs, removeModel, resolveModel } from "./models.ts";
import {
  ConfigError,
  defaultSources,
  readSettings,
  setKey,
  userConfigPath,
  type Sources,
} from "./settings.ts";

const KEY = "shk_" + "b".repeat(43);
const tmp = () => mkdtempSync(join(tmpdir(), "shikumi-settings-"));
const mode = (f: string) => statSync(f).mode & 0o777;

// SHIKUMI_MODELS would override every file: keep it out of these tests.
let savedModels: string | undefined;
before(() => {
  savedModels = process.env.SHIKUMI_MODELS;
  delete process.env.SHIKUMI_MODELS;
});
after(() => {
  if (savedModels !== undefined) process.env.SHIKUMI_MODELS = savedModels;
});

test("the user config follows XDG_CONFIG_HOME, else ~/.config", () => {
  assert.equal(userConfigPath({ XDG_CONFIG_HOME: "/x" }), "/x/shikumi/config.json");
  assert.equal(userConfigPath({}), join(homedir(), ".config/shikumi/config.json"));
  assert.deepEqual(defaultSources({ XDG_CONFIG_HOME: "/x" }), { files: ["/x/shikumi/config.json"] });
});

test("a missing config file reads as empty; a broken one is refused", () => {
  assert.deepEqual(readSettings("/nonexistent/config.json"), {});
  const f = join(tmp(), "config.json");
  writeFileSync(f, "{ nope");
  assert.throws(() => readSettings(f), ConfigError);
  writeFileSync(f, JSON.stringify({ models: [1] }));
  assert.throws(() => readSettings(f), /"models" must be a list/);
});

test("setKey writes 0600 in a 0700 directory and keeps the other fields", () => {
  const dir = join(tmp(), "shikumi");
  const f = join(dir, "config.json");
  assert.equal(setKey(KEY, { file: f, apiUrl: "http://localhost:8200/" }), f);
  assert.equal(mode(f), 0o600);
  assert.equal(mode(dir), 0o700);
  assert.deepEqual(readSettings(f), { sync: { apiKey: KEY, apiUrl: "http://localhost:8200" } });

  writeFileSync(f, JSON.stringify({ models: ["/a"], sync: { apiUrl: "http://x", apiKey: "shk_old" } }), { mode: 0o644 });
  setKey(`  ${KEY}\n`, { file: f });
  assert.deepEqual(readSettings(f), { models: ["/a"], sync: { apiUrl: "http://x", apiKey: KEY } });
  assert.equal(mode(f), 0o600, "an existing file is tightened to 0600");

  assert.throws(() => setKey("wgl_x", { file: f }), /shk_/);
  assert.equal(readSettings(f).sync?.apiKey, KEY);
});

test("models come from the first file that lists any; relative paths from that file", () => {
  const shop = makeShop();
  const other = makeShop();
  writeFileSync(join(other.model, "project.json"), JSON.stringify({ id: "other-shop" }));
  const a = join(tmp(), "a.json");
  const b = join(tmp(), "b.json");
  writeFileSync(a, JSON.stringify({ sync: { apiKey: KEY } })); // no models: skipped
  writeFileSync(b, JSON.stringify({ models: [shop.model, other.model] }));
  const sources: Sources = { files: [a, b] };
  assert.deepEqual(modelDirs(sources).map((m) => m.id), ["web-shop", "other-shop"]);
  assert.equal(resolveModel("web-shop", sources).dir, shop.model);
  assert.throws(() => resolveModel("nope", sources), /register it in .*b\.json → models/);

  const rel = join(shop.model, "..");
  const c = join(rel, "c.json");
  writeFileSync(c, JSON.stringify({ models: [`./${shop.model.split("/").at(-1)}`] }));
  assert.equal(resolveModel("web-shop", { files: [c] }).dir, shop.model);
});

test("addModel registers a directory once, refuses a second model with the same id; removeModel undoes it", () => {
  const shop = makeShop();
  const twin = makeShop(); // also "web-shop"
  const f = join(tmp(), "shikumi", "config.json");
  const sources: Sources = { files: [f] };
  assert.deepEqual(addModel(shop.model, f), { id: "web-shop", dir: shop.model });
  addModel(shop.model, f);
  assert.deepEqual(readSettings(f).models, [shop.model]);
  assert.equal(mode(f), 0o600);
  assert.throws(() => addModel(twin.model, f), /already has a model "web-shop"/);
  assert.throws(() => addModel(tmp(), f), /not a Shikumi model/);
  assert.equal(resolveModel("web-shop", sources).dir, shop.model);

  assert.deepEqual(removeModel("web-shop", f), { id: "web-shop", dir: shop.model });
  assert.equal(removeModel("web-shop", f), null);
  addModel(shop.model, f);
  assert.deepEqual(removeModel(shop.model, f), { id: "web-shop", dir: shop.model });
  assert.deepEqual(readSettings(f).models, []);
});

test("an empty user config lists no models", () => {
  const xdg = tmp();
  const f = userConfigPath({ XDG_CONFIG_HOME: xdg });
  mkdirSync(join(f, ".."), { recursive: true });
  writeFileSync(f, JSON.stringify({}));
  assert.deepEqual(modelDirs(defaultSources({ XDG_CONFIG_HOME: xdg })), []);
});
