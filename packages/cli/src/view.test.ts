import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { makeShop } from "@shikumi-xyz/core/fixture";
import { DEFAULT_PORT, PORT_TRIES, serveViewer, type Viewing } from "./view.ts";

// A stand-in for the built app, so the test needs no build.
const app = mkdtempSync(join(tmpdir(), "shikumi-view-app-"));
writeFileSync(join(app, "index.html"), "<!doctype html><title>viewer</title>");
mkdirSync(join(app, "assets"));
writeFileSync(join(app, "assets", "a.js"), "console.log(1)");
const secret = join(app, "..", "secret.txt");
writeFileSync(secret, "not for the browser");

const shop = makeShop();
let viewing: Viewing;
before(async () => {
  viewing = await serveViewer({ models: [{ id: "web-shop", dir: shop.model }], port: 0, appDir: app });
});
after(() => viewing.close());

/** GET a raw path (no URL normalisation, so traversal attempts reach the server as written). */
function get(path: string): Promise<{ status: number; type?: string; body: string }> {
  const { port } = new URL(viewing.url);
  return new Promise((ok, fail) => {
    const req = request({ host: "127.0.0.1", port, path }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => ok({ status: res.statusCode!, type: res.headers["content-type"], body }));
    });
    req.on("error", fail);
    req.end();
  });
}

test("it listens on 127.0.0.1 only", () => {
  assert.match(viewing.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
});

test("/ and the app's assets are served", async () => {
  const index = await get("/");
  assert.equal(index.status, 200);
  assert.match(index.type!, /text\/html/);
  assert.equal((await get("/assets/a.js")).status, 200);
});

test("files.json holds every model file, keyed <project>/<path>", async () => {
  const res = await get("/files.json");
  assert.equal(res.status, 200);
  const files = JSON.parse(res.body) as Record<string, unknown>;
  assert.ok("web-shop/project.json" in files);
  assert.ok("web-shop/processes/place-order.json" in files);
});

test("nothing outside the app is served", async () => {
  for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt", "/nope.js"])
    assert.equal((await get(path)).status, 404, path);
});

test("a model file change sends reload on /events", async () => {
  const { port } = new URL(viewing.url);
  const got = await new Promise<string>((ok, fail) => {
    const req = request({ host: "127.0.0.1", port, path: "/events" }, (res) => {
      let buf = "";
      res.on("data", (c) => {
        buf += c;
        if (buf.includes(": connected")) shop.write("catalog.json", { actors: [], gates: [], rules: [], sources: [] });
        if (buf.includes("data: reload")) {
          req.destroy();
          ok(buf);
        }
      });
    });
    req.on("error", (e) => (e.message.includes("aborted") ? undefined : fail(e)));
    req.end();
    setTimeout(() => fail(new Error("no reload within 5 s")), 5000).unref();
  });
  assert.match(got, /data: reload/);
});

test("without --port, a busy port moves to the next free one", async () => {
  // Taken already (a viewer running on this machine) is the same case: then there is nothing to block.
  const blocker = createServer();
  await new Promise<void>((ok) => blocker.once("error", () => ok()).listen(DEFAULT_PORT, "127.0.0.1", ok));
  try {
    const next = await serveViewer({ models: [{ id: "web-shop", dir: shop.model }], appDir: app });
    try {
      const port = Number(new URL(next.url).port);
      assert.ok(port > DEFAULT_PORT && port < DEFAULT_PORT + PORT_TRIES, next.url);
    } finally {
      await next.close();
    }
  } finally {
    if (blocker.listening) await new Promise<void>((ok) => blocker.close(() => ok()));
  }
});

test("a busy --port fails with a message that says what to do", async () => {
  const { port } = new URL(viewing.url);
  await assert.rejects(
    serveViewer({ models: [{ id: "web-shop", dir: shop.model }], port: Number(port), appDir: app }),
    new RegExp(`port ${port} is in use .*--port <n>`),
  );
});
