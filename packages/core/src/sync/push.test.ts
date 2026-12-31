import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { SyncConfig } from "./config.ts";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { makeShop, shopProcess } from "../fixture.ts";
import { describe, pushModel, sendPush, whoami } from "./push.ts";
import { watchedPush } from "./watch.ts";

// A stub API: answers by the key it gets, and records the last request.
let last: { auth?: string; body?: any } = {};
const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  last = { auth: req.headers.authorization, body: JSON.parse(raw || "{}") };
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  };
  const key = req.headers.authorization?.slice("Bearer ".length);
  if (req.url === "/api/v1/push/whoami")
    return key === "shk_ok"
      ? send(200, { org: { id: "o1", name: "Acme" }, key: { label: "Laptop", preview: "shk_ok…" } })
      : send(401, { detail: "Not authenticated" });
  if (req.url !== "/api/v1/push") return send(404, { detail: "Not found" });
  if (key === "shk_ok" || key === "shk_same")
    return send(200, {
      project: { id: "p1", name: "Web shop" },
      version: { number: key === "shk_ok" ? 3 : 2 },
      created: key === "shk_ok",
      project_created: false,
      ignored: ["notes.json"],
      url: "http://web/p/p1",
    });
  if (key === "shk_bad")
    return send(422, { detail: { message: "The model files don't validate", errors: ["catalog.json: nope"] } });
  return send(401, { detail: "Not authenticated" });
});
let url = "";
before(async () => {
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

const cfg = (apiKey: string): SyncConfig => ({ apiUrl: url, apiKey, from: "environment" });
const files = { "project.json": { id: "web-shop" } };
const check = { ok: true, errors: 0, warnings: 2 };

test("a push sends the files, the check and the key", async () => {
  const outcome = await sendPush(cfg("shk_ok"), files, check);
  assert.deepEqual(last, { auth: "Bearer shk_ok", body: { files, check } });
  assert.equal(outcome.kind, "pushed");
  assert.equal(
    describe(outcome, check),
    "v3 · Web shop · check OK · 2 warning(s) · 1 file(s) ignored · http://web/p/p1",
  );
});

test("an unchanged model says no changes", async () => {
  const outcome = await sendPush(cfg("shk_same"), files, null);
  assert.equal(last.body.check, null);
  assert.equal(describe(outcome, null), "no changes (v2) · Web shop");
});

test("422 brings back the server's errors", async () => {
  const outcome = await sendPush(cfg("shk_bad"), files, check);
  assert.deepEqual(outcome, {
    kind: "refused",
    status: 422,
    message: "The model files don't validate",
    errors: ["catalog.json: nope"],
  });
  assert.match(describe(outcome, check), /push refused \(422\).*\n  ✖ catalog\.json: nope/);
});

test("401 says the key was refused", async () => {
  const outcome = await sendPush(cfg("shk_revoked"), files, check);
  assert.equal(outcome.kind, "refused");
  assert.match(outcome.kind === "refused" ? outcome.message : "", /revoked or mistyped/);
});

test("an unreachable API throws with its URL", async () => {
  await assert.rejects(
    sendPush({ apiUrl: "http://127.0.0.1:1", apiKey: "shk_ok", from: "environment" }, files, null),
    /can't reach http:\/\/127\.0\.0\.1:1/,
  );
});

test("whoami names the org and the key, or says the key was refused", async () => {
  assert.equal(
    await whoami(cfg("shk_ok")),
    `${url} · org Acme · key "Laptop" (shk_ok…, from environment)`,
  );
  await assert.rejects(whoami(cfg("shk_revoked")), /revoked or mistyped/);
});

test("pushModel runs the check in process and sends its counts with the files", async () => {
  const shop = makeShop();
  const { outcome, check } = await pushModel(shop.model, { check: true, config: cfg("shk_ok") });
  assert.equal(outcome.kind, "pushed");
  assert.equal(check?.ok, true);
  assert.deepEqual(last.body.check, check);
  assert.deepEqual(Object.keys(last.body.files).sort(), [
    "catalog.json",
    "entities.json",
    "processes/place-order.json",
    "project.json",
  ]);
  await pushModel(shop.model, { check: false, config: cfg("shk_ok") });
  assert.equal(last.body.check, null);
});

test("pushModel pushes a failing check, and refuses a file that isn't JSON", async () => {
  const shop = makeShop();
  shop.write("processes/place-order.json", { ...shopProcess, start: "nowhere" });
  const { check } = await pushModel(shop.model, { check: true, config: cfg("shk_ok") });
  assert.equal(check?.ok, false);
  assert.equal(last.body.check.ok, false);

  writeFileSync(join(shop.model, "entities.json"), "{ not json");
  last = {};
  await assert.rejects(pushModel(shop.model, { check: true, config: cfg("shk_ok") }), /the check didn't finish, so nothing was pushed/);
  assert.deepEqual(last, {});
});

test("watchedPush skips a failing or crashing check, and pushes a passing one", async () => {
  const shop = makeShop();
  const lines: string[] = [];
  const log = (s: string) => lines.push(s);
  assert.equal((await watchedPush(shop.model, cfg("shk_ok"), log))?.kind, "pushed");
  assert.match(lines.at(-1)!, /v3 · Web shop · check OK/);

  shop.write("processes/place-order.json", { ...shopProcess, start: "nowhere" });
  last = {};
  assert.equal(await watchedPush(shop.model, cfg("shk_ok"), log), null);
  assert.match(lines.at(-1)!, /check FAILED · \d+ error\(s\) · not pushed$/);

  writeFileSync(join(shop.model, "entities.json"), "{ not json");
  assert.equal(await watchedPush(shop.model, cfg("shk_ok"), log), null);
  assert.match(lines.at(-1)!, /check didn't finish · not pushed: .*JSON/);
  assert.deepEqual(last, {});
});
